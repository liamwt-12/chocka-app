import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { resultPage, confirmPage, STELLAR_WORDS, stellarWords } from './result-page';
import { getTenantBySlug } from './tenant';

const stellar = getTenantBySlug('stellar');
const chocka = getTenantBySlug('chocka');
const ROUTES = ['app/api/posts/approve/route.ts', 'app/api/posts/cancel/route.ts', 'app/api/reviews/auto-reply/route.ts', 'app/api/review-requests/unsubscribe/route.ts', 'app/api/console/verify/route.ts'];
const src = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');
// Every title and message the link routes pass, joined across `'...' + '...'`.
const strings = ROUTES.flatMap((p) => Array.from(src(p).replace(/'\s*\+\s*'/g, '').matchAll(/(?:resultPage|confirmPage)\(\s*\w+,\s*'((?:[^'\\]|\\.)*)',\s*'((?:[^'\\]|\\.)*)'/g)).flatMap((m) => [m[1], m[2]].map((s) => s.replace(/\\'/g, "'"))));
const text = (html: string) => html.replace(/<style[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ');

describe('the pages behind email links, on Stellar', () => {
  it('every exact wording swap still matches a string a route really uses', () => {
    const all = ROUTES.map(src).join('\n').replace(/'\s*\+\s*'/g, '').replace(/\\'/g, "'");
    for (const k of Object.keys(STELLAR_WORDS)) expect(all, k).toContain(k);
  });

  it('no dash, no "Nice one", nothing breezy, on any page a route can show', () => {
    expect(strings.length).toBeGreaterThan(20);
    for (const s of strings) {
      const out = text(resultPage(stellar, s, s));
      expect(out, s).not.toMatch(/[—–]|Nice one|however you see fit/);
    }
    expect(stellarWords('a — b')).toBe('a: b');
  });

  it('a shop is sent to its home page; a customer gets no link; Tarkett goes back to the console', () => {
    expect(resultPage(stellar, 'Done', 'x')).toContain('href="/dashboard"');
    expect(confirmPage(stellar, 'Stop?', 'x', 'Yes', '/a', { back: null })).not.toContain('<a href');
    const c = confirmPage(stellar, 'Sign in to the console', 'x', 'Sign in', '/a', { back: { href: '/console', label: 'Go to the console' } });
    expect(c).toContain('href="/console"'); expect(c).not.toContain('/dashboard');
    expect(src('app/api/review-requests/unsubscribe/route.ts').match(/(?:resultPage|confirmPage)\(/g)!.length).toBe(src('app/api/review-requests/unsubscribe/route.ts').match(/NO_HOME_PAGE\)/g)!.length);
    const v = src('app/api/console/verify/route.ts');
    expect(v.match(/(?:resultPage|confirmPage)\(/g)!.length).toBe(v.match(/, TO_CONSOLE\)/g)!.length);
  });

  it('Chocka\'s pages are untouched by the Stellar options and wording', () => {
    const msg = 'Your reply is now live on Google. Nice one.';
    expect(resultPage(chocka, 'Reply published', msg, { back: null })).toBe(resultPage(chocka, 'Reply published', msg));
    expect(resultPage(chocka, 'Reply published', msg)).toContain('Nice one.');
    expect(confirmPage(chocka, 'A', 'b', 'c', '/d', { back: null })).toBe(confirmPage(chocka, 'A', 'b', 'c', '/d'));
  });
});
