/**
 * Writes stellar-site/terms/index.html and stellar-site/privacy/index.html from
 * lib/stellar-legal.ts, so the static site says exactly what the app says.
 *   npx tsx scripts/build-stellar-legal.ts
 * Writes files only. Publishing the static site is a separate, manual step.
 */
import { writeFileSync } from 'node:fs';
import { STELLAR_TERMS, STELLAR_PRIVACY, LEGAL_UPDATED, type LegalDoc } from '../lib/stellar-legal';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const link = (s: string) => esc(s)
  .replace(/(hello|privacy)@stellarlocal\.co\.uk/g, '<a href="mailto:$1@stellarlocal.co.uk">$1@stellarlocal.co.uk</a>')
  .replace(/myaccount\.google\.com\/permissions/g, '<a href="https://myaccount.google.com/permissions">myaccount.google.com/permissions</a>')
  .replace(/ico\.org\.uk\/make-a-complaint/g, '<a href="https://ico.org.uk/make-a-complaint/">ico.org.uk/make-a-complaint</a>');

export const SITE_CSS = `
    @font-face { font-family: 'Lato'; font-weight: 300; font-display: swap; src: url('/assets/fonts/lato-light.woff2') format('woff2'); }
    @font-face { font-family: 'Lato'; font-weight: 400; font-display: swap; src: url('/assets/fonts/lato-normal.woff2') format('woff2'); }
    @font-face { font-family: 'Lato'; font-weight: 700; font-display: swap; src: url('/assets/fonts/lato-bold.woff2') format('woff2'); }
    * { box-sizing: border-box; }
    body { margin: 0; background: #fff; color: #000; font-family: 'Lato', -apple-system, 'Segoe UI', sans-serif; font-size: 18px; line-height: 1.6; }
    a { color: inherit; text-underline-offset: 3px; } a:focus-visible { outline: 3px solid #000; outline-offset: 3px; }
    .skip { position: absolute; left: -9999px; display: inline-flex; align-items: center; min-height: 44px; padding: 0 16px; background: #000; color: #fff; } .skip:focus { left: 8px; top: 8px; }
    header { border-bottom: 1px solid #000; display: flex; justify-content: center; }
    header img { display: block; width: 160px; height: auto; margin: 20px; }
    main { max-width: 760px; margin: 0 auto; padding: 48px 20px 32px; }
    .eyebrow { font-size: 16px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; margin: 0; }
    h1 { font-weight: 300; font-size: clamp(36px, 6vw, 60px); line-height: 1.08; margin: 12px 0 8px; }
    h2 { font-weight: 700; font-size: 19px; margin: 40px 0 8px; }
    p, li { max-width: 42em; } p { margin: 0 0 10px; } .muted { color: #333; } .lead { font-weight: 300; font-size: 22px; line-height: 1.45; margin-top: 20px; }
    ul { padding-left: 1.25em; margin: 10px 0; } li + li { margin-top: 6px; }
    footer { border-top: 1px solid #000; padding: 12px 0 48px; }
    footer .in { max-width: 760px; margin: 0 auto; padding: 0 20px; display: flex; flex-wrap: wrap; gap: 0 24px; align-items: center; }
    footer a { display: inline-flex; align-items: center; min-height: 44px; font-weight: 700; }
    .end { display: block; width: 36px; height: 36px; margin-top: 40px; }`;

export function sitePage(title: string, body: string, description: string): string {
  return `<!doctype html>
<html lang="en-GB">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)} | Stellar Local</title>
  <meta name="description" content="${esc(description)}">
  <meta name="robots" content="noindex">
  <link rel="icon" href="/assets/star-black.svg" type="image/svg+xml">
  <style>${SITE_CSS}
  </style>
</head>
<body>
  <a class="skip" href="#main">Skip to the content</a>
  <header><a href="/"><img src="/assets/logo-secondary-black.svg" width="160" height="46" alt="Stellar, a brand by Tarkett"></a></header>
  <main id="main">
${body}
  </main>
  <footer><div class="in"><a href="/privacy/">Privacy</a><a href="/terms/">Terms</a><span class="muted">Operated by Useful for Humans Ltd</span></div></footer>
</body>
</html>
`;
}

export function docBody(doc: LegalDoc): string {
  const s = doc.sections.map((x) => [
    `    <h2 id="${x.id}">${esc(x.heading)}</h2>`,
    ...(x.paragraphs || []).map((p) => `    <p>${link(p)}</p>`),
    x.list ? `    <ul>${x.list.map((l) => `<li>${link(l)}</li>`).join('')}</ul>` : '',
    ...(x.after || []).map((p) => `    <p>${link(p)}</p>`),
  ].filter(Boolean).join('\n')).join('\n');
  return `    <p class="eyebrow">Stellar Local</p>\n    <h1>${esc(doc.title)}</h1>\n    <p class="muted">Last updated ${esc(LEGAL_UPDATED)}</p>\n    <p class="lead">${link(doc.intro)}</p>\n${s}\n    <img class="end" src="/assets/star-black.svg" alt="">`;
}

if (process.argv[1]?.endsWith('build-stellar-legal.ts')) {
  writeFileSync('stellar-site/terms/index.html', sitePage(STELLAR_TERMS.title, docBody(STELLAR_TERMS), 'The terms for retailers using Stellar Local.'));
  writeFileSync('stellar-site/privacy/index.html', sitePage(STELLAR_PRIVACY.title, docBody(STELLAR_PRIVACY), 'How Stellar Local handles information.'));
  console.log('wrote stellar-site/terms/index.html and stellar-site/privacy/index.html');
}
