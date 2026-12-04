/**
 * The console sign-in email (Tarkett). Stellar's plain email frame: the logo, Lato,
 * a square black button, nothing under 16px, and a plain-text part.
 */
import type { Tenant } from './tenant';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c]);

export function consoleLoginEmail(p: { link: string; minutes: number; tenant: Tenant }): { subject: string; html: string; text: string } {
  const t = p.tenant;
  const subject = `Your ${t.brandName} console sign-in link`;
  const font = "'Lato', Arial, Helvetica, sans-serif";
  const line = `Here is your sign-in link for the ${t.brandName} console. It works once, for ${p.minutes} minutes.`;
  const html = `<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only">
<title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#ffffff;color:#000000;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff;"><tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#ffffff;">
<tr><td align="center" style="padding:8px 0 32px;border-bottom:1px solid #000000;">
<img src="${t.appUrl}/brand/stellar/logo-email.png" width="160" height="46" alt="STELLAR" style="display:block;border:0;width:160px;height:46px;font-family:${font};font-size:22px;line-height:46px;letter-spacing:6px;text-align:center;color:#000000;">
</td></tr>
<tr><td style="padding:32px 0 0;font-family:${font};">
<p style="margin:0 0 24px;font-size:18px;line-height:1.55;color:#000000;">${esc(line)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#000000" style="background:#000000;">
<a href="${esc(p.link)}" style="display:inline-block;padding:16px 28px;font-family:${font};font-size:18px;font-weight:bold;color:#ffffff;text-decoration:none;">Sign in to the console</a>
</td></tr></table>
<p style="margin:24px 0 0;font-size:16px;line-height:1.5;color:#333333;">If you did not ask for this, you can ignore it. Nobody can sign in without the link.</p>
</td></tr>
</table></td></tr></table>
</body></html>`;
  const text = [line, '', `Sign in to the console: ${p.link}`, '', 'If you did not ask for this, you can ignore it. Nobody can sign in without the link.'].join('\n');
  return { subject, html, text };
}
