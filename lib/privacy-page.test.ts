import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// The public privacy page on stellarlocal.co.uk (stellar-site/privacy). It must
// describe only what the service does. Review requests are not live, so the page
// must not say customers' contact details are collected for them.
const html = readFileSync(new URL('../stellar-site/privacy/index.html', import.meta.url), 'utf8');
const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('the public privacy page', () => {
  it('describes review requests only as something a shop may use, with the agreed rules, and says nothing about reminders', () => {
    // Wording, Nov 2026: the notice now covers review requests (the shop as controller,
    // the do-not-email list as ours, the retention periods). It is still off in production.
    expect(text).toMatch(/If your shop uses review requests/);
    expect(text).toMatch(/30 days/);
    expect(text).toMatch(/12 months/);
    expect(text).toMatch(/keep only the one-way code/);
    expect(text).not.toMatch(/gentle reminder|STOP option|reminders will/i);
  });

  it('still covers what the service does do, and says what Tarkett receives', () => {
    for (const s of ['What we hold', 'Where your business details came from', 'Your Google account', 'What Tarkett receives', 'Who helps us', 'How long we keep it', 'Your rights', 'privacy@stellarlocal.co.uk', 'Useful for Humans Ltd']) expect(text).toContain(s);
    expect(text).toMatch(/Last updated \d{1,2} [A-Z][a-z]+ 20\d\d/);
    expect(text).not.toMatch(/\bfree\b|\u2014/i);
  });

  it('is well formed: every table, row, paragraph and section that opens also closes', () => {
    for (const tag of ['table', 'thead', 'tbody', 'tr', 'td', 'th', 'p', 'h2', 'div', 'main', 'body', 'html']) {
      const open = (html.match(new RegExp(`<${tag}[\\s>]`, 'g')) || []).length;
      const close = (html.match(new RegExp(`</${tag}>`, 'g')) || []).length;
      expect(close, tag).toBe(open);
    }
  });
});
