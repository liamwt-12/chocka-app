/**
 * The Tarkett shop list ("the 98"): which shops are on it, and the rules that
 * keep invite links to those shops only.
 *
 * retailers.list_status:
 *   'on'    on Tarkett's list: shown everywhere, can be given a link
 *   'hold'  on the list but not confirmed yet (for example the Irish shops):
 *           shown and counted, never given a link until switched to 'on'
 *   'off'   not on Tarkett's list: kept, untouched, hidden from /admin/pilot
 *           (unless "show hidden") and from the console, never given a link.
 *           Switching it back to 'on' restores it exactly.
 *
 * INVITE_LINKS_OPEN: off unless exactly "on". While off, NO new link is made
 * anywhere (admin page, script). It stays off until A Wood Idea has connected,
 * because a link starts the shop's 30-day clock.
 */

export type ListStatus = 'on' | 'hold' | 'off';
export const LIST_STATUSES: ListStatus[] = ['on', 'hold', 'off'];

/** A stored value read safely: a missing or unknown value means 'on'. (The column itself must exist: apply the migration before deploying.) */
export function listStatusOf(row: { list_status?: unknown } | null | undefined): ListStatus {
  const v = row?.list_status;
  return v === 'hold' || v === 'off' ? v : 'on';
}

export function parseListStatus(v: unknown): ListStatus | null {
  return v === 'on' || v === 'hold' || v === 'off' ? v : null;
}

/** Guard 3: the master switch for making links. */
export function inviteLinksOpen(env: Record<string, string | undefined> = process.env): boolean {
  return (env.INVITE_LINKS_OPEN || '').trim().toLowerCase() === 'on';
}

export const LINKS_CLOSED_MESSAGE = 'New links are switched off (INVITE_LINKS_OPEN). They open only after A Wood Idea has connected.';

/** Guard 1: why this shop may not be given a link, or null if it may. */
export function listRefusal(row: { list_status?: unknown }): string | null {
  const s = listStatusOf(row);
  if (s === 'off') return 'not on the Tarkett list: no link can be made';
  if (s === 'hold') return 'on hold (not confirmed for the Tarkett list yet): no link can be made';
  return null;
}

/** The fields the page and the console need to decide what to show. */
export interface ListedRow { listStatus?: ListStatus; state: string; delisted?: boolean }

/** Guard 2: the shops "Generate links for all without one" counts and acts on: on the list, no live link, not delisted. */
export function linkCandidates<T extends ListedRow>(rows: T[]): T[] {
  return rows.filter((r) => (r.listStatus ?? 'on') === 'on' && (r.state === 'not_invited' || r.state === 'invite_expired') && !r.delisted);
}

/** Shown in the console (and counted in its "of N"): on the list or on hold, and not a test shop. */
export function onConsole(row: { list_status?: unknown; exclude_from_count?: unknown }): boolean {
  return listStatusOf(row) !== 'off' && row.exclude_from_count !== true;
}

/** Shown in /admin/pilot unless "show hidden" is ticked. */
export function onAdminList(row: { listStatus?: ListStatus }, showHidden: boolean): boolean {
  return showHidden || (row.listStatus ?? 'on') !== 'off';
}

// ── The per-rep file, made the moment the links are made ─────────────────────

export interface MintedLink { retailerId: string; ok: boolean; link?: string; expiresAt?: string }
export interface ShopContact { name: string; rep: string | null; contactName: string | null; contactEmail: string | null }

export const NO_REP = 'No rep';

/** One CSV cell. A leading = + - @ is defused so a spreadsheet never runs it as a formula. */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export const REP_CSV_HEADER = 'shop,rep,contact_name,contact_email,link,expires';

/**
 * One CSV per rep: shop, rep, contact name, contact email, link, expiry.
 * Built in the browser from the links just made. It is never sent to the
 * server, never stored and never logged: the links exist nowhere else, so this
 * file cannot be made again later.
 */
export function perRepCsvs(minted: MintedLink[], shops: Map<string, ShopContact>): Array<{ rep: string; count: number; csv: string }> {
  const byRep = new Map<string, string[]>();
  for (const m of minted) {
    if (!m.ok || !m.link) continue;
    const s = shops.get(m.retailerId);
    const rep = s?.rep?.trim() || NO_REP;
    const line = [s?.name ?? m.retailerId, rep, s?.contactName ?? '', s?.contactEmail ?? '', m.link, (m.expiresAt || '').slice(0, 10)].map(csvCell).join(',');
    byRep.set(rep, [...(byRep.get(rep) || []), line]);
  }
  return Array.from(byRep.entries())
    .sort(([a], [b]) => (a === NO_REP ? 1 : b === NO_REP ? -1 : a.localeCompare(b)))
    .map(([rep, lines]) => ({ rep, count: lines.length, csv: [REP_CSV_HEADER, ...lines].join('\n') }));
}

/**
 * Every link made, in ONE file sorted by rep (shops without a rep last), then shop: the same six columns.
 * The main download, for whoever sends all the links. Same rules as perRepCsvs: built in the browser, never stored or logged.
 */
export function allLinksCsv(minted: MintedLink[], shops: Map<string, ShopContact>): string {
  const files = perRepCsvs(minted, shops);
  const body = files.flatMap((f) => f.csv.split('\n').slice(1).sort((a, b) => a.localeCompare(b)));
  return [REP_CSV_HEADER, ...body].join('\n');
}

/** A file name for one rep's links: letters and digits only. */
export function repFileName(rep: string, isoDay: string): string {
  const slug = rep.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'rep';
  return `stellar-links-${slug}-${isoDay}.csv`;
}

// ── Contact details, typed in /admin/pilot ───────────────────────────────────

const EMAIL_RE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[a-z]{2,}$/i;

/** Validate an edited contact. Empty clears a field. Returns the values to store, or an error. */
export function validateContact(input: { contactName?: unknown; contactEmail?: unknown }):
  { ok: true; value: { contact_name?: string | null; contact_email?: string | null } } | { ok: false; error: string } {
  const value: { contact_name?: string | null; contact_email?: string | null } = {};
  if (input.contactName !== undefined) {
    if (input.contactName !== null && typeof input.contactName !== 'string') return { ok: false, error: 'Contact name must be text' };
    const n = (input.contactName || '').replace(/\s+/g, ' ').trim();
    if (n.length > 120) return { ok: false, error: 'Contact name is too long (120 characters at most)' };
    value.contact_name = n || null;
  }
  if (input.contactEmail !== undefined) {
    if (input.contactEmail !== null && typeof input.contactEmail !== 'string') return { ok: false, error: 'Contact email must be text' };
    const e = (input.contactEmail || '').trim().toLowerCase();
    if (e && (e.length > 200 || !EMAIL_RE.test(e))) return { ok: false, error: 'That is not a valid email address' };
    value.contact_email = e || null;
  }
  if (!('contact_name' in value) && !('contact_email' in value)) return { ok: false, error: 'Nothing to change' };
  return { ok: true, value };
}
