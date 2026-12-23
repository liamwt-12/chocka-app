/**
 * The console's roll-out views, pure: how far the shops have got, what happened this
 * week, and the shops to ring that have not joined yet. Built only from dates and
 * types we already hold. Never the words of a post, a review or a reply, and never
 * an email address: none is passed in.
 *
 * "LINKS MADE", NEVER "SENT". We make a link and Tarkett or the rep passes it on. We
 * hold no record of one being sent, so the page must not say that it was.
 */
import { changeWords } from './estate-console';
import type { CallEntry } from './console-extra';
import { issueWhy } from './shop-status';

export interface RolloutShop {
  retailerId: string; name: string; town: string | null; rep: string | null;
  /** lib/shop-status.ts */
  statusKey: string; statusNote: { why: string; action: string } | null;
  linkMade: boolean; linkOpened: boolean;
  participating: boolean; scoreAtActivation: number | null;
  firstPostApprovedAt: string | null; postWaiting: boolean;
}
export interface RolloutStep { key: string; label: string; count: number | null; note: string | null }

/** Six counts of shops, each one a step further on. `postsKnown` or `linksKnown` false: they could not be read, which is not the same as none. */
export function rolloutStrip(shops: RolloutShop[], postsKnown = true, linksKnown = true): RolloutStep[] {
  const n = (test: (s: RolloutShop) => boolean) => shops.filter(test).length;
  const waiting = n((s) => s.participating && s.postWaiting && !s.firstPostApprovedAt);
  return [
    { key: 'list', label: 'On the list', count: shops.length, note: null },
    { key: 'links', label: 'Links made', count: linksKnown ? n((s) => s.linkMade) : null, note: null },
    { key: 'opened', label: 'Opened', count: linksKnown ? n((s) => s.linkOpened || (s.linkMade && s.participating)) : null, note: null },
    { key: 'connected', label: 'Connected', count: n((s) => s.participating), note: null },
    { key: 'score', label: 'First score', count: n((s) => s.participating && s.scoreAtActivation !== null), note: null },
    { key: 'post', label: 'First post approved', count: postsKnown ? n((s) => s.participating && !!s.firstPostApprovedAt) : null, note: postsKnown && waiting ? `${waiting} waiting for the shop` : null },
  ];
}

// ── Shops to ring that have not joined ───────────────────────────────────────

const TRIED = ['cancelled', 'unticked', 'no_listing', 'wrong_account', 'google_error', 'started', 'no_listing_chosen'];
const GROUP_ORDER: Array<CallEntry['group']> = ['tried', 'bounced', 'opened', 'not_opened'];
const NEW_LINK = 'Ask Stellar Local for a new link.';
/** Where the operator's own wording names buttons Tarkett does not have. */
const SAY: Record<string, string> = {
  no_listing_chosen: 'Ask whether they saw their shop in the list. If not, they used the wrong Google account: tell Stellar Local, who can set it up to try again.',
  bounced: 'Find the right contact for the shop, then tell Stellar Local, who can make a new link.',
  not_opened: 'Check that it reached the right person.',
};

export interface NotJoinedShop extends RolloutShop {
  needsHelp: boolean;
  /** When it got into this state: for a link that ran out, the day it did. */
  since: string | null;
  /** Why it could not connect, if it tried (retailers.connect_issue). */
  connectIssue: string | null;
  /** How far the shop got with its latest link. */
  linkStage: 'started' | 'opened' | null;
}

/**
 * What to say once the link has run out, for each reason a shop could not connect. Written out
 * here, not borrowed from lib/connect-help.ts: that says "ring them", which straight after
 * "ask Stellar Local" reads as if it meant us, and "the same link", which no longer works.
 */
const AFTER_RUN_OUT: Record<string, string> = {
  cancelled: 'Then ring the shop. Explain that the permission only covers the shop\'s Google listing and can be removed at any time. Ask the shop to open the new link and press Continue.',
  unticked: 'Then ask the shop to open the new link, and on Google\'s screen tick the box that mentions business listings before pressing Continue.',
  no_listing: 'Then ask the shop who set it up on Google Maps. That person should open the new link and sign in. If nobody has access, the shop needs to claim its listing with Google first.',
  wrong_account: 'Then ask the shop to open the new link and sign in with the Google account that manages this shop.',
  google_error: 'Then ask the shop to open the new link. If several shops have the same problem at once, tell Stellar Local.',
};

const shortDay = (iso: string | null) => (iso ? ` on ${new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'Europe/London' })}` : '');

/**
 * A link that ran out keeps the story of what the shop did with it. Without that,
 * Tarkett passes on a new link and the shop meets the same problem again.
 */
function ranOut(s: NotJoinedShop): Pick<CallEntry, 'group' | 'say'> & { why: string } {
  const ended = `The link then ran out${shortDay(s.since)}`;
  const issue = issueWhy(s.connectIssue);
  if (issue) return { group: 'tried', why: `${issue} ${ended}`, say: `${NEW_LINK} ${AFTER_RUN_OUT[s.connectIssue!]}` };
  if (s.linkStage === 'started') return { group: 'tried', why: `Pressed "Connect" and did not come back from Google. ${ended}`, say: `${NEW_LINK} Then ask the shop where it got stuck: usually it is a forgotten Google password, or not knowing which Google account to use.` };
  if (s.linkStage === 'opened') return { group: 'opened', why: `Opened the link and did not press "Connect". ${ended}`, say: `${NEW_LINK} Then ring the shop: say it takes two minutes and that the shop stays the owner of its listing.` };
  return { group: 'not_opened', why: `The link ran out${shortDay(s.since)} without being used`, say: NEW_LINK };
}

function callFor(s: NotJoinedShop, note: { why: string; action: string }): Pick<CallEntry, 'group' | 'say'> & { why: string } | null {
  const say = SAY[s.statusKey] ?? note.action;
  if (TRIED.includes(s.statusKey)) return { group: 'tried', why: note.why, say };
  if (s.statusKey === 'link_expired') return ranOut(s);
  if (s.statusKey === 'bounced') return { group: 'bounced', why: `The invitation bounced or went to the wrong person. We were told${shortDay(s.since)}`, say };
  if (s.statusKey === 'opened' || s.statusKey === 'not_opened') return { group: s.statusKey, why: note.why, say };
  return null;
}

/**
 * Every shop with a link that has not joined and needs a person, by what went wrong.
 * How long each quiet state is left first is decided in lib/shop-status.ts (QUIET_DAYS).
 */
export function notJoinedCalls(shops: NotJoinedShop[]): CallEntry[] {
  const out: CallEntry[] = [];
  for (const s of shops) {
    if (s.participating || !s.needsHelp || !s.statusNote) continue;
    const c = callFor(s, s.statusNote);
    if (c) out.push({ retailerId: s.retailerId, name: s.name, town: s.town, rep: s.rep, group: c.group, reasons: [c.why.replace(/\.$/, '')], say: c.say });
  }
  return out.sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) || a.name.localeCompare(b.name));
}

// ── What happened this week ──────────────────────────────────────────────────

export type EventKind = 'link_made' | 'opened' | 'tried' | 'connected' | 'first_score' | 'post_approved' | 'listing' | 'post' | 'reply';
/** `shopId` is what is counted; `name` is only what is shown. Two shops can share a name. */
export interface RolloutEvent { at: string; kind: EventKind; shopId: string; name: string; detail?: string }
export interface WeekLine { kind: EventKind; text: string; names: string }
export interface Week {
  days: Array<{ date: string; label: string; lines: WeekLine[] }>;
  /** How many different shops each kind of thing happened to, over the seven days. */
  counts: Partial<Record<EventKind, number>>;
  /** Only when nothing happened: the last thing that did, in the 30 days we look back. */
  last: { label: string; line: WeekLine } | null;
  /** Something could not be read, so the list may be short. */
  partial: boolean;
}

export const WEEK_DAYS = 7;
/** Changes, posts and replies are read for this long, so "the last thing" is never looked for further back than all of them reach. */
export const LOOK_BACK_DAYS = 30;
const DAY = 86_400_000;
const NAMES_SHOWN = 6;

const WORDS: Record<EventKind, (n: number, shops: number) => string> = {
  link_made: (n) => `${n} link${n === 1 ? '' : 's'} made`,
  opened: (_, s) => (s === 1 ? '1 shop opened its link' : `${s} shops opened their links`),
  tried: (_, s) => `${s} shop${s === 1 ? '' : 's'} tried to connect and could not`,
  connected: (_, s) => `${s} shop${s === 1 ? '' : 's'} connected`,
  first_score: (_, s) => `${s} first score${s === 1 ? '' : 's'}`,
  post_approved: (_, s) => (s === 1 ? '1 shop approved its first post' : `${s} shops approved their first posts`),
  listing: (_, s) => `${s} listing${s === 1 ? '' : 's'} updated`,
  post: (n) => `${n} post${n === 1 ? '' : 's'} went up`,
  reply: (n) => `${n} review${n === 1 ? '' : 's'} replied to`,
};
const ORDER = Object.keys(WORDS) as EventKind[];

/** Why a shop could not connect, in a few words. The same reasons the privacy notice describes. */
export const TRIED_WORDS: Record<string, string> = {
  cancelled: 'pressed Cancel at Google', unticked: 'left Google\'s box unticked', no_listing: 'the Google account had no shop listing',
  wrong_account: 'the Google account looks after other listings', google_error: 'Google did not answer',
};

const dayOf = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
const dayLabel = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'Europe/London' });

function lineFor(kind: EventKind, events: RolloutEvent[]): WeekLine {
  const byShop = new Map<string, { name: string; details: Set<string> }>();
  for (const e of events) { if (!byShop.has(e.shopId)) byShop.set(e.shopId, { name: e.name, details: new Set() }); if (e.detail) byShop.get(e.shopId)!.details.add(e.detail); }
  const names = Array.from(byShop.values()).sort((a, b) => a.name.localeCompare(b.name)).map(({ name, details: d }) => (d.size ? `${name} (${Array.from(d).join(', ')})` : name));
  const more = names.length - NAMES_SHOWN;
  return { kind, text: WORDS[kind](events.length, byShop.size), names: names.slice(0, NAMES_SHOWN).join(', ') + (more > 0 ? ` and ${more} more` : '') };
}

const byKind = (events: RolloutEvent[]) => ORDER.flatMap((k) => { const of = events.filter((e) => e.kind === k); return of.length ? [lineFor(k, of)] : []; });

/** The last seven days, newest day first; or, when there is nothing, the last thing that happened. */
export function whatHappened(events: RolloutEvent[], now: Date, partial = false): Week {
  const t = (e: RolloutEvent) => Date.parse(e.at);
  const past = events.filter((e) => t(e) <= now.getTime() && t(e) >= now.getTime() - LOOK_BACK_DAYS * DAY).sort((a, b) => t(b) - t(a));
  const recent = past.filter((e) => t(e) >= now.getTime() - WEEK_DAYS * DAY);
  const days = Array.from(new Set(recent.map((e) => dayOf(e.at)))).map((date) => {
    const of = recent.filter((e) => dayOf(e.at) === date);
    return { date, label: dayLabel(of[0].at), lines: byKind(of) };
  });
  const top = past[0];
  const last = days.length || !top ? null : { label: dayLabel(top.at), line: lineFor(top.kind, past.filter((e) => e.kind === top.kind && dayOf(e.at) === dayOf(top.at))) };
  const counts: Week['counts'] = {};
  for (const kind of ORDER) { const n = new Set(recent.filter((e) => e.kind === kind).map((e) => e.shopId)).size; if (n) counts[kind] = n; }
  return { days, counts, last, partial };
}

/** What to call each shop: its name, with the town when another shop on the list has the same name. */
export function shopLabels(shops: Array<{ retailerId: string; name: string; town: string | null }>): Map<string, string> {
  const key = (name: string) => name.trim().toLowerCase();
  const uses = new Map<string, number>();
  for (const s of shops) uses.set(key(s.name), (uses.get(key(s.name)) || 0) + 1);
  return new Map(shops.map((s) => [s.retailerId, uses.get(key(s.name))! > 1 && s.town ? `${s.name} in ${s.town}` : s.name]));
}

/** One event for each change we made to a listing: which fields, never what they say. */
export function listingEvents(shop: { shopId: string; name: string }, rows: Array<{ action: string; target: string | null; created_at: string }>): RolloutEvent[] {
  return rows.flatMap((r) => changeWords(r).map((w) => ({ at: r.created_at, kind: 'listing' as const, ...shop, detail: w.toLowerCase() })));
}
