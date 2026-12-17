/**
 * Importing Tarkett's shop list (Zurida's spreadsheet) onto our shop records.
 * Pure functions: reading the file, tidying it, matching it, and the plans the
 * script (scripts/import-estate-list.ts) writes. Nothing here touches a
 * database, and nothing here prints a name or an address: problems are
 * reported by file row number only.
 *
 * The file never enters the repo. It is read from wherever it sits locally.
 */
import { inflateRawSync } from 'zlib';
import { createHash } from 'crypto';
import type { ListStatus } from './estate-list';

// ── Reading the file ─────────────────────────────────────────────────────────

/** A table of cells with the spreadsheet's own 1-based row numbers. */
export interface Table { rows: Array<{ rowNumber: number; cells: string[] }> }

/** RFC 4180 CSV: quoted fields may hold commas, quotes ("") and line breaks. Row numbers count records. */
export function parseCsv(text: string): Table {
  const rows: Table['rows'] = [];
  let cell = '', cells: string[] = [], q = false, n = 0;
  const s = text.replace(/^\uFEFF/, '');
  const endRow = () => { cells.push(cell); n++; rows.push({ rowNumber: n, cells }); cells = []; cell = ''; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { cells.push(cell); cell = ''; }
    else if (c === '\r') { /* the \n ends the row */ }
    else if (c === '\n') endRow();
    else cell += c;
  }
  if (q) throw new Error('The CSV has an unclosed quote: the file is damaged or cut short.');
  if (cell !== '' || cells.length) endRow();
  return { rows };
}

function unzip(buf: Buffer): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('This is not an .xlsx file (no zip directory found).');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let k = 0; k < count; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('The .xlsx file is damaged (bad zip directory).');
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + size);
    if (method === 0) out.set(name, Buffer.from(data));
    else if (method === 8) out.set(name, inflateRawSync(data));
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

export function xmlText(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) => {
    const l = e.toLowerCase();
    if (l === 'amp') return '&'; if (l === 'lt') return '<'; if (l === 'gt') return '>'; if (l === 'quot') return '"'; if (l === 'apos') return "'";
    return String.fromCodePoint(l.startsWith('#x') ? parseInt(l.slice(2), 16) : parseInt(l.slice(1), 10));
  });
}
const tTexts = (xml: string) => Array.from(xml.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)).map((m) => xmlText(m[1])).join('');
function colIndex(ref: string): number { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; }

/** The first worksheet of an .xlsx file, read with Node's own unzip: no library, nothing written to disk. */
export function readXlsx(buf: Buffer): Table {
  const files = unzip(buf);
  const shared = files.get('xl/sharedStrings.xml')?.toString('utf8') ?? '';
  const strings = Array.from(shared.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)).map((m) => tTexts(m[1]));
  // The first sheet in the workbook's own order.
  const wb = files.get('xl/workbook.xml')?.toString('utf8') ?? '';
  const rels = files.get('xl/_rels/workbook.xml.rels')?.toString('utf8') ?? '';
  const rid = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(wb)?.[1];
  const target = rid ? new RegExp(`<Relationship\\b[^>]*Id="${rid}"[^>]*Target="([^"]+)"`).exec(rels)?.[1] ?? new RegExp(`<Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="${rid}"`).exec(rels)?.[1] : undefined;
  const path = target ? (target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`) : 'xl/worksheets/sheet1.xml';
  const sheet = files.get(path)?.toString('utf8');
  if (!sheet) throw new Error('The .xlsx file has no readable first sheet.');
  const rows: Table['rows'] = [];
  for (const rm of Array.from(sheet.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g))) {
    const rowNumber = Number(/\br="(\d+)"/.exec(rm[1])?.[1]);
    const cells: string[] = [];
    for (const cm of Array.from(rm[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g))) {
      const attrs = cm[1], inner = cm[2] ?? '';
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
      const type = /\bt="([^"]+)"/.exec(attrs)?.[1];
      const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
      let val = '';
      if (type === 's') val = strings[Number(v)] ?? '';
      else if (type === 'inlineStr') val = tTexts(inner);
      else if (v !== undefined) val = xmlText(v);
      cells[ref ? colIndex(ref) : cells.length] = val;
    }
    rows.push({ rowNumber, cells: Array.from(cells, (c) => c ?? '') });
  }
  return { rows };
}

export function readTable(buf: Buffer, fileName: string): Table {
  if (/\.xlsx$/i.test(fileName)) return readXlsx(buf);
  if (/\.csv$/i.test(fileName)) return parseCsv(buf.toString('utf8'));
  throw new Error('The file must be .xlsx or .csv');
}

// ── The shops in the file ────────────────────────────────────────────────────

export interface FileShop {
  fileRow: number; name: string; rep: string; salutation: string; forename: string; surname: string;
  email: string; address1: string; address2: string; town: string; county: string; postcode: string; website: string;
}

const HEADERS: Array<[keyof Omit<FileShop, 'fileRow'>, RegExp]> = [
  ['name', /^business ?name$|^retailer ?name$/], ['rep', /^sales ?rep$/], ['salutation', /^salutation$/], ['forename', /^fore ?name$|^first ?name$/],
  ['surname', /^surname$|^last ?name$/], ['email', /^e-?mail( address)?$/], ['address1', /^address ?1$/], ['address2', /^address ?2$/],
  ['town', /^town$/], ['county', /^county$/], ['postcode', /^post ?code$/], ['website', /^web ?site$/],
];

/** Find the header row (the one naming BUSINESS NAME and Email), then read every non-empty row under it. */
export function fileShops(table: Table): FileShop[] {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
  const hi = table.rows.findIndex((r) => r.cells.some((c) => /^business ?name$/.test(norm(c))) && r.cells.some((c) => /^e-?mail/.test(norm(c))));
  if (hi < 0) throw new Error('No header row found: the file must have columns BUSINESS NAME, Sales Rep, Forename, Surname, Email Address, Town, Postcode, Website.');
  const head = table.rows[hi].cells.map(norm);
  const col = new Map<string, number>();
  for (const [key, re] of HEADERS) { const i = head.findIndex((h) => re.test(h)); if (i >= 0) col.set(key, i); }
  const missing = ['name', 'rep', 'forename', 'surname', 'email', 'town', 'postcode'].filter((k) => !col.has(k));
  if (missing.length) throw new Error(`The header row is missing: ${missing.join(', ')}.`);
  const out: FileShop[] = [];
  for (const r of table.rows.slice(hi + 1)) {
    if (!r.cells.some((c) => String(c ?? '').trim())) continue;
    const get = (k: string) => { const i = col.get(k); return i === undefined ? '' : String(r.cells[i] ?? '').replace(/\s+/g, ' ').trim(); };
    out.push({ fileRow: r.rowNumber, name: get('name'), rep: get('rep'), salutation: get('salutation'), forename: get('forename'), surname: get('surname'),
      email: get('email'), address1: get('address1'), address2: get('address2'), town: get('town'), county: get('county'), postcode: get('postcode'), website: get('website') });
  }
  return out;
}

// ── Tidying ──────────────────────────────────────────────────────────────────

const SMALL = new Set(['and', 'of', 'the', 'at', 'on', 'in', 'for', 'by']);
function titleCase(s: string): string {
  return s.toLowerCase().split(' ').map((w, i) => (i > 0 && SMALL.has(w) ? w : w.replace(/(^|[-'’(])([a-z])/g, (_, a, b) => a + b.toUpperCase()))).join(' ')
    .replace(/\bLtd\b/gi, 'Ltd').replace(/\bUk\b/g, 'UK').replace(/\bLvt\b/g, 'LVT');
}
const allCaps = (s: string) => /[A-Z]/.test(s) && s === s.toUpperCase() && s.replace(/[^A-Za-z]/g, '').length > 4;
const allLower = (s: string) => /[a-z]/.test(s) && s === s.toLowerCase();

export const LVT_TAG = /\(\s*lvt\s*\)|^\s*lvt\b[\s:\-–]*/gi;

/** A business name as we would store it for a NEW record: no "(LVT)" tag, and shouting or all-lower names put in normal capitals. */
export function cleanBusinessName(raw: string): string {
  let s = raw.replace(LVT_TAG, ' ').replace(/\s+/g, ' ').trim().replace(/^[-–:,]\s*|\s*[-–:,]$/g, '');
  if (allCaps(s) || allLower(s)) s = titleCase(s);
  return s;
}

/** A person's name, capitals fixed only when all upper or all lower ("JOHN o'brien" → "John O'Brien"). */
export function cleanPersonName(raw: string): string {
  const s = raw.replace(/\s+/g, ' ').trim();
  return s && (s === s.toUpperCase() || s === s.toLowerCase()) && /[a-z]/i.test(s) ? titleCase(s).replace(/\bMc([a-z])/g, (_, c) => `Mc${c.toUpperCase()}`) : s;
}

export function contactNameOf(x: Pick<FileShop, 'forename' | 'surname'>): string | null {
  const n = [cleanPersonName(x.forename), cleanPersonName(x.surname)].filter(Boolean).join(' ');
  return n || null;
}

const EMAIL_RE = /^[^\s@,;<>"()]+@[^\s@,;<>"()]+\.[a-z]{2,}$/i;
/** A usable email, or why not. Common slips are repaired (mailto:, <...>, spaces, a trailing dot); anything else is not guessed at. */
export function cleanEmail(raw: string): { email: string | null; problem: 'missing' | 'malformed' | null; repaired: boolean } {
  const original = (raw || '').trim();
  if (!original) return { email: null, problem: 'missing', repaired: false };
  let s = original.toLowerCase().replace(/\s+/g, '').replace(/^mailto:/, '').replace(/[.,;]+$/, '').replace(/^<|>$/g, '').replace(/[.,;]+$/, '');
  if ((s.match(/@/g) || []).length !== 1) return { email: null, problem: 'malformed', repaired: false };
  if (!EMAIL_RE.test(s)) return { email: null, problem: 'malformed', repaired: false };
  return { email: s, problem: null, repaired: s !== original.toLowerCase() };
}

export type Nation = 'Ireland' | 'Northern Ireland' | 'Isle of Man' | 'Scotland' | 'England/Wales' | 'Unknown';
const UK_POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/;
const SCOT = /^(AB|DD|DG|EH|FK|G|HS|IV|KA|KW|KY|ML|PA|PH|TD|ZE)\d/;
const IRISH_COUNTIES = /\b(dublin|cork|galway|kerry|limerick|wexford|wicklow|kildare|meath|ireland|eire|donegal|mayo|sligo|clare|tipperary|waterford|kilkenny|louth|westmeath|offaly|laois|cavan|monaghan|roscommon|leitrim|longford|carlow)\b/;
export function nationOf(x: Pick<FileShop, 'postcode' | 'county' | 'town' | 'address2'>): Nation {
  const p = x.postcode.toUpperCase().replace(/\s+/g, '');
  const place = `${x.county} ${x.town} ${x.address2}`.toLowerCase();
  if (p.startsWith('BT')) return 'Northern Ireland';
  if (p.startsWith('IM')) return 'Isle of Man';
  // An Eircode, or a Dublin postal district (D1 to D24, D6W): no UK postcode area is a bare "D".
  if (/^[ACDEFHKNPRTVWXY]\d{2}[0-9A-Z]{4}$/.test(p) || /^D\d{1,2}W?$/.test(p)) return 'Ireland';
  if (UK_POSTCODE.test(p)) return SCOT.test(p) && !p.startsWith('TD15') && !p.startsWith('TD12') ? 'Scotland' : 'England/Wales';
  // Not a UK postcode or an Eircode ("Dublin 4", "D4", a typo, or nothing): go by the county and town words.
  if (IRISH_COUNTIES.test(`${place} ${x.postcode.toLowerCase()}`)) return 'Ireland';
  return p ? 'Unknown' : 'England/Wales';
}

// ── Matching (the same rules as the 14 Dec matching run) ─────────────────────

/** difflib.SequenceMatcher(None, a, b).ratio(), for strings under 200 characters (no auto-junk). */
export function similarity(a: string, b: string): number {
  if (!a.length && !b.length) return 1;
  const b2j = new Map<string, number[]>();
  for (let j = 0; j < b.length; j++) b2j.set(b[j], [...(b2j.get(b[j]) || []), j]);
  const longest = (alo: number, ahi: number, blo: number, bhi: number): [number, number, number] => {
    let bi = alo, bj = blo, size = 0;
    let j2len = new Map<number, number>();
    for (let i = alo; i < ahi; i++) {
      const next = new Map<number, number>();
      for (const j of b2j.get(a[i]) || []) {
        if (j < blo) continue;
        if (j >= bhi) break;
        const k = (j2len.get(j - 1) || 0) + 1;
        next.set(j, k);
        if (k > size) { bi = i - k + 1; bj = j - k + 1; size = k; }
      }
      j2len = next;
    }
    return [bi, bj, size];
  };
  let matched = 0;
  const queue: Array<[number, number, number, number]> = [[0, a.length, 0, b.length]];
  while (queue.length) {
    const [alo, ahi, blo, bhi] = queue.pop()!;
    const [i, j, k] = longest(alo, ahi, blo, bhi);
    if (k) {
      matched += k;
      if (alo < i && blo < j) queue.push([alo, i, blo, j]);
      if (i + k < ahi && j + k < bhi) queue.push([i + k, ahi, j + k, bhi]);
    }
  }
  return (2 * matched) / (a.length + b.length);
}

export const FREE_MAIL = new Set(['gmail.com', 'hotmail.com', 'hotmail.co.uk', 'yahoo.com', 'yahoo.co.uk', 'btinternet.com', 'outlook.com', 'live.co.uk', 'icloud.com', 'aol.com', 'sky.com', 'talktalk.net', 'btconnect.com', 'googlemail.com', 'live.com', 'me.com', 'virginmedia.com', 'ntlworld.com', 'msn.com', 'mail.com', 'eircom.net', 'tiscali.co.uk']);
const STOP = /\b(ltd|limited|the|and|co|uk|flooring|floors|floor|carpets?|interiors?|centre|center|company|of|services|furnishings|tiles?)\b/g;
export function normName(s: string): string {
  return s.toLowerCase().replace(/\(.*?\)/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).join(' ');
}
const coreName = (s: string) => normName(s).replace(STOP, ' ').split(/\s+/).filter(Boolean).join(' ');
const townNorm = (s: string) => normName(s).replace(/upon/g, 'on');
/** A business domain from an email or a web address; '' for free-mail providers or nothing. */
export function domainOf(u: string): string {
  let s = (u || '').toLowerCase().trim();
  s = s.includes('@') ? s.replace(/^.*@/, '') : s.replace(/^(https?:\/\/)?(www\.)?/, '').split('/')[0];
  return s && !FREE_MAIL.has(s) ? s : '';
}

export interface ShopRecord {
  id: string; name: string; town: string | null; contact_email: string | null; invite_email?: string | null;
  user_id?: string | null; list_status?: string | null; listed_at?: string | null;
}

export type MatchKind = 'confident' | 'uncertain' | 'none';
export interface Match { fileRow: number; kind: MatchKind; recordId: string | null; nameSimilarity: number; townMatch: boolean; domainMatch: boolean }

export function matchShops(shops: FileShop[], records: ShopRecord[]): Match[] {
  const recs = [...records].sort((a, b) => a.id.localeCompare(b.id)).map((r) => {
    const doms = new Set([r.contact_email, r.invite_email].map((e) => (e || '').toLowerCase().split('@')[1] || '').filter((d) => d && !FREE_MAIL.has(d)));
    return { r, doms, core: coreName(r.name), norm: normName(r.name), town: r.town ? townNorm(r.town) : '' };
  });
  const out: Match[] = [];
  for (const x of shops) {
    const xd = new Set([domainOf(x.email), domainOf(x.website)].filter(Boolean));
    const xc = coreName(x.name), xn = normName(x.name), xt = x.town ? townNorm(x.town) : '';
    const scored = recs.map((c) => {
      let nm = xc && c.core ? similarity(xc, c.core) : 0;
      if (xn === c.norm) nm = 1;
      // Whole words only: "Hull" must not match "Solihull".
      const tw = !!xt && !!c.town && (` ${c.town} `.includes(` ${xt} `) || ` ${xt} `.includes(` ${c.town} `));
      const dm = Array.from(xd).some((d) => c.doms.has(d));
      return { sc: nm + (tw ? 0.5 : 0) + (dm ? 0.8 : 0), nm, tw, dm, id: c.r.id };
    }).sort((p, q) => q.sc - p.sc);
    const best = scored[0];
    if (!best) { out.push({ fileRow: x.fileRow, kind: 'none', recordId: null, nameSimilarity: 0, townMatch: false, domainMatch: false }); continue; }
    let kind: MatchKind = (best.dm && (best.nm >= 0.5 || best.tw)) || (best.nm >= 0.85 && best.tw) || (best.nm === 1 && best.tw) ? 'confident'
      : best.sc >= 0.9 || best.dm || best.nm >= 0.7 ? 'uncertain' : 'none';
    const second = scored[1];
    if (kind === 'confident' && second && second.sc >= best.sc - 0.15 && second.sc >= 1.2) kind = 'uncertain';
    out.push({ fileRow: x.fileRow, kind, recordId: best.id, nameSimilarity: best.nm, townMatch: best.tw, domainMatch: best.dm });
  }
  // A record that two rows point at is never matched with confidence.
  const uses = new Map<string, number>();
  for (const m of out) if (m.kind !== 'none' && m.recordId) uses.set(m.recordId, (uses.get(m.recordId) || 0) + 1);
  for (const m of out) if (m.kind === 'confident' && (uses.get(m.recordId!) || 0) > 1) m.kind = 'uncertain';
  return out;
}

// ── The plan ─────────────────────────────────────────────────────────────────

/** Liam's decisions on the uncertain rows, by file row: the record it is, or "new". Kept outside the repo. */
export interface Decisions { same?: Record<string, string>; new?: number[]; irelandStatus?: 'hold' | 'on' }

export interface PlannedUpdate { fileRow: number; recordId: string; how: 'confident' | 'decided'; listStatus: ListStatus; contactName: string | null; contactEmail: string | null; rep: string | null }
export interface PlannedInsert { fileRow: number; name: string; town: string | null; nation: Nation; listStatus: ListStatus; contactName: string | null; contactEmail: string | null; rep: string | null }
export interface ImportPlan {
  errors: string[];
  updates: PlannedUpdate[];
  inserts: PlannedInsert[];
  counts: Record<string, number>;
}

export function buildImportPlan(shops: FileShop[], records: ShopRecord[], decisions: Decisions): ImportPlan {
  const errors: string[] = [];
  const matches = new Map(matchShops(shops, records).map((m) => [m.fileRow, m]));
  const recordIds = new Set(records.map((r) => r.id));
  const fileRows = new Set(shops.map((s) => s.fileRow));
  const decidedSame = new Map(Object.entries(decisions.same || {}).map(([k, v]) => [Number(k), v]));
  const decidedNew = new Set((decisions.new || []).map(Number));
  const irish: ListStatus = decisions.irelandStatus === 'on' ? 'on' : 'hold';

  for (const r of Array.from(decidedSame.keys()).concat(Array.from(decidedNew))) if (!fileRows.has(r)) errors.push(`A decision names file row ${r}, which is not a shop row in this file.`);
  for (const r of Array.from(decidedSame.keys())) if (decidedNew.has(r)) errors.push(`File row ${r} is decided both "same" and "new".`);
  for (const [r, id] of Array.from(decidedSame.entries())) if (!recordIds.has(id)) errors.push(`File row ${r} is decided "same" as record ${id}, which is not a Stellar record.`);

  // The same shop twice in the file.
  const seen = new Map<string, number>();
  for (const s of shops) {
    const key = `${normName(s.name)}|${townNorm(s.town)}|${s.postcode.toUpperCase().replace(/\s+/g, '')}`;
    if (seen.has(key)) errors.push(`File rows ${seen.get(key)} and ${s.fileRow} look like the same shop (same name, town and postcode).`);
    else seen.set(key, s.fileRow);
  }

  const updates: PlannedUpdate[] = [];
  const inserts: PlannedInsert[] = [];
  const counts: Record<string, number> = { rows: shops.length, confident: 0, uncertain: 0, none: 0, decidedSame: 0, decidedNew: 0 };
  for (const s of shops) {
    const m = matches.get(s.fileRow)!;
    counts[m.kind]++;
    const email = cleanEmail(s.email);
    const nation = nationOf(s);
    const base = { listStatus: nation === 'Ireland' ? irish : ('on' as ListStatus), contactName: contactNameOf(s), contactEmail: email.email, rep: s.rep || null };
    if (decidedSame.has(s.fileRow)) { counts.decidedSame++; updates.push({ fileRow: s.fileRow, recordId: decidedSame.get(s.fileRow)!, how: 'decided', ...base }); continue; }
    if (decidedNew.has(s.fileRow)) { counts.decidedNew++; inserts.push({ fileRow: s.fileRow, name: cleanBusinessName(s.name), town: s.town || null, nation, ...base }); continue; }
    if (m.kind === 'uncertain') { errors.push(`File row ${s.fileRow} is an uncertain match and has no decision: decide "same" (with the record id) or "new".`); continue; }
    if (m.kind === 'confident') updates.push({ fileRow: s.fileRow, recordId: m.recordId!, how: 'confident', ...base });
    else inserts.push({ fileRow: s.fileRow, name: cleanBusinessName(s.name), town: s.town || null, nation, ...base });
  }

  // A postcode that is neither a UK postcode nor an Eircode, with nothing Irish beside it: check it by hand.
  for (const s of shops) if (nationOf(s) === 'Unknown') errors.push(`File row ${s.fileRow} has a postcode that is neither a UK postcode nor an Eircode: correct it in the file.`);
  // No record may be matched twice.
  const byRecord = new Map<string, number[]>();
  for (const u of updates) byRecord.set(u.recordId, [...(byRecord.get(u.recordId) || []), u.fileRow]);
  for (const [id, rows] of Array.from(byRecord.entries())) if (rows.length > 1) errors.push(`Record ${id} would be matched by file rows ${rows.join(' and ')}: each record may stand for one shop only.`);
  // A new shop must have a name.
  for (const i of inserts) if (!i.name) errors.push(`File row ${i.fileRow} would be added but has no business name.`);

  counts.update = updates.length; counts.insert = inserts.length;
  counts.on = [...updates, ...inserts].filter((x) => x.listStatus === 'on').length;
  counts.hold = [...updates, ...inserts].filter((x) => x.listStatus === 'hold').length;
  return { errors, updates, inserts, counts };
}

/** Counts of the file's problems. Numbers only: nothing identifying. */
export function fileProblems(shops: FileShop[]): Record<string, number> {
  const emails = shops.map((s) => cleanEmail(s.email));
  const contact = new Map<string, number>();
  for (const s of shops) { const n = contactNameOf(s)?.toLowerCase(); if (n && s.forename && s.surname) contact.set(n, (contact.get(n) || 0) + 1); }
  const emailUse = new Map<string, number>();
  for (const e of emails) if (e.email) emailUse.set(e.email, (emailUse.get(e.email) || 0) + 1);
  const nations = shops.map(nationOf);
  return {
    missingEmail: emails.filter((e) => e.problem === 'missing').length,
    malformedEmail: emails.filter((e) => e.problem === 'malformed').length,
    repairedEmail: emails.filter((e) => e.repaired).length,
    lvtTag: shops.filter((s) => new RegExp(LVT_TAG.source, 'i').test(s.name)).length,
    nameCapitalsFixed: shops.filter((s) => cleanBusinessName(s.name) !== s.name.replace(new RegExp(LVT_TAG.source, 'gi'), ' ').replace(/\s+/g, ' ').trim().replace(/^[-–:,]\s*|\s*[-–:,]$/g, '')).length,
    nameWithComma: shops.filter((s) => s.name.includes(',')).length,
    missingForename: shops.filter((s) => !s.forename).length,
    missingSurname: shops.filter((s) => !s.surname).length,
    noContactName: shops.filter((s) => !contactNameOf(s)).length,
    shopsSharingContactName: Array.from(contact.values()).filter((n) => n > 1).reduce((a, b) => a + b, 0),
    shopsSharingEmail: Array.from(emailUse.values()).filter((n) => n > 1).reduce((a, b) => a + b, 0),
    missingRep: shops.filter((s) => !s.rep).length,
    ireland: nations.filter((n) => n === 'Ireland').length,
    northernIreland: nations.filter((n) => n === 'Northern Ireland').length,
    isleOfMan: nations.filter((n) => n === 'Isle of Man').length,
    scotland: nations.filter((n) => n === 'Scotland').length,
  };
}

/** Hiding everything not on the list. Refuses (errors) rather than hide a shop that is connected or holds a live link. */
export function buildHidePlan(records: Array<ShopRecord & { has_live_link?: boolean }>, expectListed: number): { errors: string[]; hide: string[]; listed: number } {
  const listed = records.filter((r) => r.listed_at);
  const errors: string[] = [];
  if (listed.length !== expectListed) errors.push(`${listed.length} records are marked as on the list, not the ${expectListed} expected. Run the import first, or check the number.`);
  const hide = records.filter((r) => !r.listed_at && r.list_status !== 'off');
  const connected = hide.filter((r) => r.user_id).length;
  const linked = hide.filter((r) => r.has_live_link).length;
  if (connected) errors.push(`${connected} record(s) not on the list are connected to an account. They are not hidden automatically: decide each one by hand.`);
  if (linked) errors.push(`${linked} record(s) not on the list hold a live invite link. Revoke or decide those first.`);
  return { errors, hide: hide.map((r) => r.id), listed: listed.length };
}

/** A short fingerprint of a plan, so --commit writes exactly what the dry run showed. */
export function planFingerprint(plan: unknown): string {
  return createHash('sha256').update(JSON.stringify(plan)).digest('hex').slice(0, 12);
}
