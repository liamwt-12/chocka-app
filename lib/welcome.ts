/**
 * The welcome email: one email, to a shop that has just connected its listing.
 *
 * NEVER COLD. It is only ever triggered by the shop connecting: there is no
 * list it is sent to, no schedule, no "reminder". A shop that has not connected
 * hears nothing from us; Tarkett makes first contact.
 *
 * OFF BY DEFAULT. Sends only when WELCOME_EMAIL is set to exactly "on".
 *
 * ONCE. users.welcome_email_sent_at is claimed with a conditional update before
 * anything is sent. If the claim does not win, nothing is sent. So it is safe
 * to call on every sign-in.
 *
 * It replaces the old day-by-day "onboarding sequence" for this purpose. That
 * job looked for a numbered step the app never writes, so it never sent
 * anything to anyone; it is left alone, and texts stay off.
 */
import { sendEmail } from './email';
import type { Tenant } from './tenant';

export function welcomeEmailEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return (env.WELCOME_EMAIL || '').trim().toLowerCase() === 'on';
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c]);

/** Subject and body. Pure. No promises about results, no prices, nothing the shop has not already been told on screen. */
export function welcomeEmail(params: { shopName: string; tenant: Tenant }): { subject: string; html: string; text?: string } {
  const { tenant } = params;
  if (tenant.slug === 'stellar') return stellarWelcomeEmail(params);
  const shop = esc(params.shopName || 'your shop');
  const brand = tenant.palette.brandStrong;
  const p = 'font-size:16px;line-height:1.6;color:#333;margin:0 0 16px;';
  const html = `
    <div style="font-family:-apple-system,'Helvetica Neue',Arial,sans-serif;max-width:520px;margin:0 auto;padding:36px 22px;color:#1A1A1A;">
      <div style="font-size:13px;font-weight:600;letter-spacing:0.12em;color:${brand};margin-bottom:28px;font-family:'Courier New',monospace;">${tenant.wordmark}</div>
      <h1 style="font-size:22px;margin:0 0 14px;">${shop} is connected</h1>
      <p style="${p}">Thank you. That was the only thing we needed from you.</p>
      <p style="${p}"><strong>Nothing has been changed on your Google listing.</strong> We only change something when you have seen exactly what it is and said yes.</p>
      <p style="${p}"><strong>What you can do next, whenever suits you:</strong></p>
      <ul style="font-size:16px;line-height:1.6;color:#333;margin:0 0 16px;padding-left:20px;">
        <li>See what we could improve on your listing, and pick what you want.</li>
        <li>Check your opening hours are right.</li>
        <li>Choose whether you want us to write a short post each week, or reply to your good reviews. Both are off until you turn them on.</li>
      </ul>
      <p style="margin:0 0 22px;"><a href="${tenant.appUrl}/dashboard" style="display:inline-block;background:${brand};color:#fff;text-decoration:none;font-weight:600;font-size:16px;padding:13px 22px;border-radius:8px;">Open my dashboard</a></p>
      <p style="${p}"><strong>You stay in charge.</strong> You are still the owner of your listing. You can undo anything we do, and you can remove us at any time in Google or by deleting your account in Settings.</p>
      <p style="${p}">Stuck, or want something put back? Reply to this email or write to <a href="mailto:${tenant.supportEmail}" style="color:${brand};">${tenant.supportEmail}</a>.</p>
      <div style="margin-top:32px;padding-top:18px;border-top:1px solid #eee;font-size:12px;color:#999;">You are getting this once, because you connected ${shop} to ${tenant.brandName} just now.</div>
    </div>`;
  return { subject: `${params.shopName || 'Your shop'} is connected to ${tenant.brandName}`, html };
}

/**
 * Stellar's welcome email: the same words, in the frame of the Stellar report email
 * (the logo, Lato, a square black button, #333333 for quieter text, nothing under 16px),
 * with a plain-text part.
 */
function stellarWelcomeEmail(params: { shopName: string; tenant: Tenant }): { subject: string; html: string; text: string } {
  const t = params.tenant;
  const shop = esc(params.shopName || 'your shop');
  const subject = `${params.shopName || 'Your shop'} is connected to ${t.brandName}`;
  const font = "'Lato', Arial, Helvetica, sans-serif";
  const p = `margin:0 0 16px;font-size:18px;line-height:1.55;color:#000000;font-family:${font};`;
  const next = [
    'See what we could improve on your listing, and pick what you want.',
    'Check your opening hours are right.',
    'Choose whether you want us to write a short post each week, or reply to your good reviews. Both are off until you turn them on.',
  ];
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
<h1 style="margin:0 0 20px;font-size:34px;line-height:1.15;font-weight:normal;color:#000000;font-family:${font};">${shop} is connected</h1>
<p style="${p}">Thank you. That was the only thing we needed from you.</p>
<p style="${p}"><strong>Nothing has been changed on your Google listing.</strong> We only change something when you have seen exactly what it is and said yes.</p>
<p style="${p}"><strong>What you can do next, whenever suits you:</strong></p>
<ul style="margin:0 0 24px;padding-left:22px;font-size:18px;line-height:1.55;color:#000000;font-family:${font};">${next.map((l) => `<li style="margin:0 0 6px;">${l}</li>`).join('')}</ul>
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#000000" style="background:#000000;">
<a href="${t.appUrl}/dashboard" style="display:inline-block;padding:16px 28px;font-family:${font};font-size:18px;font-weight:bold;color:#ffffff;text-decoration:none;">Open my home page</a>
</td></tr></table>
<p style="${p}margin-top:28px;"><strong>You stay in charge.</strong> You are still the owner of your listing. You can undo anything we do, and you can remove us at any time in Google or by deleting your account in Settings.</p>
</td></tr>
<tr><td style="padding:24px 0 0;font-family:${font};">
<p style="margin:0;padding-top:16px;border-top:1px solid #D1D3D4;font-size:16px;line-height:1.5;color:#333333;">Stuck, or want something put back? Reply to this email or write to <a href="mailto:${t.supportEmail}" style="color:#000000;">${t.supportEmail}</a>.</p>
<p style="margin:8px 0 0;font-size:16px;line-height:1.5;color:#333333;">You are getting this once, because you connected ${shop} to ${esc(t.brandName)} just now. <a href="${t.appUrl}/privacy" style="color:#333333;">Privacy</a></p>
</td></tr>
</table></td></tr></table>
</body></html>`;
  const text = [
    'STELLAR, a brand by Tarkett', '',
    `${params.shopName || 'Your shop'} is connected`, '',
    'Thank you. That was the only thing we needed from you.', '',
    'Nothing has been changed on your Google listing. We only change something when you have seen exactly what it is and said yes.', '',
    'What you can do next, whenever suits you:', ...next.map((l) => `- ${l}`), '',
    `Open your home page: ${t.appUrl}/dashboard`, '',
    'You stay in charge. You are still the owner of your listing. You can undo anything we do, and you can remove us at any time in Google or by deleting your account in Settings.', '',
    `Stuck, or want something put back? Reply to this email or write to ${t.supportEmail}.`,
    `You are getting this once, because you connected ${params.shopName || 'your shop'} to ${t.brandName} just now. Privacy: ${t.appUrl}/privacy`,
  ].join('\n');
  return { subject, html, text };
}

export interface WelcomeDb { from(table: string): any }

/**
 * Send the welcome email if it is switched on and has not been sent. Never
 * throws: connecting must not fail because an email did.
 */
export async function sendWelcomeOnce(
  db: WelcomeDb,
  user: { id: string; email?: string | null },
  shopName: string,
  tenant: Tenant,
  opts: { enabled?: boolean; send?: typeof sendEmail; now?: Date } = {},
): Promise<'sent' | 'off' | 'already' | 'no_address' | 'failed'> {
  try {
    if (!(opts.enabled ?? welcomeEmailEnabled())) return 'off';
    if (!user.email) return 'no_address';
    const now = (opts.now ?? new Date()).toISOString();
    // Claim it first. Only the request whose update changes a row may send.
    const { data, error } = await db.from('users').update({ welcome_email_sent_at: now }).eq('id', user.id).is('welcome_email_sent_at', null).select('id');
    if (error) { console.error(`[welcome] could not claim the welcome email for ${user.id}: ${error.message}`); return 'failed'; }
    if (!data?.length) return 'already';
    const { subject, html, text } = welcomeEmail({ shopName, tenant });
    const ok = await (opts.send ?? sendEmail)({ to: user.email, subject, html, ...(text ? { text } : {}), tenant });
    if (!ok) console.error(`[welcome] the welcome email for ${user.id} was not accepted for sending; it will not be retried`);
    return ok ? 'sent' : 'failed';
  } catch (err) {
    console.error('[welcome] unexpected failure, sign-in unaffected:', err);
    return 'failed';
  }
}
