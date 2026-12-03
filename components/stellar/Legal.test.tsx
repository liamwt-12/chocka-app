import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StellarLegalDoc, linkify } from './Legal';
import { STELLAR_TERMS, STELLAR_PRIVACY } from '@/lib/stellar-legal';

const hrefs = (html: string) => Array.from(html.matchAll(/<a [^>]*href="([^"]+)"/g)).map((m) => m[1]).filter((h) => !h.startsWith('/')).sort();

describe("links on the app's terms and privacy pages", () => {
  it('turn email addresses and the two outside pages into links, and nothing else', () => {
    const out = renderToStaticMarkup(createElement('p', null, ...linkify('Write to privacy@stellarlocal.co.uk or see ico.org.uk/make-a-complaint, or myaccount.google.com/permissions.')));
    expect(hrefs(out)).toEqual(['https://ico.org.uk/make-a-complaint/', 'https://myaccount.google.com/permissions', 'mailto:privacy@stellarlocal.co.uk']);
    expect(linkify('No links here.')).toEqual(['No links here.']);
  });
  it('carry the same outside links as the static pages', () => {
    for (const [doc, file] of [[STELLAR_TERMS, 'stellar-site/terms/index.html'], [STELLAR_PRIVACY, 'stellar-site/privacy/index.html']] as const) {
      const app = hrefs(renderToStaticMarkup(createElement(StellarLegalDoc, { doc })));
      const site = hrefs(readFileSync(resolve(__dirname, '../..', file), 'utf8'));
      expect(app).toEqual(site);
      expect(app.length).toBeGreaterThan(1);
    }
  });
});
