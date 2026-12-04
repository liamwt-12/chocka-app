/**
 * Review requests, version two: the shop sends its own (REVIEW_REQUESTS_SHOPS=on,
 * and REVIEW_REQUESTS=on to send at all). Both are off by default.
 *
 * The shop uploads a CSV (email, first name) or adds one customer at a time, sees
 * who would get the email and who would not, ticks that these are its own customers
 * and have not objected (never pre-ticked), and sends. Every rule of version one
 * still applies, because it goes through the same code (lib/review-requests-data.ts):
 * the limits per send and per day, nobody asked twice by the same shop within 12
 * months, the do-not-email list read before every single send, an unsubscribe link
 * and one-click headers, replies to the shop's own address, and no address stored:
 * an address is held only for the length of the request that sends to it, and only
 * its one-way code is kept (30 days for the send record, 12 months for "asked").
 *
 * What the shop is told about a row it cannot send to is deliberately plainer than
 * what an operator sees: "unsubscribed" would tell one shop that a person said no to
 * another shop, so the shop sees "cannot be emailed" instead.
 *
 * Tarkett never sees any of this: the console reads none of these tables (a test
 * holds lib/console-*.ts and app/api/console to that).
 */
import type { Tenant } from './tenant';
import { registeredAddress } from './legal-address';
import { reviewRequestsEnabled, hashKeyProblem, MAX_PER_BATCH, MAX_PER_SHOP_PER_DAY } from './review-requests';
import { prepareRequests, composeRequest, confirmationMatches, sendRequests, type RequestStore, type RequestShop, type SendDeps } from './review-requests-data';

export function shopRequestsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return (env.REVIEW_REQUESTS_SHOPS || '').trim().toLowerCase() === 'on';
}

/** The tick. The shop must send it as true itself, every time it sends. */
export const OWN_CUSTOMERS_CONFIRMATION = 'These are my own customers, and none of them has told me they do not want to hear from me.';

/** One customer, as a one-row file, so it goes through exactly the same checks. */
export function oneCustomerCsv(email: unknown, firstName: unknown): string {
  const clean = (v: unknown) => String(v ?? '').replace(/[",;\t\r\n]/g, ' ').trim().slice(0, 200);
  return `email,first_name\n${clean(email)},${clean(firstName)}\n`;
}

function shopReason(reason: string | null): string | null {
  if (!reason) return null;
  if (/^unsubscribed/.test(reason)) return 'cannot be emailed';
  return reason.replace("over this shop's limit", 'over your limit').replace(/ for all shops$/, ' (try again tomorrow)');
}

export interface ShopCtx { shop: RequestShop; store: RequestStore; tenant: Tenant; deps: Pick<SendDeps, 'send' | 'sleep' | 'gapMs' | 'budgetMs'>; env: Record<string, string | undefined>; now?: Date }

/**
 * { action: 'preview', csv } or { action: 'preview', email, firstName }: sends nothing, writes nothing.
 * { action: 'send', ...same, confirmCount, ownCustomers: true }: sends, if every switch and check allows.
 */
export async function handleShopRequest(body: any, ctx: ShopCtx): Promise<{ status: number; body: any }> {
  if (!shopRequestsEnabled(ctx.env)) return { status: 404, body: { error: 'Not found' } };
  if (body?.action !== 'preview' && body?.action !== 'send') return { status: 400, body: { error: 'Unknown action' } };
  if (hashKeyProblem()) return { status: 403, body: { error: 'Review requests cannot be sent just now. Nothing was sent.' } };
  const csv = typeof body.csv === 'string' && body.csv.trim() ? body.csv : oneCustomerCsv(body.email, body.firstName);
  const prepared = await prepareRequests(ctx.store, ctx.shop, csv, ctx.now ?? new Date());
  if (!prepared.plan) return { status: 400, body: { error: prepared.parsed.error } };
  const plan = prepared.plan;
  const sample = plan.toSend[0] ? composeRequest(ctx.shop, plan.toSend[0], ctx.tenant) : null;
  if (body.action === 'preview') {
    return { status: 200, body: {
      willSend: plan.toSend.length,
      rows: plan.lines.map((l) => ({ row: l.row, email: l.email, firstName: l.firstName, send: l.send, reason: shopReason(l.reason) })),
      limits: { perSend: MAX_PER_BATCH, perDay: MAX_PER_SHOP_PER_DAY, leftToday: plan.limits.shopLeftToday + plan.toSend.length },
      sample: sample ? { subject: sample.subject, text: sample.text, html: sample.html, replyTo: sample.replyTo } : null,
      confirmation: OWN_CUSTOMERS_CONFIRMATION,
      canSend: reviewRequestsEnabled(ctx.env) && !!registeredAddress(ctx.env),
    } };
  }
  if (body.ownCustomers !== true) return { status: 400, body: { error: 'Please tick to confirm these are your own customers and none of them has said they do not want to hear from you. Nothing was sent.' } };
  if (!reviewRequestsEnabled(ctx.env) || !registeredAddress(ctx.env)) return { status: 403, body: { error: 'Review requests cannot be sent just now. Nothing was sent.' } };
  if (!confirmationMatches(plan, body.confirmCount)) return { status: 409, body: { error: 'The list has changed since you checked it. Please check it again. Nothing was sent.' } };
  const result = await sendRequests(ctx.store, ctx.shop, plan, ctx.tenant, { ...ctx.deps, env: ctx.env });
  console.log(`[review-requests/shop] shop ${ctx.shop.id}: ${result.sent} sent, ${result.failed.length} failed, ${result.skipped.length} skipped, ${result.notReached.length} not reached`);
  return { status: result.refused ? 403 : 200, body: { sent: result.sent, notSent: result.failed.length + result.skipped.length + result.notReached.length } };
}
