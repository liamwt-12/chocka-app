import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest } from 'next/server';
import { LEGAL_VERSION, TERMS_ACCEPTANCE } from '@/lib/stellar-legal';

const db: { user: any } = { user: null };
vi.mock('@/lib/session', () => ({ getSessionUserId: () => 'u1' }));
vi.mock('@/lib/supabase', () => ({ supabaseAdmin: { from: () => {
  let patch: any = null;
  const q: any = { select: () => q, update: (p: any) => { patch = p; return q; }, eq: () => q, maybeSingle: async () => ({ data: db.user }), then: (res: any) => { if (patch) Object.assign(db.user, patch); res({ error: null }); } };
  return q;
} } }));
// Just enough of React's memory to press the box without a browser: state is kept
// between draws, and the effect (asking /api/terms) runs once.
const hooks: { state: any[]; at: number; ran: boolean } = { state: [], at: 0, ran: false };
vi.mock('react', async (orig) => ({
  ...(await orig<typeof import('react')>()),
  useState: (first: any) => { const i = hooks.at++; if (!(i in hooks.state)) hooks.state[i] = first; return [hooks.state[i], (v: any) => { hooks.state[i] = v; }]; },
  useEffect: (f: () => void) => { if (!hooks.ran) { hooks.ran = true; f(); } },
}));
import { GET, POST } from '@/app/api/terms/route';
import { TermsGate, TermsView } from './TermsGate';

const HEADING = 'Please read and accept our terms';
/** What the shop sees, from what the real route answers. */
const drawn = async () => {
  const s = await (await GET(new NextRequest('http://stellar.localhost/api/terms'))).json();
  return renderToStaticMarkup(createElement(TermsView, { s, busy: false, err: '', heading: HEADING, accept: () => {} }, 'THE REST'));
};

describe('when the terms box shows', () => {
  beforeEach(() => { db.user = { id: 'u1', terms_accepted_at: null, terms_version: null, tenants: { slug: 'stellar' } }; process.env.TERMS_ACCEPTANCE = 'on'; });
  afterEach(() => { delete process.env.TERMS_ACCEPTANCE; });

  it('not while the setting is off', async () => {
    delete process.env.TERMS_ACCEPTANCE;
    expect(await drawn()).toBe('THE REST');
  });
  it('for a Stellar shop that has not accepted, with what follows it held back', async () => {
    const out = await drawn();
    expect(out).toContain(HEADING);
    expect(out).toContain(TERMS_ACCEPTANCE.label);
    expect(out).not.toContain('THE REST');
  });
  it('again when an older version was accepted, and not once the current one is', async () => {
    Object.assign(db.user, { terms_accepted_at: '2026-12-05T10:00:00Z', terms_version: '2026-12-04' });
    expect(await drawn()).toContain(HEADING);
    const r = await POST(new NextRequest('http://stellar.localhost/api/terms', { method: 'POST', body: JSON.stringify({ version: LEGAL_VERSION }) }));
    expect(r.status).toBe(200);
    expect(await drawn()).toBe('THE REST');
  });
  it('never for Chocka', async () => {
    db.user.tenants = { slug: 'chocka' };
    expect(await drawn()).toBe('THE REST');
  });
  it('goes once it is ticked, without reloading the page; stays, with the reason, if the tick was not saved', async () => {
    Object.assign(hooks, { state: [], at: 0, ran: false });
    let down = true;
    vi.stubGlobal('fetch', async (url: string, init?: any) => (init?.method === 'POST'
      ? down ? new Response('{"error":"Not saved"}', { status: 500 }) : POST(new NextRequest(`http://stellar.localhost${url}`, init))
      : GET(new NextRequest(`http://stellar.localhost${url}`))));
    const draw = () => { hooks.at = 0; return TermsGate({ heading: HEADING, children: 'THE REST' }) as any; };
    const seen = () => renderToStaticMarkup(draw());
    const box = (el: any): any => (!el?.props ? null : el.type === 'input' ? el : [el.props.children].flat(9).map(box).find(Boolean) ?? null);
    const tick = async () => { box(TermsView(draw().props)).props.onChange({ target: { checked: true } }); await vi.waitFor(() => expect(draw().props.busy).toBe(false)); };
    try {
      expect(seen()).toBe('');
      await vi.waitFor(() => expect(seen()).toContain(HEADING));
      await tick();
      expect(seen()).toContain('Not saved');
      expect(db.user.terms_accepted_at).toBeNull();
      down = false;
      await tick();
      expect(db.user.terms_version).toBe(LEGAL_VERSION);
      expect(seen()).toBe('THE REST');
    } finally { vi.unstubAllGlobals(); }
  });
  it('nothing at all until the answer is in', () => {
    expect(renderToStaticMarkup(createElement(TermsView, { s: null, busy: false, err: '', heading: HEADING, accept: () => {} }, 'THE REST'))).toBe('');
  });
});
