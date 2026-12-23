/**
 * The monthly summary email to named Tarkett recipients (CONSOLE_SUMMARY_EMAILS, off).
 * Built from what the console already shows: totals across shops, the score trend,
 * who needs a call and the latest campaign. No customer details, no review-request
 * data, no Google logins, and no single shop's raw figures (only names and reasons).
 */
import type { ConsoleData } from './console-data';

export function consoleSummaryEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return (env.CONSOLE_SUMMARY_EMAILS || '').trim().toLowerCase() === 'on';
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
const n = (x: number) => x.toLocaleString('en-GB');
const shops = (x: number) => `${n(x)} shop${x === 1 ? '' : 's'}`;

export function consoleSummaryEmail(d: ConsoleData, opts: { consoleUrl: string; logoUrl: string; recipientName?: string | null }): { subject: string; text: string; html: string } {
  const s = d.summary;
  const month = s.monthLabel;
  const trend = d.trend.filter((t) => t.average !== null);
  const now = trend[trend.length - 1];
  const prev = trend.length > 1 ? trend[trend.length - 2] : null;
  const headline = [
    `${shops(s.shops.live)} live, ${n(s.shops.connectedNotLive)} connected and not live yet, ${s.shops.invited === null ? 'and the links could not be read' : `${n(s.shops.invited)} invited`}.`,
    now ? `Average score of joined shops: ${now.average} out of 100 across ${now.shops} shop${now.shops === 1 ? '' : 's'}${prev && prev.average !== null ? `, ${prev.average} the month before` : ''}.` : 'No joined shop has been scored yet.',
    s.reviews.rating !== null ? `Network rating: ${s.reviews.rating} from ${n(s.reviews.totalReviews || 0)} reviews across ${shops(s.reviews.ratedShops)}.` : '',
  ].filter(Boolean);
  const totals = s.totals.lines.map((l) => `${l.label}: ${n(l.thisMonth)}${l.before !== null && l.sameShopsThisMonth !== null ? ` (the same shops: ${n(l.sameShopsThisMonth)}, against ${n(l.before)} in ${s.totals.beforeLabel})` : ''}.`);
  const movement = `Against their own start: ${s.improvement.rising} rising, ${s.improvement.steady} steady, ${s.improvement.falling} falling, ${s.improvement.tooEarly} too early to say${s.improvement.unread ? `, ${s.improvement.unread} could not be read` : ''}.`;
  const calls = d.needsCall.slice(0, 10).map((c) => `${c.name}${c.town ? `, ${c.town}` : ''}${c.rep ? ` (${c.rep})` : ''}: ${c.reasons.join('; ')}`);
  const latest = d.campaigns?.[0];
  const campaign = latest?.result.network ? [`${latest.row.name} (${latest.row.start_date} to ${latest.row.end_date}):`, ...latest.result.network.lines.slice(0, 4), latest.result.caveat] : [];
  const subject = `Stellar Local: the network in ${month}`;
  const sections: Array<[string, string[]]> = [
    ['Headline', headline],
    [`Google's figures for ${month}`, [...totals, s.totals.note].filter(Boolean)],
    ['Movement', [movement]],
    [`Who needs a call (${d.needsCall.length})`, [...calls, ...(d.linksKnown === false ? ['The links could not be read, so shops that have not joined may be missing.'] : calls.length ? [] : ['Nobody this month.'])]],
    ...(campaign.length ? [['The latest campaign', campaign] as [string, string[]]] : []),
  ];
  const text = [
    'STELLAR, a brand by Tarkett', '', subject, '',
    ...sections.flatMap(([h, lines]) => [h.toUpperCase(), ...lines.map((l) => `- ${l}`), '']),
    `See everything in the console: ${opts.consoleUrl}`, '',
    'You receive this because you are named as a recipient for the Stellar Local console. Reply to this email to stop it.',
  ].join('\n');
  const font = "'Lato', Arial, Helvetica, sans-serif";
  const html = `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="color-scheme" content="light only"><title>${esc(subject)}</title></head>
<body style="margin:0;background:#ffffff;color:#000000;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;"><tr><td align="center" style="padding:0 0 24px;border-bottom:1px solid #000000;">
<img src="${opts.logoUrl}" width="160" height="46" alt="STELLAR" style="display:block;border:0;font-family:${font};font-size:22px;letter-spacing:6px;color:#000000;"></td></tr>
<tr><td style="padding:24px 0 0;font-family:${font};font-size:16px;line-height:1.55;color:#000000;">
<h1 style="font-size:28px;font-weight:normal;margin:0 0 16px;">${esc(subject)}</h1>
${sections.map(([h, lines]) => `<h2 style="font-size:16px;margin:24px 0 8px;letter-spacing:1px;text-transform:uppercase;">${esc(h)}</h2>${lines.map((l) => `<p style="margin:0 0 6px;">${esc(l)}</p>`).join('')}`).join('\n')}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:24px;"><tr><td bgcolor="#000000"><a href="${opts.consoleUrl}" style="display:inline-block;padding:14px 24px;color:#ffffff;font-weight:bold;text-decoration:none;font-family:${font};">Open the console</a></td></tr></table>
<p style="margin:24px 0 0;font-size:16px;color:#333333;">You receive this because you are named as a recipient for the Stellar Local console. Reply to this email to stop it.</p>
</td></tr></table></td></tr></table></body></html>`;
  return { subject, text, html };
}
