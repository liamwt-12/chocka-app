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
import { scoreTrend, lastMonths, whoNeedsACall, type TrendMonth, type CallEntry } from './console-extra';
import { rolloutStrip, notJoinedCalls, whatHappened, listingEvents, shopLabels, TRIED_WORDS, LOOK_BACK_DAYS, type NotJoinedShop, type RolloutStep, type RolloutEvent, type Week } from './console-rollout';
import { couldReach, type Reach } from './console-reach';
import { fourWeeks, firstRankable, type FourWeeks, type Sums } from './console-figures';
import { daysHeld } from './shop-figures';
import { onConsole } from './estate-list';
import { firstOpenedAt, summariseChanges, shopSplit, CHANGE_SUMMARY_COLUMNS, type ShopSplit } from './estate-console';
import { campaignsEnabled, listCampaignsWithEffect } from './campaign-data';
import { campaignPostsEnabled, loadBriefs, type BriefView } from './campaign-posts';
import { pilotStatus, type PilotInvite, type PilotUser } from './pilot';
import { shopStatus, STATUS_USER_COLUMNS, type StatusInvite } from './shop-status';
import { ADMIN_LABELS, type ConnectionStatus } from './ownership';
import { MANAGER_EMBED } from './managed-access';
import { AWAITING_APPROVAL } from './safe-automation';
import { loadMetricRows, isoDate, totalsFor, previousMonth, lastReportableDate, type MetricRow } from './metrics';
import { sameMonthLastYear, mergeRanges, type DayRange } from './year-on-year';
import { limiter } from './limit';
import { buildNetworkSummary, MIN_SHOPS_FOR_TOTALS, type NetworkSummary, type ShopMonth } from './network-summary';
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
  /** A link has been made for the shop. Never "sent": we do not hold that. */
  linkMade: boolean;
  /** Opened, or got as far as pressing Connect (links from before opening was recorded). */
  linkOpened: boolean;
  /** The shop's place in lib/shop-status.ts, for grouping. */
  statusKey: string;
  /** When the shop first said yes to a post, and whether one is waiting for its answer now. */
  firstPostApprovedAt: string | null;
  postWaiting: boolean;
  /** What we changed in the last 30 days, from the type, field and date of each change only (lib/estate-console.ts). */
  changes: string | null;
  /** Calls, direction requests and website clicks, latest four weeks, with the same weeks last year. */
  split: ShopSplit | null;
  /** The latest four weeks, only when every day is held, with the same weeks last year. `settled`: with us for all of them. */
  weeks: { now: Sums; lastYear: Sums | null; settled: boolean } | null;
  actionsChange: number | null;
  viewsChange: number | null;
  improvement: string | null;
  /** From the checks stored with the latest score (lib/console-reach.ts). Never a forecast. */
  reach: Reach | null;
  /** The day this shop's first four full weeks with us can be shown. */
  weeksReadyOn: string | null;
  adStartDate: string | null;
  adEndDate: string | null;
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
  league: { ranked: LeagueEntry[]; excluded: LeagueExcluded[]; /** While nobody is ranked: the first day anybody could be. Null once that has passed. */ earliest: string | null };
  /** The monthly network summary (lib/network-summary.ts). */
  summary: NetworkSummary;
  /** The network score by month, from score_snapshots (joined shops only). */
  trend: TrendMonth[];
  /** The score league, the whole table (SCORE_LEAGUE=on only), or null. */
  scoreLeague: ScoreLeague | null;
  /** Review requests across the network, finished sends only, from 3 shops up (lib/review-request-credit.ts); null otherwise. */
  reviewRequests: NetworkCredit | null;
  /** How far the shops have got, step by step. */
  rollout: RolloutStep[];
  /** The last seven days: types, dates and shop names only. */
  week: Week;
  /** The latest four weeks of Google's figures across the connected shops, or null when none has all of them. */
  starting: FourWeeks | null;
  needsCall: CallEntry[];
  /** False when the links could not be read: nothing may then be said about who has one, or who has not joined. */
  linksKnown: boolean;
  /** Connected shops whose Google figures could not be read just now. */
  figuresUnread: number;
  /** Campaigns and the figures during them (CAMPAIGNS=on only), or null. */
  campaigns: Awaited<ReturnType<typeof listCampaignsWithEffect>> | null;
  /** Campaign posts sent to shops, and how many accepted, declined or ignored each (CAMPAIGN_POSTS=on only). */
  briefs: BriefView[] | null;
}

interface Db { from(table: string): any }

/** The retailer columns lib/shop-status.ts needs to decide whether a shop is live. */
export const LEAGUE_RETAILER_COLUMNS = 'id, name, town, user_id, connection_status, connection_detail, connection_checked_at, connect_issue, connect_issue_at, invite_bounced_at, listing_confirmed_at';

/** How many database questions the console asks at once. */
export const CONSOLE_READS_AT_ONCE = 50;

/**
 * Every row of one question asked about many shops at once, or null if it could not be read.
 * Asked a hundred shops at a time (the list goes in the address of the request), and a thousand
 * rows at a time (the most the database gives in one answer).
 */
async function readForAll(ids: string[], ask: (some: string[]) => any): Promise<any[] | null> {
  const groups: string[][] = [];
  for (let i = 0; i < ids.length; i += 100) groups.push(ids.slice(i, i + 100));
  try {
    return (await Promise.all(groups.map(async (some) => {
      const out: any[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await ask(some).order('id', { ascending: true }).range(from, from + 999);
        if (error) throw new Error(error.message);
        out.push(...(data || []));
        if (!data || data.length < 1000) return out;
      }
    }))).flat();
  } catch (e: any) { console.error(`[console] a count could not be read: ${String(e?.message).slice(0, 160)}`); return null; }
}

/** Every score, 1,000 at a time (the most the database gives in one answer). All of them or none: a short list would look like missing scores. */
async function readScores(page: (from: number, to: number) => Promise<any>): Promise<{ data: any[] | null; error: any }> {
  const data: any[] = [];
  for (let from = 0; ; from += 1000) {
    const got = await page(from, from + 999);
    if (got.error) return { data: null, error: got.error };
    data.push(...(got.data || []));
    if (!got.data || got.data.length < 1000) return { data, error: null };
  }
}

/** A shop's latest 200 changes, newest first. */
const latest200 = (rows: any[]) => [...rows].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 200);

/** Rows grouped by shop. */
function byProfile(rows: any[], profileOf: (row: any) => string): Map<string, any[]> {
  const out = new Map<string, any[]>();
  for (const row of rows) { const id = profileOf(row); const list = out.get(id); if (list) list.push(row); else out.set(id, [row]); }
  return out;
}

/**
 * HOW IT IS READ. Every question to the database is a trip there and back, and
 * the live server and the database are on different continents, so what makes
 * this page slow is the number of trips taken ONE AFTER ANOTHER, not the size
 * of any of them. So: everything that does not depend on something else is
 * asked at the same time (three rounds: the shops, their accounts, their
 * figures), at most CONSOLE_READS_AT_ONCE together.
 */
export async function loadConsoleData(db: Db, tenantId: string, now: Date = new Date()): Promise<ConsoleData> {
  const limit = limiter(CONSOLE_READS_AT_ONCE);
  const readRanges = async (profileId: string, ranges: DayRange[]): Promise<MetricRow[]> =>
    (await Promise.all(ranges.map((x) => limit(() => loadMetricRows(db, profileId, x.from, x.to))))).flat();

  // Nothing below waits for these until the end. (The empty catch only stops an early failure being reported as unhandled: the await still throws.)
  const months12 = lastMonths(12, now);
  const extras = Promise.all([
    // The network score by month: joined shops' measurements (score_snapshots), the last 12 months.
    readScores((from, to) => limit(() => db.from('score_snapshots').select('profile_id, measured_at, total, checks').eq('tenant_id', tenantId).gte('measured_at', `${months12[0]}T00:00:00Z`)
      .order('measured_at', { ascending: false }).order('id', { ascending: true }).range(from, to)) as Promise<any>),
    (limit(() => db.from('review_request_sends').select('retailer_id').eq('tenant_id', tenantId).gte('sent_at', new Date(now.getTime() - 180 * 86_400_000).toISOString())) as Promise<any>)
      .catch((e: any) => { console.error('[console] review request totals left out:', e?.message || e); return { data: [] }; }),
    campaignsEnabled() ? listCampaignsWithEffect(db, tenantId, now) : null,
    campaignPostsEnabled() ? loadBriefs(db, tenantId, now) : null,
  ]);
  extras.catch(() => {});

  const { data: retailers, error } = await db
    .from('retailers')
    .select(`${LEAGUE_RETAILER_COLUMNS}, region, ad_start_date, ad_end_date, ad_spend_pence, list_status, exclude_from_count`)
    .eq('tenant_id', tenantId)
    .order('name');
  if (error) throw error;
  // Only shops on Tarkett's list (or on hold), and never a test shop (lib/estate-list.ts): the console reads "of 98".
  const rows = (retailers || []).filter(onConsole);
  const ids = rows.map((r: any) => r.id);
  const userIds = rows.map((r: any) => r.user_id).filter(Boolean);

  const [{ data: invites, error: invitesError }, { data: users, error: usersError }, { data: reps }] = await Promise.all([
    ids.length ? db.from('retailer_invites').select('id, retailer_id, status, expires_at, created_at, accepted_at, opened_at').in('retailer_id', ids) : { data: [] },
    // Tokens are read only to decide whether access works. They never leave this function.
    userIds.length
      ? db.from('users')
          .select(`id, google_refresh_token, token_status, token_invalid_at, managed_by_user_id, ${STATUS_USER_COLUMNS}, ${MANAGER_EMBED}, profiles ( id, created_at, audit_score, audit_score_after, google_location_name, review_rating, review_count, reviews_read, reviews_answered, review_snapshot_at )`)
          .in('id', userIds)
      : { data: [], error: null },
    // Which rep looks after which shop (imported by an operator). A missing table means none yet.
    ids.length ? db.from('shop_reps').select('retailer_id, rep_name').in('retailer_id', ids) : { data: [] },
  ]) as any[];
  // A failed read is an error, not "nobody has joined": without the accounts every shop would read as not connected.
  if (usersError) throw new Error(`could not read the accounts: ${usersError.message}`);
  const userById = new Map<string, any>((users || []).map((u: any) => [u.id, u]));
  const repById = new Map<string, string>((reps || []).map((x: any) => [x.retailer_id, x.rep_name]));

  const since30 = new Date(now.getTime() - LOOK_BACK_DAYS * 86_400_000).toISOString();
  const withProfile: Array<{ shop: ConsoleShop; profileId: string; adStart: string | null; spend: number | null }> = [];
  // Each live shop's review totals, for the network rating. Only ever shown added up.
  const reviewTotals: ShopReviews[] = [];
  const joined: Array<{ shop: ConsoleShop; profileId: string; joinedOn: string; joinedAt: string }> = [];
  const shops: ConsoleShop[] = [];
  const leagueShops: LeagueShop[] = [];
  /** For the shops to ring that have not joined: what lib/shop-status.ts and the latest link say. Never sent to the page. */
  const calling = new Map<string, Pick<NotJoinedShop, 'needsHelp' | 'since' | 'connectIssue' | 'linkStage'>>();
  const linksKnown = !invitesError;

  for (const r of rows) {
    const user: PilotUser | null = r.user_id ? userById.get(r.user_id) ?? null : null;
    const shopInvites = (invites || []).filter((i: any) => i.retailer_id === r.id) as PilotInvite[];
    // Without the links, a shop that has not joined could be at any step: "not known", never "not invited".
    const state = linksKnown || r.user_id ? pilotStatus(r, user, shopInvites, now).state : 'unknown';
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
      actionsChange: null, viewsChange: null, improvement: null, adStartDate: participating ? r.ad_start_date ?? null : null, adEndDate: participating ? r.ad_end_date ?? null : null,
      adSpend: participating && r.ad_spend_pence != null ? formatPounds(r.ad_spend_pence) : null, adChange: null,
      linkOpenedAt: firstOpenedAt(shopInvites), linkMade: shopInvites.length > 0, linkOpened: shopInvites.some((i: any) => i.opened_at || i.accepted_at), statusKey: state === 'unknown' ? 'unknown' : full.key, firstPostApprovedAt: null, postWaiting: false, changes: null, split: null, weeks: null, reach: null, weeksReadyOn: null,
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
      joined.push({ shop, profileId: profile.id, joinedOn, joinedAt: new Date(profile.created_at).toISOString() });
      leagueShops.push({ retailerId: r.id, profileId: profile.id, name: r.name, town: r.town, eligible: leagueEligible(full.live, shop.held) });
      withProfile.push({ shop, profileId: profile.id, adStart: r.ad_start_date ?? null, spend: r.ad_spend_pence ?? null });
      reviewTotals.push({ live: full.live, rating: profile.review_rating === null || profile.review_rating === undefined ? null : Number(profile.review_rating), count: profile.review_count, read: profile.reviews_read, answered: profile.reviews_answered, snapshotAt: profile.review_snapshot_at });
    }
    const link: any = shopInvites.filter((i) => i.status === 'pending').sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    calling.set(r.id, { needsHelp: full.needsHelp, since: full.since, connectIssue: r.connect_issue ?? null, linkStage: link?.accepted_at ? 'started' : link?.opened_at ? 'opened' : null });
    shops.push(shop);
  }

  // The last complete month, the same month a year earlier, and the month before, per shop, for the network totals.
  const month = previousMonth(now);
  const before = previousMonth(new Date(`${month.from}T12:00:00Z`));
  const lastYear = sameMonthLastYear(month.from);
  const monthRanges: DayRange[] = [{ from: lastYear.from, to: lastYear.to }, { from: before.from, to: month.to }];

  // The weeks the ad comparison needs: a shop with ads needs its own; a shop with none needs everyone's, to be compared against.
  const adStarts = Array.from(new Set(withProfile.map((x) => x.adStart).filter((x): x is string => !!x)));
  const adRanges = (adStart: string | null): DayRange[] => (adStart ? [adStart] : adStarts).flatMap((start) => { try { return comparisonRanges(start); } catch { return []; } });

  const ids30 = joined.map((x) => x.profileId);
  const [postRows, replyRows, changeRows, approvedRows, waitingRows, figures] = await Promise.all([
    readForAll(ids30, (some) => db.from('scheduled_posts').select('id, profile_id, published_at').in('profile_id', some).eq('status', 'published').gte('published_at', since30)),
    readForAll(ids30, (some) => db.from('review_replies').select('id, published_at, reviews!inner(profile_id)').in('reviews.profile_id', some).eq('status', 'published').gte('published_at', since30)),
    // What we changed: the type, field name and date of each change ONLY. Never the before or after values
    // (review replies and post text sit there). A failed read leaves the summary blank, nothing else.
    readForAll(ids30, (some) => db.from('change_log').select(`profile_id, ${CHANGE_SUMMARY_COLUMNS}`)
      .in('profile_id', some).eq('status', 'applied').neq('source', 'revert').is('reverted_at', null).gte('created_at', since30)),
    // Posts a shop has said yes to, and posts waiting for an answer: which shop and when. Never the words.
    limit(() => readForAll(ids30, (some) => db.from('scheduled_posts').select('id, profile_id, approved_at').in('profile_id', some).not('approved_at', 'is', null))),
    limit(() => readForAll(ids30, (some) => db.from('scheduled_posts').select('id, profile_id').in('profile_id', some).eq('status', AWAITING_APPROVAL))),
    // Each shop's Google figures for every window used below. The windows overlap, so they are merged and read
    // once: no day is read, or counted, twice. One shop's failed read leaves that shop's figures blank
    // instead of taking the page down.
    Promise.all(withProfile.map(async ({ profileId, adStart }, i): Promise<MetricRow[] | null> => {
      try { return await readRanges(profileId, mergeRanges([...leagueRanges(joined[i].joinedOn, now), ...monthRanges, ...adRanges(adStart)])); }
      catch (e) {
        joined[i].shop.improvement = 'Not worked out: the figures could not be read just now';
        console.error(`[console] figures failed for ${joined[i].shop.retailerId}: ${String((e as any)?.message).slice(0, 160)}`);
        return null;
      }
    })),
  ]);

  const postsBy = postRows && byProfile(postRows, (x) => x.profile_id);
  const repliesBy = replyRows && byProfile(replyRows, (x) => (Array.isArray(x.reviews) ? x.reviews[0] : x.reviews)?.profile_id);
  const changesBy = changeRows && byProfile(changeRows, (x) => x.profile_id);
  const approvedBy = approvedRows && byProfile(approvedRows, (x) => x.profile_id);
  const waitingBy = waitingRows && byProfile(waitingRows, (x) => x.profile_id);
  const leagueInputs: Parameters<typeof buildLeague>[0] = [];
  const months: ShopMonth[] = [];
  joined.forEach(({ shop, profileId, joinedOn }, i) => {
    // A count that could not be read is shown as unknown, not as none.
    shop.postsLast30 = postsBy ? postsBy.get(profileId)?.length ?? 0 : null;
    shop.repliesLast30 = repliesBy ? repliesBy.get(profileId)?.length ?? 0 : null;
    shop.firstPostApprovedAt = (approvedBy?.get(profileId) || []).map((x) => String(x.approved_at)).sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null;
    shop.postWaiting = !!waitingBy?.get(profileId)?.length;
    shop.changes = changesBy ? summariseChanges(latest200(changesBy.get(profileId) || []), shop.postsLast30, shop.repliesLast30) : null;
    const rows = figures[i];
    if (!rows) return;
    shop.split = shopSplit(rows, joinedOn, now);
    const own = fourWeeks([{ joinedOn, rows }], now);
    shop.weeks = own && { now: own.total, lastYear: own.compared?.lastYear ?? null, settled: !own.joinedAfter && !own.joinedDuring };
    leagueInputs.push({ retailerId: shop.retailerId, name: shop.name, town: shop.town, activatedOn: joinedOn, rows });
    // Days held in full, not days with anything at all, so a "full month" means the same here as on the Shops tab.
    const whole = (from: string, to: string) => ({ ...totalsFor(rows, from, to), daysWithData: daysHeld(rows, from, to) });
    months.push({ retailerId: shop.retailerId, joinedOn, thisMonth: whole(month.from, month.to), lastMonth: whole(before.from, before.to), sameMonthLastYear: whole(lastYear.from, lastYear.to) });
  });

  // Change alongside the ads (lib/ad-spend.ts): each shop with an ad start
  // date, against the shops with none over the same weeks. If any of those
  // could not be read there is no fair comparison, so none is shown.
  const noAdsRows = withProfile.flatMap((x, i) => (x.adStart ? [] : [figures[i]]));
  withProfile.forEach((x, i) => {
    if (!x.adStart) return;
    try {
      if (!figures[i] || noAdsRows.some((rows) => !rows)) throw new Error('figures missing');
      const v = adVerdict(x.spend, compareAdPeriod(x.adStart, figures[i]!, noAdsRows as MetricRow[][], now));
      x.shop.adChange = { label: v.label, detail: v.detail, flag: v.flag };
    } catch (e) { console.error(`[console] ad comparison failed for ${x.shop.retailerId}: ${String((e as any)?.message).slice(0, 160)}`); }
  });

  const league = buildLeague(leagueInputs, now);
  for (const e of league.ranked) {
    const s = shops.find((x) => x.retailerId === e.retailerId)!;
    s.actionsChange = e.actionsChange; s.viewsChange = e.viewsChange; s.improvement = e.band;
  }
  for (const e of league.excluded) {
    const s = shops.find((x) => x.retailerId === e.retailerId)!;
    s.improvement = `Not ranked: ${e.reason}`;
  }

  const dayOf = (iso: string) => Number(iso.slice(8, 10));
  const monthName = (from: string) => new Date(`${from}T12:00:00Z`).toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const figuresUnread = figures.filter((x) => !x).length;
  const summary = buildNetworkSummary(shops, league, months, {
    label: monthName(month.from), from: month.from, to: month.to,
    days: dayOf(month.to), daysBefore: dayOf(before.to),
    lastYearLabel: monthName(lastYear.from), daysLastYear: lastYear.days,
    // Google's last few days arrive late. Until they are in, last month is understated.
    complete: lastReportableDate(now) >= month.to,
  }, reviewTotals, now, { figures: figuresUnread, links: !linksKnown });

  const counts = shops.reduce((acc: Record<string, number>, s) => { acc[s.pilotState] = (acc[s.pilotState] || 0) + 1; return acc; }, {});

  const [{ data: snaps, error: snapsError }, { data: sends }, campaigns, briefs] = await extras;
  const trend = scoreTrend((snaps || []).map((x: any) => ({ profileId: x.profile_id, measuredAt: x.measured_at, total: x.total })), months12);
  // Review requests, added up: only shops that sent, and only from 3 shops up. Counts only.
  let reviewRequestTotals: NetworkCredit | null = null;
  try {
    const senders: string[] = Array.from(new Set<string>((sends || []).map((x: any) => String(x.retailer_id))));
    if (senders.length >= MIN_SHOPS_FOR_TOTALS) {
      const byRetailer = new Map(joined.map((j) => [j.shop.retailerId, j.profileId]));
      const perShop = await Promise.all(senders.map(async (id) => ({ retailerId: id, credits: await limit(() => loadShopCredit(db, id, byRetailer.get(id) ?? null, now)) })));
      reviewRequestTotals = networkCredit(perShop);
    }
  } catch (e: any) { console.error('[console] review request totals left out:', e?.message || e); }
  const scoreLeagueTable = scoreLeagueEnabled() ? scoreLeague(leagueShops, (snaps || []).map((x: any) => ({ profileId: x.profile_id, measuredAt: x.measured_at, total: x.total })), now) : null;

  // What happened: from the dates we hold. A shop's first score is its first measurement, so one that joined before the year of scores read above is left out.
  const labels = shopLabels(shops);
  const who = (id: string) => ({ shopId: id, name: labels.get(id)! });
  const events: RolloutEvent[] = (invites || []).filter((i: any) => i.created_at && labels.has(i.retailer_id)).map((i: any) => ({ at: i.created_at, kind: 'link_made', ...who(i.retailer_id) }));
  for (const r of rows) {
    const shop = shops.find((x) => x.retailerId === r.id)!;
    if (shop.linkOpenedAt) events.push({ at: shop.linkOpenedAt, kind: 'opened', ...who(r.id) });
    if (!shop.participating && r.connect_issue && r.connect_issue_at) events.push({ at: r.connect_issue_at, kind: 'tried', ...who(r.id), detail: TRIED_WORDS[r.connect_issue] });
  }
  joined.forEach(({ shop, profileId, joinedAt }) => {
    const me = who(shop.retailerId);
    events.push({ at: joinedAt, kind: 'connected', ...me });
    const measured = (snaps || []).filter((x: any) => x.profile_id === profileId).sort((a: any, b: any) => Date.parse(a.measured_at) - Date.parse(b.measured_at)), first = measured[0];
    shop.reach = couldReach(measured[measured.length - 1], shop.latestScore);
    shop.weeksReadyOn = firstRankable(joinedAt.slice(0, 10));
    if (first && joinedAt.slice(0, 10) >= months12[0]) events.push({ at: first.measured_at, kind: 'first_score', ...me, detail: String(first.total) });
    if (shop.firstPostApprovedAt) events.push({ at: shop.firstPostApprovedAt, kind: 'post_approved', ...me });
    events.push(...listingEvents(me, changesBy?.get(profileId) || []));
    for (const x of postsBy?.get(profileId) || []) if (x.published_at) events.push({ at: x.published_at, kind: 'post', ...me });
    for (const x of repliesBy?.get(profileId) || []) if (x.published_at) events.push({ at: x.published_at, kind: 'reply', ...me });
  });
  const week = whatHappened(events, now, !linksKnown || !!snapsError || !postRows || !replyRows || !changeRows || !approvedRows);
  const rollout = rolloutStrip(shops, !!approvedRows && !!waitingRows, linksKnown);
  const starting = fourWeeks(joined.map((x, i) => ({ joinedOn: x.joinedOn, rows: figures[i] })), now);
  const earliest = league.ranked.length ? null : joined.map((x) => firstRankable(x.joinedOn)).filter((d) => d > isoDate(now)).sort()[0] ?? null;

  // Each shop once: one that has not finished joining is in the second list, with what to say.
  const notJoined = notJoinedCalls(shops.map((x) => ({ ...x, ...calling.get(x.retailerId)! })));
  const listed = new Set(notJoined.map((x) => x.retailerId));
  const needsCall = [...whoNeedsACall(shops.filter((x) => !listed.has(x.retailerId) && (x.participating || x.accessLost || x.held)), now), ...notJoined];
  return { generatedAt: now.toISOString(), counts, shops, league: { ...league, earliest }, summary, trend, scoreLeague: scoreLeagueTable, reviewRequests: reviewRequestTotals, rollout, week, starting, needsCall, linksKnown, figuresUnread, campaigns, briefs };
}

/** Fields a console response must never contain, checked in tests. */
export const FORBIDDEN_CONSOLE_FIELDS = [
  'contact_email', 'contactEmail', 'email', 'phone', 'phone_number', 'google_refresh_token', 'comment', 'reviewer_name',
  // Customers and anything from review requests: never in the console, for any shop.
  'email_hash', 'first_name', 'firstName', 'customer', 'customers', 'unsubscribe',
  // Google logins.
  'refresh_token', 'access_token', 'google_access_token', 'token_hash',
];

