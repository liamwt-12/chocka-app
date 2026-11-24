import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'fs';
import { resolve, join } from 'path';

const DIR = resolve(__dirname, '../stellar-site/how-it-works');
const page = readFileSync(join(DIR, 'index.html'), 'utf8');
const text = page.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');

describe('the explainer (stellar-site/how-it-works): unpublished, soft-gated, only what is built', () => {
  it('is noindex, and robots.txt still blocks the site', () => {
    expect(page).toMatch(/<meta name="robots" content="noindex/);
    expect(readFileSync(resolve(__dirname, '../stellar-site/robots.txt'), 'utf8')).toMatch(/Disallow: \//);
  });
  it('has a soft gate, which says in the code that it is not security, and still shows the page without scripts', () => {
    expect(page).toMatch(/A SOFT GATE\. THIS IS NOT SECURITY\./);
    expect(page).toMatch(/<div id="journey" hidden>/);
    expect(page).toMatch(/<noscript><style>#gate \{ display: none; \} #journey \{ display: block !important; \}/);
  });
  it('walks the whole journey, in order', () => {
    const order = ['invitation', 'You connect', 'The scoring moment', 'First fixes', 'A post', 'opening hours', 'Replies to reviews', 'Asking your customers', 'report on the 1st'];
    let at = -1;
    for (const s of order) { const i = page.indexOf(s); expect(i, s).toBeGreaterThan(at); at = i; }
  });
  it('never mentions photos or early previews, the word "free", or a dash', () => {
    expect(text).not.toMatch(/photo|preview/i);
    expect(text).not.toMatch(/\bfree\b|—/i);
  });
  it('every picture it uses is there, with words for people who cannot see it', () => {
    const imgs = Array.from(page.matchAll(/<img src="(img\/[^"]+)"[^>]*alt="([^"]*)"/g));
    expect(imgs.length).toBeGreaterThanOrEqual(10);
    for (const [, src, alt] of imgs) { expect(existsSync(join(DIR, src)), src).toBe(true); expect(alt.length).toBeGreaterThan(10); }
  });
});
