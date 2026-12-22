/** The rules for loading and changing tab in the Tarkett console (lib/console-tabs.ts). No network. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { consoleTabs, FRESH_MS, LOAD_PROBLEM, type View } from './console-tabs';

type Answer = { status: number; json?: () => Promise<any> } | 'no connection';
const OK: Answer = { status: 200 };
let asked: string[];
let data: Answer, viewed: Answer;
let screen: { view: View; figures: any; problem: string; signIn: boolean };
let listeners: Record<string, () => any>;
let loads: number;
const settle = () => new Promise((r) => setImmediate(r));

const open = async (first: View = 'console') => {
  screen = { view: first, figures: null, problem: '', signIn: false };
  const tabs = consoleTabs(first, {
    view: (v) => { screen.view = v; },
    data: (d) => { screen.figures = d; },
    problem: (m) => { screen.problem = m; if (m) screen.figures = null; },
    signedOut: () => { screen.figures = null; screen.signIn = true; },
  });
  const stop = tabs.start(); await settle();
  return { ...tabs, stop };
};
const click = (over = {}) => ({ button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, preventDefault: vi.fn(), ...over });

beforeEach(() => {
  asked = []; data = OK; viewed = OK; listeners = {}; loads = 0;
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-22T12:00:00Z'));
  const location = { pathname: '/console' };
  vi.stubGlobal('window', {
    location, scrollTo: vi.fn(), history: { pushState: vi.fn((_s: any, _t: string, to: string) => { location.pathname = to; }) },
    addEventListener: (n: string, f: () => any) => { listeners[n] = f; }, removeEventListener: (n: string) => { delete listeners[n]; },
  });
  vi.stubGlobal('document', { title: '' });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: any) => {
    const isData = url.startsWith('/api/console/data');
    asked.push(isData ? `load ${url.split('view=')[1]}` : `${init.method} ${url} ${init.body}`);
    const a = isData ? data : viewed;
    if (a === 'no connection') throw new TypeError('Failed to fetch');
    return { ok: a.status < 400, status: a.status, json: a.json ?? (async () => ({ load: ++loads })) };
  }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('changing tab', () => {
  it('logs the tab that was opened', async () => {
    const tabs = await open();
    await tabs.click('league', click());
    expect(asked).toEqual(['load console', 'POST /api/console/view {"view":"league"}']);
    expect(screen).toMatchObject({ view: 'league', figures: { load: 1 } });
    expect(window.location.pathname).toBe('/console/league');
    expect(document.title).toBe('Stellar Local league');
  });

  it('sends somebody whose access has ended to sign-in, and takes the figures away', async () => {
    const tabs = await open();
    viewed = { status: 401 };
    await tabs.click('league', click());
    expect(screen).toMatchObject({ figures: null, signIn: true, problem: '' });
    // The same when the figures are due to be loaded again.
    viewed = OK; const again = await open();
    data = { status: 401 }; vi.setSystemTime(Date.now() + FRESH_MS + 1);
    await again.click('league', click());
    expect(screen).toMatchObject({ figures: null, signIn: true, problem: '' });
  });

  it('uses the same figures for five minutes, then loads them again', async () => {
    expect(FRESH_MS).toBe(300_000);
    const tabs = await open();
    vi.setSystemTime(Date.now() + 299_000);
    await tabs.click('league', click());
    expect(screen.figures).toEqual({ load: 1 });
    vi.setSystemTime(Date.now() + 2_000);
    await tabs.click('summary', click());
    expect(screen.figures).toEqual({ load: 2 });
    expect(asked).toEqual(['load console', 'POST /api/console/view {"view":"league"}', 'load summary']);
  });

  it('the back button shows the tab before, and logs it', async () => {
    const tabs = await open();
    await tabs.click('league', click());
    window.location.pathname = '/console';
    await listeners.popstate();
    expect(screen.view).toBe('console');
    expect(asked[asked.length - 1]).toBe('POST /api/console/view {"view":"console"}');
    // The page knows where it is: pressing the League works again.
    await tabs.click('league', click());
    expect(screen.view).toBe('league');
    tabs.stop();
    expect(listeners.popstate).toBeUndefined();
  });

  it('a tab opened in a new window is left to the browser', async () => {
    const tabs = await open();
    for (const how of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
      const e = click(how);
      await tabs.click('league', e);
      expect(e.preventDefault, JSON.stringify(how)).not.toHaveBeenCalled();
      expect(screen.view, JSON.stringify(how)).toBe('console');
    }
    const plain = click();
    await tabs.click('league', plain);
    expect(plain.preventDefault).toHaveBeenCalled();
    expect(screen.view).toBe('league');
  });
});

describe('when the figures cannot be refreshed', () => {
  const failures: Array<[string, Answer]> = [
    ['a server error', { status: 500 }], ['the console switched off', { status: 404 }], ['no connection', 'no connection'],
    ['an answer that is cut off', { status: 200, json: async () => { throw new SyntaxError('cut off'); } }],
  ];
  it.each(failures)('%s: a message takes the place of the old figures, and the next try brings them back', async (_name, answer) => {
    const tabs = await open();
    vi.setSystemTime(Date.now() + FRESH_MS + 1); data = answer;
    await tabs.click('league', click());
    expect(screen).toMatchObject({ view: 'league', figures: null, problem: LOAD_PROBLEM, signIn: false });
    data = OK;
    await tabs.load();
    expect(asked[asked.length - 1]).toBe('load league');
    expect(screen).toMatchObject({ problem: '' }); expect(screen.figures).not.toBeNull();
  });

  it('after a failed refresh, changing tab tries again at once rather than waiting five minutes', async () => {
    const tabs = await open();
    data = { status: 500 }; await tabs.load();
    data = OK; await tabs.click('league', click());
    expect(asked[asked.length - 1]).toBe('load league');
    expect(screen.figures).not.toBeNull();
  });

  it('a tab that could not be logged is loaded again, so it is logged or the message shows', async () => {
    const tabs = await open();
    viewed = 'no connection';
    await tabs.click('league', click());
    expect(asked[asked.length - 1]).toBe('load league');
    expect(screen.figures).toEqual({ load: 2 });
    viewed = { status: 404 }; data = { status: 404 };
    await tabs.click('summary', click());
    expect(screen).toMatchObject({ figures: null, problem: LOAD_PROBLEM });
  });

  it('a slow load that fails late does not wipe newer figures', async () => {
    const tabs = await open();
    let fail!: (e: Error) => void;
    data = { status: 200, json: () => new Promise((_ok, bad) => { fail = bad; }) };
    const slow = tabs.load(); await settle();
    data = OK; await tabs.load();
    fail(new Error('late')); await slow;
    expect(screen).toMatchObject({ problem: '', figures: { load: 2 } });
  });

  it('the page clears its figures and draws the message with a way to try again', () => {
    const page = readFileSync(new URL('../app/console/console-client.tsx', import.meta.url), 'utf8');
    expect(page).toContain('problem: (m) => { setProblem(m); if (m) setData(null); }');
    expect(page).toContain('signedOut: () => { setData(null); setNeedLogin(true); }');
    expect(page).toContain('<p role="alert" className="sl-p">{problem}</p>');
    expect(page).toContain('onClick={() => { tabs.load(); }}>Try again<');
    expect(page.match(/onView=\{tabs\.click\}/g)).toHaveLength(4);
  });
});
