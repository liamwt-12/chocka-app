import { type Tenant } from './tenant';

/**
 * The standalone HTML page returned by the link-click routes — `/api/posts/cancel`
 * and `/api/reviews/auto-reply`.
 *
 * These are not React pages. A retailer taps a link in an SMS or an email, and
 * the route answers with a complete document; there is no layout above it, so
 * `<TenantProvider>` and the root layout's CSS custom properties do not apply.
 * The brand has to be threaded in by hand, which is exactly why both copies
 * quietly rendered Chocka to every tenant until now.
 *
 * ONE COPY, because there were two byte-identical ones. Both routes had their own
 * `cancelPage` / `resultPage` differing only in the function name, so a change to
 * the padding in one would have silently drifted from the other. Sharing it also
 * makes the thing testable: a pure (tenant, title, message) → string.
 *
 * `title` and `message` are INTERPOLATED, not escaped. Every current caller passes
 * a string literal, plus one interpolation of `post.status`, which is a
 * database-controlled enum and not user input. If a caller ever wants to show
 * something a user supplied, escape it there or add escaping here — do not assume
 * this is safe by default.
 */
export function resultPage(t: Tenant, title: string, message: string, opts?: ActionPageOptions): string {
  if (t.slug === 'stellar') return stellarActionPage(t, title, message, undefined, opts);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title} — ${t.brandName}</title>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;800&display=swap" rel="stylesheet">
  <style>
    body { font-family: 'Plus Jakarta Sans', sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #f9fafb; }
    .card { text-align: center; max-width: 360px; padding: 40px; }
    h1 { color: ${t.palette.routeAccent}; font-size: 24px; font-weight: 800; margin-bottom: 8px; }
    p { color: #6b7280; font-size: 15px; line-height: 1.6; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${title}</h1>
    <p>${message}</p>
  </div>
</body>
</html>`;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/**
 * A confirmation page whose button POSTs back to the same link.
 *
 * WHY: the cancel and approve links in our emails used to act on a plain GET.
 * Email security scanners (Outlook Safe Links, Microsoft Defender, Mimecast and
 * others) open every link in a message to check it, so a scanner could cancel a
 * retailer's post, or publish a reply to a bad review, without anyone clicking.
 * Scanners follow links; they do not submit forms. So the GET now only shows
 * this page, and the action happens on the POST the button sends.
 *
 * `actionPath` is the path plus query string of the link itself. It is escaped
 * here because it comes from the request URL.
 */
export function confirmPage(t: Tenant, title: string, message: string, buttonLabel: string, actionPath: string, opts?: ActionPageOptions): string {
  if (t.slug === 'stellar') return stellarActionPage(t, title, message, { label: buttonLabel, actionPath }, opts);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex">
  <title>${escapeHtml(title)} | ${escapeHtml(t.brandName)}</title>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;800&display=swap" rel="stylesheet">
  <style>
    body { font-family: 'Plus Jakarta Sans', sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #f9fafb; }
    .card { text-align: center; max-width: 360px; padding: 40px; }
    h1 { color: ${t.palette.routeAccent}; font-size: 24px; font-weight: 800; margin-bottom: 8px; }
    p { color: #6b7280; font-size: 15px; line-height: 1.6; }
    button { margin-top: 16px; background: ${t.palette.routeAccent}; color: #fff; border: 0; border-radius: 10px; padding: 14px 22px; font: 600 15px 'Plus Jakarta Sans', sans-serif; cursor: pointer; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(message)}</p>
    <form method="POST" action="${escapeHtml(actionPath)}">
      <button type="submit">${escapeHtml(buttonLabel)}</button>
    </form>
  </div>
</body>
</html>`;
}

/**
 * Where the page sends the reader afterwards (Stellar only; Chocka's pages have no link).
 * The default is the shop's home page. A customer (unsubscribing) has no home page here,
 * so back: null shows no link; a Tarkett reader goes back to the console.
 */
export interface ActionPageOptions { back?: { href: string; label: string } | null }

/**
 * The words these routes share with Chocka, said the Stellar way: no dashes, no
 * "Nice one", nothing breezy. Exact strings, so a change to a route's wording shows
 * up in the tests rather than slipping through. Any dash left over becomes a colon.
 */
export const STELLAR_WORDS: Record<string, string> = {
  'Your reply is now live on Google. Nice one.': 'Your reply is now on your Google listing.',
  "We won't post that reply. Handle it however you see fit.": 'We will not post that reply. You can reply to the review yourself on Google, or leave it.',
  'This is usually temporary. Try the approve link again in a few minutes \u2014 the reply is still saved. If it keeps failing you can post it on Google directly.': 'This is usually temporary. Try the link again in a few minutes: the reply is still saved. If it keeps failing, you can post it on Google yourself.',
};
export function stellarWords(s: string): string {
  return (STELLAR_WORDS[s] ?? s).replace(/\s*[\u2014\u2013]\s*/g, ': ');
}

/**
 * Stellar's version of both pages (brand rebuild): the logo, Lato from this app, a
 * square black button, and a way back to the home page. Everything is escaped.
 * The page title uses a bar, never a dash.
 */
function stellarActionPage(t: Tenant, rawTitle: string, rawMessage: string, form?: { label: string; actionPath: string }, opts?: ActionPageOptions): string {
  const title = stellarWords(rawTitle);
  const message = stellarWords(rawMessage);
  const back = opts?.back === undefined ? { href: '/dashboard', label: 'Go to your home page' } : opts.back;
  const backLink = back ? `<a href="${escapeHtml(back.href)}">${escapeHtml(back.label)}${form ? ' instead' : ''}</a>` : '';
  return `<!DOCTYPE html>
<html lang="en-GB" data-brand="stellar">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex">
  <title>${escapeHtml(title)} | ${escapeHtml(t.brandName)}</title>
  <link rel="icon" href="/stellar-star.svg" type="image/svg+xml">
  <style>
    @font-face { font-family: 'Lato'; font-weight: 300; src: url('/fonts/lato/lato-light.woff2') format('woff2'); font-display: swap; }
    @font-face { font-family: 'Lato'; font-weight: 400; src: url('/fonts/lato/lato-normal.woff2') format('woff2'); font-display: swap; }
    @font-face { font-family: 'Lato'; font-weight: 700; src: url('/fonts/lato/lato-bold.woff2') format('woff2'); font-display: swap; }
    * { box-sizing: border-box; }
    body { margin: 0; background: #ffffff; color: #000000; font-family: 'Lato', -apple-system, 'Segoe UI', sans-serif; font-size: 18px; line-height: 1.55; }
    header { border-bottom: 1px solid #000000; display: flex; justify-content: center; }
    header img { display: block; width: 160px; height: auto; margin: 20px; }
    main { max-width: 640px; margin: 0 auto; padding: 56px 20px 64px; }
    h1 { color: ${t.palette.routeAccent}; font-weight: 300; font-size: clamp(36px, 6vw, 52px); line-height: 1.1; margin: 0 0 16px; }
    p { color: #333333; margin: 0 0 24px; }
    button { min-height: 52px; padding: 0 28px; background: #000000; color: #ffffff; border: 2px solid #000000; border-radius: 0; font: 700 18px 'Lato', sans-serif; cursor: pointer; }
    button:hover { background: #333333; border-color: #333333; }
    a { color: #000000; font-weight: 700; display: inline-flex; align-items: center; min-height: 44px; text-underline-offset: 4px; }
    :focus-visible { outline: 3px solid #000000; outline-offset: 3px; }
    @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
  </style>
</head>
<body>
  <header><img src="/brand/stellar/logo-secondary-black.svg" width="160" height="46" alt="Stellar, a brand by Tarkett"></header>
  <main>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(message)}</p>
    ${form ? `<form method="POST" action="${escapeHtml(form.actionPath)}"><button type="submit">${escapeHtml(form.label)}</button></form>
    ${backLink ? `<p style="margin-top:24px">${backLink}</p>` : ''}` : (backLink ? `<p>${backLink}</p>` : '')}
  </main>
</body>
</html>`;
}
