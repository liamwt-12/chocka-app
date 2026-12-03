/**
 * The console's added views, pure: the network score by month (from score_snapshots),
 * the adoption funnel, and who needs a call. Nothing here reads a customer's details,
 * a review-request list or a Google login: none is passed in.
 */

export interface SnapshotPoint { profileId: string; measuredAt: string; total: number }
export interface TrendMonth { month: string; label: string; shops: number; average: number | null }

/** Each month: the latest score of every shop measured by then (carried forward), averaged. */
export function scoreTrend(points: SnapshotPoint[], months: string[]): TrendMonth[] {
  const byShop = new Map<string, SnapshotPoint[]>();
  for (const p of [...points].sort((a, b) => a.measuredAt.localeCompare(b.measuredAt))) byShop.set(p.profileId, [...(byShop.get(p.profileId) || []), p]);
  return months.map((m) => {
    const end = nextMonth(m);
    const latest: number[] = [];
    for (const list of Array.from(byShop.values())) {
      const upTo = list.filter((p) => p.measuredAt < `${end}T00:00:00Z`);
      if (upTo.length) latest.push(upTo[upTo.length - 1].total);
    }
    return { month: m, label: new Date(`${m}T12:00:00Z`).toLocaleString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }), shops: latest.length, average: latest.length ? Math.round((latest.reduce((a, b) => a + b, 0) / latest.length) * 10) / 10 : null };
  });
}

function nextMonth(m: string): string {
  const y = Number(m.slice(0, 4)), mo = Number(m.slice(5, 7));
  return mo === 12 ? `${y + 1}-01-01` : `${y}-${String(mo + 1).padStart(2, '0')}-01`;
}

export function lastMonths(n: number, now: Date = new Date()): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)).toISOString().slice(0, 10));
  return out;
}

export interface FunnelShop { pilotState: string; invited: boolean; opened: boolean; participating: boolean; quiet: boolean }
export interface FunnelStep { key: string; label: string; count: number }

export function adoptionFunnel(shops: FunnelShop[]): FunnelStep[] {
  const live = shops.filter((s) => s.pilotState === 'live');
  return [
    { key: 'network', label: 'Shops in the network', count: shops.length },
    { key: 'invited', label: 'Invited', count: shops.filter((s) => s.invited).length },
    { key: 'opened', label: 'Opened their link', count: shops.filter((s) => s.opened).length },
    { key: 'connected', label: 'Connected to Google', count: shops.filter((s) => s.participating).length },
    { key: 'live', label: 'Live', count: live.length },
    { key: 'active', label: 'Live with posts or replies switched on', count: live.filter((s) => !s.quiet).length },
  ];
}

export interface CallShop { retailerId: string; name: string; town: string | null; rep: string | null; pilotState: string; quiet: boolean; accessLost: boolean; held: string | null; joinedOn: string | null; scoreAtActivation: number | null; latestScore: number | null; unanswered: number | null }
export interface CallEntry { retailerId: string; name: string; town: string | null; rep: string | null; reasons: string[] }

/** Shops worth a call, and why, in plain words. A shop with several reasons is listed once. */
export function whoNeedsACall(shops: CallShop[], now: Date = new Date()): CallEntry[] {
  const out: CallEntry[] = [];
  for (const s of shops) {
    const reasons: string[] = [];
    if (s.accessLost) reasons.push('Google access lost: the shop needs to reconnect');
    if (s.held) reasons.push(`Listing on hold: ${s.held}`);
    if (s.pilotState === 'live' && s.quiet && !s.accessLost) reasons.push('Silent: live, but posts and replies are both off');
    if (s.joinedOn && Date.parse(`${s.joinedOn}T00:00:00Z`) < now.getTime() - 60 * 86_400_000 && s.scoreAtActivation !== null && s.latestScore !== null && s.latestScore <= s.scoreAtActivation) reasons.push('No score movement in over 60 days');
    if ((s.unanswered ?? 0) >= 3) reasons.push(`${s.unanswered} reviews without a reply`);
    if (reasons.length) out.push({ retailerId: s.retailerId, name: s.name, town: s.town, rep: s.rep, reasons });
  }
  return out.sort((a, b) => b.reasons.length - a.reasons.length || a.name.localeCompare(b.name));
}

/** The rep-to-shop CSV: header row with shop_id or shop_name (and town), rep_name, optional rep_email and region. */
export interface RepRow { retailerId: string; repName: string; repEmail: string | null; region: string | null }
export function parseRepCsv(csv: string, shops: Array<{ id: string; name: string; town: string | null }>): { rows: RepRow[]; problems: string[] } {
  const lines = String(csv || '').replace(/\r/g, '').split('\n').filter((l) => l.trim());
  if (!lines.length) return { rows: [], problems: ['The file is empty.'] };
  const cells = (l: string) => l.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
  const head = cells(lines[0]).map((h) => h.toLowerCase().replace(/\s+/g, '_'));
  const col = (n: string) => head.indexOf(n);
  if (col('rep_name') < 0 || (col('shop_id') < 0 && col('shop_name') < 0)) return { rows: [], problems: ['The first row must name the columns: shop_id or shop_name (and town), rep_name, and optionally rep_email and region.'] };
  const rows: RepRow[] = []; const problems: string[] = [];
  lines.slice(1).forEach((l, i) => {
    const c = cells(l); const line = i + 2;
    const id = col('shop_id') >= 0 ? c[col('shop_id')] : '';
    const name = col('shop_name') >= 0 ? c[col('shop_name')] : '';
    const town = col('town') >= 0 ? c[col('town')] : '';
    const match = id ? shops.filter((s) => s.id === id) : shops.filter((s) => s.name.toLowerCase() === name.toLowerCase() && (!town || (s.town || '').toLowerCase() === town.toLowerCase()));
    if (match.length !== 1) { problems.push(`Line ${line}: ${match.length ? 'more than one shop matches' : 'no shop matches'} "${id || name}${town ? `, ${town}` : ''}".`); return; }
    const repName = (c[col('rep_name')] || '').slice(0, 120);
    if (!repName) { problems.push(`Line ${line}: no rep name.`); return; }
    const email = col('rep_email') >= 0 ? (c[col('rep_email')] || '').toLowerCase() : '';
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { problems.push(`Line ${line}: "${email}" is not an email address.`); return; }
    const region = col('region') >= 0 ? (c[col('region')] || '').slice(0, 60) : '';
    rows.push({ retailerId: match[0].id, repName, repEmail: email || null, region: region || null });
  });
  return { rows, problems };
}
