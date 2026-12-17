/**
 * What the Tarkett console shows. Read only, and only reachable through the
 * console API, which is behind the TARKETT_CONSOLE_ENABLED flag and the
 * funder login (lib/funder-auth.ts).
 *
 * WHAT IS SHOWN, per shop in Tarkett's network on Stellar:
 *   everyone:            name, town (Tarkett's own published data), where they are
 *                        in the pilot, and their Google connection status
 *   participating shops: presence score at activation, posts and replies in the
 *                        last 30 days, change in customer actions and views against
 *                        the same weeks last year (percentages, as in the league),
 *                        ad start date
 * WHAT IS NEVER SHOWN: contact details, phone numbers, review text, anything
 * about a shop's customers, and any score for a shop that has not joined.
 */
import { scoreTrend, lastMonths, adoptionFunnel, whoNeedsACall, type TrendMonth, type FunnelStep, type CallEntry } from './console-extra';
import { onConsole } from './estate-list';
import { firstOpenedAt, summariseChanges, shopSplit, CHANGE_SUMMARY_COLUMNS, type ShopSplit } from './estate-console';
import { campaignsEnabled, listCampaignsWithEffect } from './campaign-data';
import { campaignPostsEnabled, loadBriefs, type BriefView } from './campaign-posts';
import { pilotStatus, type PilotInvite, type PilotUser } from './pilot';
import { shopStatus, STATUS_USER_COLUMNS, type StatusInvite } from './shop-status';
import { ADMIN_LABELS, type ConnectionStatus } from './ownership';
import { MANAGER_EMBED } from './managed-access';
import { loadMetricRows, loadMetricRanges, isoDate, totalsFor, previousMonth, lastReportableDate, type MetricRow } from './metrics';
import { sameMonthLastYear } from './year-on-year';
import { inChunks } from './monthly-report';
import { buildNetworkSummary, type NetworkSummary, type ShopMonth } from './network-summary';
import type { ShopReviews } from './review-snapshot';
import { buildLeague, leagueRanges, type LeagueEntry, type LeagueExcluded } from './league';
import { loadShopCredit, networkCredit, type NetworkCredit } from './review-request-credit';
import { scoreLeague, scoreLeagueEnabled, leagueEligible, type LeagueShop, type ScoreLeague } from './score-league';
import { compareAdPeriod, comparisonRanges } from './ad-comparison';
import { adVerdict, formatPounds } from './ad-spend';

export interface ConsoleShop {
  retailerId: string;
  name: string;
  town: string | null;
  pilotState: string;
  /** Why a shop is not live yet, and what would help, in plain words. Null when it is live. */
  statusNote: { label: string; why: string; action: string } | null;
  /** Live, with nothing being done for it (posts and replies off, or paused). */
  quiet: boolean;
  connection: string | null;
  participating: boolean;
  joinedOn: string | null;
  scoreAtActivation: number | null;
  postsLast30: number | null;
  repliesLast30: number | null;
  /** When the shop first opened its link (stored on the invite), or null. */
  linkOpenedAt: string | null;
  /** What we changed in the last 30 days, from the type, field and date of each change only (lib/estate-console.ts). */
  changes: string | null;
  /** Calls, direction requests and website clicks, latest four weeks, with the same weeks last year. */
  split: ShopSplit | null;
  actionsChange: number | null;
  viewsChange: number | null;
  improvement: string | null;
  adStartDate: string | null;
  /** What has been spent on ads for this shop, as text ("£250"). Never sent to the shop. */
  adSpend: string | null;
  /** Change alongside the ads, in words and a percentage. No raw counts. */
  adChange: { label: string; detail: string; flag: boolean } | null;
  /** Added in the console extension (Nov 2026). Joined shops only, except region and rep. */
  region: string | null;
  rep: string | null;
  latestScore: number | null;
  scoreMovement: number | null;
  /** The shop's Google rating and review count: public on Google, and disclosed to shops in the terms. */
  rating: number | null;
  reviewCount: number | null;
  unanswered: number | null;
  accessLost: boolean;
  held: string | null;
}

export interface ConsoleData {
  generatedAt: string;
  counts: Record<string, number>;
  shops: ConsoleShop[];
  league: { ranked: LeagueEntry[]; excluded: LeagueExcluded[] };
  /** The monthly network summary (lib/network-summary.ts). */
  summary: NetworkSummary;
  /** The network score by month, from score_snapshots (joined shops only). */
  trend: TrendMonth[];
  /** The score league, the whole table (SCORE_LEAGUE=on only), or null. */
  scoreLeague: ScoreLeague | null;
  /** Review requests across the network, finished sends only, from 3 shops up (lib/review-request-credit.ts); null otherwise. */
  reviewRequests: NetworkCredit | null;
  funnel: FunnelStep[];
  needsCall: CallEntry[];
  /** Campaigns and the figures during them (CAMPAIGNS=on only), or null. */
  campaigns: Awaited<ReturnType<typeof listCampaignsWithEffect>> | null;
  /** Campaign posts sent to shops, and how many accepted, declined or ignored each (CAMPAIGN_POSTS=on only). */
  briefs: BriefView[] | null;
}

interface Db { from(table: string): any }

/** The retailer columns lib/shop-status.ts needs to decide whether a shop is live. */
export const LEAGUE_RETAILER_COLUMNS = 'id, name, town, user_id, connection_status, connection_detail, connection_checked_at, connect_issue, connect_issue_at, invite_bounced_at, listing_confirmed_at';

export async function loadConsoleData(db: Db, tenantId: string, now: Date = new Date()): Promise<ConsoleData> {
  const { data: retailers, error } = await db
    .from('retailers')
    .select(`${LEAGUE_RETAILER_COLUMNS}, region, ad_start_date, ad_spend_pence, list_status, exclude_from_count`)
    .eq('tenant_id', tenantId)
    .order('name');
  if (error) throw error;
  // Only shops on Tarkett's list (or on hold), and never a test shop (lib/estate-list.ts): the console reads "of 98".
  const rows = (retailers || []).filter(onConsole);
  const ids = rows.map((r: any) => r.id);
  const userIds = rows.map((r: any) => r.user_id).filter(Boolean);

  const { data: invites } = ids.length
    ? await db.from('retailer_invites').select('id, retailer_id, status, expires_at, created_at, accepted_at, opened_at').in('retailer_id', ids)
    : { data: [] };
  // Tokens are read only to decide whether access works. They never leave this function.
  const { data: users, error: usersError } = userIds.length
    ? await db.from('users')
        .select(`id, google_refresh_token, token_status, token_invalid_at, managed_by_user_id, ${STATUS_USER_COLUMNS}, ${MANAGER_EMBED}, profiles ( id, created_at, audit_score, audit_score_after, google_location_name, review_rating, review_count, reviews_read, reviews_answered, review_snapshot_at )`)
        .in('id', userIds)
    : { data: [], error: null };
  // A failed read is an error, not "nobody has joined": without the accounts every shop would read as not connected.
  if (usersError) throw new Error(`could not read the accounts: ${usersError.message}`);
  const userById = new Map<string, any>((users || []).map((u: any) => [u.id, u]));
  // Which rep looks after which shop (imported by an operator). A missing table means none yet.
  const { data: reps } = ids.length ? await db.from('shop_reps').select('retailer_id, rep_name').in('retailer_id', ids) : { data: [] };
  const repById = new Map<string, string>((reps || []).map((x: any) => [x.retailer_id, x.rep_name]));

  const since30 = new Date(now.getTime() - 30 * 86_400_000).toISOString();
  const leagueInputs: Parameters<typeof buildLeague>[0] = [];
  const withProfile: Array<{ shop: ConsoleShop; profileId: string; adStart: string | null; spend: number | null }> = [];
  // Each live shop's review totals, for the network rating. Only ever shown added up.
  const reviewTotals: ShopReviews[] = [];
  const joined: Array<{ shop: ConsoleShop; profileId: string; joinedOn: string }> = [];
  const shops: ConsoleShop[] = [];
  const leagueShops: LeagueShop[] = [];

  for (const r of rows) {
    const user: PilotUser | null = r.user_id ? userById.get(r.user_id) ?? null : null;
    const shopInvites = (invites || []).filter((i: any) => i.retailer_id === r.id) as PilotInvite[];
    const state = pilotStatus(r, user, shopInvites, now).state;
    const full = shopStatus(r, user, shopInvites as StatusInvite[], now);
    const profile = (user as any)?.profiles?.[0] ?? null;
    // Taking part = connected with a listing bound. Whether it is LIVE is the
    // state above, decided in lib/shop-status.ts like everywhere else.
    const participating = !!(r.user_id && profile?.google_location_name);
    const shop: ConsoleShop = {
      retailerId: r.id, name: r.name, town: r.town, pilotState: state,
      // A live shop with nothing switched on keeps its note: it is live, and it is quiet.
      statusNote: (full.live && !full.quiet) || full.key === 'not_invited' ? null : { label: full.label, why: full.why, action: full.action },
      quiet: full.quiet,
      connection: r.connection_status ? ADMIN_LABELS[r.connection_status as ConnectionStatus] ?? r.connection_status : null,
      participating, joinedOn: null, scoreAtActivation: null, postsLast30: null, repliesLast30: null,
      actionsChange: null, viewsChange: null, improvement: null, adStartDate: participating ? r.ad_start_date ?? null : null,
      adSpend: participating && r.ad_spend_pence != null ? formatPounds(r.ad_spend_pence) : null, adChange: null,
      linkOpenedAt: firstOpenedAt(shopInvites), changes: null, split: null,
      region: r.region ?? null, rep: repById.get(r.id) ?? null,
      latestScore: null, scoreMovement: null, rating: null, reviewCount: null, unanswered: null,
      accessLost: !!(user as any) && (user as any).token_status === 'invalid',
      held: r.connection_status && ['check_listing', 'waiting_google'].includes(r.connection_status) && !(r.connection_status === 'check_listing' && r.listing_confirmed_at) ? (ADMIN_LABELS[r.connection_status as ConnectionStatus] ?? r.connection_status) : null,
    };
    if (participating) {
      const joinedOn = isoDate(new Date(profile.created_at));
      shop.joinedOn = joinedOn;
      shop.scoreAtActivation = profile.audit_score ?? null;
      shop.latestScore = profile.audit_score_after ?? profile.audit_score ?? null;
      shop.scoreMovement = shop.latestScore !== null && shop.scoreAtActivation !== null ? shop.latestScore - shop.scoreAtActivation : null;
      shop.rating = profile.review_rating === null || profile.review_rating === undefined ? null : Number(profile.review_rating);
      shop.reviewCount = typeof profile.review_count === 'number' ? profile.review_count : null;
      shop.unanswered = typeof profile.reviews_read === 'number' && typeof profile.reviews_answered === 'number' ? Math.max(0, profile.reviews_read - profile.reviews_answered) : null;
      joined.push({ shop, profileId: profile.id, joinedOn });
      leagueShops.push({ retailerId: r.id, profileId: profile.id, name: r.name, town: r.town, eligible: leagueEligible(full.live, shop.held) });
      withProfile.push({ shop, profileId: profile.id, adStart: r.ad_start_date ?? null, spend: r.ad_spend_pence ?? null });
      reviewTotals.push({ live: full.live, rating: profile.review_rating === null || profile.review_rating === undefined ? null : Number(profile.review_rating), count: profile.review_count, read: profile.reviews_read, answered: profile.reviews_answered, snapshotAt: profile.review_snapshot_at });
    }
    shops.push(shop);
  }

  // Each joined shop's counts and league figures: ten shops at a time, not one
  // after another, and one shop's failed read leaves that shop's figures blank
  // instead of taking the page down.
  await inChunks(joined, 10, async ({ shop, profileId, joinedOn }) => {
    try {
      const { count: posts, error: postsError } = await db.from('scheduled_posts').select('id', { count: 'exact', head: true })
        .eq('profile_id', profileId).eq('status', 'published').gte('published_at', since30);
      const { count: replies, error: repliesError } = await db.from('review_replies').select('id, reviews!inner(profile_id)', { count: 'exact', head: true })
        .eq('reviews.profile_id', profileId).eq('status', 'published').gte('published_at', since30);
      // A count that could not be read is shown as unknown, not as none.
      shop.postsLast30 = postsError ? null : posts ?? 0;
      shop.repliesLast30 = repliesError ? null : replies ?? 0;
      // What we changed: the type, field name and date of each change ONLY. Never the before or after values
      // (review replies and post text sit there). A failed read leaves the summary blank, nothing else.
      try {
        const { data: changeRows, error: changeError } = await db.from('change_log').select(CHANGE_SUMMARY_COLUMNS)
          .eq('profile_id', profileId).eq('status', 'applied').neq('source', 'revert').is('reverted_at', null).gte('created_at', since30).order('created_at', { ascending: false }).limit(200);
        shop.changes = changeError ? null : summariseChanges(changeRows || [], shop.postsLast30, shop.repliesLast30);
      } catch { shop.changes = null; }
      // The latest four weeks, the same four weeks last year, and the weeks before joining (lib/league.ts).
      const metricRows: MetricRow[] = await loadMetricRanges(db, profileId, leagueRanges(joinedOn, now));
      shop.split = shopSplit(metricRows, joinedOn, now);
      leagueInputs.push({ retailerId: shop.retailerId, name: shop.name, town: shop.town, activatedOn: joinedOn, rows: metricRows });
    } catch (e) {
      shop.improvement = 'Not worked out: the figures could not be read just now';
      console.error(`[console] figures failed for ${shop.retailerId}: ${String((e as any)?.message).slice(0, 160)}`);
    }
  });

  // Change alongside the ads (lib/ad-spend.ts): each shop with an ad start
  // date, against the shops with none over the same weeks. Rows for the
  // no-ads shops are loaded once per start date.
  const noAds = withProfile.filter((x) => !x.adStart);
  const noAdsRows = new Map<string, MetricRow[][]>();
  for (const x of withProfile.filter((y) => y.adStart)) {
    try {
      const ranges = comparisonRanges(x.adStart!);
      // Ten at a time, like the monthly report does.
      if (!noAdsRows.has(x.adStart!)) noAdsRows.set(x.adStart!, await inChunks(noAds, 10, (n) => loadMetricRanges(db, n.profileId, ranges)));
      const v = adVerdict(x.spend, compareAdPeriod(x.adStart!, await loadMetricRanges(db, x.profileId, ranges), noAdsRows.get(x.adStart!)!, now));
      x.shop.adChange = { label: v.label, detail: v.detail, flag: v.flag };
    } catch (e) { console.error(`[console] ad comparison failed for ${x.shop.retailerId}: ${String((e as any)?.message).slice(0, 160)}`); }
  }

  const league = buildLeague(leagueInputs, now);
  for (const e of league.ranked) {
    const s = shops.find((x) => x.retailerId === e.retailerId)!;
    s.actionsChange = e.actionsChange; s.viewsChange = e.viewsChange; s.improvement = e.band;
  }
  for (const e of league.excluded) {
    const s = shops.find((x) => x.retailerId === e.retailerId)!;
    s.improvement = `Not ranked: ${e.reason}`;
  }

  // The last complete month, the same month a year earlier, and the month
  // before, per shop, for the network totals. Two reads per shop.
  const month = previousMonth(now);
  const before = previousMonth(new Date(`${month.from}T12:00:00Z`));
  const lastYear = sameMonthLastYear(month.from);
  const months: ShopMonth[] = [];
  // Ten at a time, not one after another: at 180 shops this is 18 short waits.
  await inChunks(withProfile, 10, async (x) => {
    try {
      const rows = await loadMetricRows(db, x.profileId, before.from, month.to);
      const earlier = await loadMetricRows(db, x.profileId, lastYear.from, lastYear.to);
      months.push({ retailerId: x.shop.retailerId, thisMonth: totalsFor(rows, month.from, month.to), lastMonth: totalsFor(rows, before.from, before.to), sameMonthLastYear: totalsFor(earlier, lastYear.from, lastYear.to) });
    } catch (e) { console.error(`[console] month figures failed for ${x.shop.retailerId}: ${String((e as any)?.message).slice(0, 160)}`); }
  });
  const dayOf = (iso: string) => Number(iso.slice(8, 10));
  const monthName = (from: string) => new Date(`${from}T12:00:00Z`).toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const summary = buildNetworkSummary(shops, league, months, {
    label: monthName(month.from),
    days: dayOf(month.to), daysBefore: dayOf(before.to),
    lastYearLabel: monthName(lastYear.from), daysLastYear: lastYear.days,
    // Google's last few days arrive late. Until they are in, last month is understated.
    complete: lastReportableDate(now) >= month.to,
  }, reviewTotals, now);

  const counts = shops.reduce((acc: Record<string, number>, s) => { acc[s.pilotState] = (acc[s.pilotState] || 0) + 1; return acc; }, {});

  // The network score by month: joined shops' measurements (score_snapshots), the last 12 months.
  const months12 = lastMonths(12, now);
  const { data: snaps } = await db.from('score_snapshots').select('profile_id, measured_at, total').eq('tenant_id', tenantId).gte('measured_at', `${months12[0]}T00:00:00Z`);
  const trend = scoreTrend((snaps || []).map((x: any) => ({ profileId: x.profile_id, measuredAt: x.measured_at, total: x.total })), months12);
  // Review requests, added up: only shops that sent, and only from 3 shops up. Counts only.
  let reviewRequestTotals: NetworkCredit | null = null;
  try {
    const { data: sends } = await db.from('review_request_sends').select('retailer_id').eq('tenant_id', tenantId).gte('sent_at', new Date(now.getTime() - 180 * 86_400_000).toISOString());
    const senders: string[] = Array.from(new Set<string>((sends || []).map((x: any) => String(x.retailer_id))));
    if (senders.length >= 3) {
      const byRetailer = new Map(joined.map((j) => [j.shop.retailerId, j.profileId]));
      const perShop = [] as Array<{ retailerId: string; credits: Awaited<ReturnType<typeof loadShopCredit>> }>;
      for (const id of senders) perShop.push({ retailerId: id, credits: await loadShopCredit(db, id, byRetailer.get(id) ?? null, now) });
      reviewRequestTotals = networkCredit(perShop);
    }
  } catch (e: any) { console.error('[console] review request totals left out:', e?.message || e); }
  const scoreLeagueTable = scoreLeagueEnabled() ? scoreLeague(leagueShops, (snaps || []).map((x: any) => ({ profileId: x.profile_id, measuredAt: x.measured_at, total: x.total })), now) : null;

  const invitedIds = new Set((invites || []).map((i: any) => i.retailer_id));
  const openedIds = new Set((invites || []).filter((i: any) => i.opened_at || i.accepted_at).map((i: any) => i.retailer_id));
  const funnel = adoptionFunnel(shops.map((x) => ({ pilotState: x.pilotState, invited: invitedIds.has(x.retailerId), opened: openedIds.has(x.retailerId) || x.participating, participating: x.participating, quiet: x.quiet })));
  const needsCall = whoNeedsACall(shops.filter((x) => x.participating || x.accessLost || x.held), now);
  const campaigns = campaignsEnabled() ? await listCampaignsWithEffect(db, tenantId, now) : null;
  const briefs = campaignPostsEnabled() ? await loadBriefs(db, tenantId, now) : null;
  return { generatedAt: now.toISOString(), counts, shops, league, summary, trend, scoreLeague: scoreLeagueTable, reviewRequests: reviewRequestTotals, funnel, needsCall, campaigns, briefs };
}

/** Fields a console response must never contain, checked in tests. */
export const FORBIDDEN_CONSOLE_FIELDS = [
  'contact_email', 'contactEmail', 'email', 'phone', 'phone_number', 'google_refresh_token', 'comment', 'reviewer_name',
  // Customers and anything from review requests: never in the console, for any shop.
  'email_hash', 'first_name', 'firstName', 'customer', 'customers', 'unsubscribe',
  // Google logins.
  'refresh_token', 'access_token', 'google_access_token', 'token_hash',
];

