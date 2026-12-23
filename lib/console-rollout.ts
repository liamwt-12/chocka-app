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

export interface RolloutShop {
  retailerId: string; name: string; town: string | null; rep: string | null;
  /** lib/shop-status.ts */
  statusKey: string; statusNote: { why: string; action: string } | null;
  linkMade: boolean; linkOpened: boolean;
  participating: boolean; scoreAtActivation: number | null;
  firstPostApprovedAt: string | null; postWaiting: boolean;
}
export interface RolloutStep { key: string; label: string; count: number | null; note: string | null }

/** Six counts of shops, each one a step further on. `postsKnown` false: the posts could not be read, which is not the same as none. */
export function rolloutStrip(shops: RolloutShop[], postsKnown = true): RolloutStep[] {
  const n = (test: (s: RolloutShop) => boolean) => shops.filter(test).length;
  const waiting = n((s) => s.participating && s.postWaiting && !s.firstPostApprovedAt);
  return [
    { key: 'list', label: 'On the list', count: shops.length, note: null },
    { key: 'links', label: 'Links made', count: n((s) => s.linkMade), note: null },
    { key: 'opened', label: 'Opened', count: n((s) => s.linkOpened || (s.linkMade && s.participating)), note: null },
    { key: 'connected', label: 'Connected', count: n((s) => s.participating), note: null },
    { key: 'score', label: 'First score', count: n((s) => s.participating && s.scoreAtActivation !== null), note: null },
    { key: 'post', label: 'First post approved', count: postsKnown ? n((s) => s.participating && !!s.firstPostApprovedAt) : null, note: postsKnown && waiting ? `${waiting} waiting for the shop` : null },
  ];
}

// ── Shops to ring that have not joined ───────────────────────────────────────

const TRIED = ['cancelled', 'unticked', 'no_listing', 'wrong_account', 'google_error', 'started', 'no_listing_chosen'];
/** Where the operator's own wording names buttons Tarkett does not have. */
const SAY: Record<string, string> = {
  no_listing_chosen: 'Ask whether they saw their shop in the list. If not, they used the wrong Google account: tell Stellar Local, who can set it up to try again.',
  not_opened: 'Check that it reached the right person.',
  link_expired: 'Ask Stellar Local for a new link.',
};

/** Tried and could not connect, then links nobody has used. A link gets a few days before it is worth a call (lib/shop-status.ts QUIET_DAYS). */
export function notJoinedCalls(shops: Array<RolloutShop & { needsHelp: boolean }>): CallEntry[] {
  const out: CallEntry[] = [];
  for (const s of shops) {
    if (s.participating || !s.needsHelp || !s.statusNote) continue;
    const group = TRIED.includes(s.statusKey) ? 'tried' : ['not_opened', 'link_expired'].includes(s.statusKey) ? 'not_opened' : null;
    if (!group) continue;
    out.push({ retailerId: s.retailerId, name: s.name, town: s.town, rep: s.rep, group, reasons: [s.statusNote.why.replace(/\.$/, '')], say: SAY[s.statusKey] ?? s.statusNote.action });
  }
  return out.sort((a, b) => (a.group === b.group ? a.name.localeCompare(b.name) : a.group === 'tried' ? -1 : 1));
}

// ── What happened this week ──────────────────────────────────────────────────

export type EventKind = 'link_made' | 'opened' | 'tried' | 'connected' | 'first_score' | 'post_approved' | 'listing' | 'post' | 'reply';
export interface RolloutEvent { at: string; kind: EventKind; name: string; detail?: string }
export interface WeekLine { text: string; names: string }
export interface Week {
  days: Array<{ date: string; label: string; lines: WeekLine[] }>;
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
  const details = new Map<string, Set<string>>();
  for (const e of events) { if (!details.has(e.name)) details.set(e.name, new Set()); if (e.detail) details.get(e.name)!.add(e.detail); }
  const names = Array.from(details.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([name, d]) => (d.size ? `${name} (${Array.from(d).join(', ')})` : name));
  const more = names.length - NAMES_SHOWN;
  return { text: WORDS[kind](events.length, details.size), names: names.slice(0, NAMES_SHOWN).join(', ') + (more > 0 ? ` and ${more} more` : '') };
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
  return { days, last, partial };
}

/** One event for each change we made to a listing: which fields, never what they say. */
export function listingEvents(name: string, rows: Array<{ action: string; target: string | null; created_at: string }>): RolloutEvent[] {
  return rows.flatMap((r) => changeWords(r).map((w) => ({ at: r.created_at, kind: 'listing' as const, name, detail: w.toLowerCase() })));
}
