'use client';

import StellarAdminSkin from '@/components/stellar/AdminSkin';
import { useState, useMemo, useEffect } from 'react';
import PhotoPanel from '@/components/admin/PhotoPanel';
import ReviewRequestPanel from '@/components/admin/ReviewRequestPanel';
import CampaignPanel from '@/components/admin/CampaignPanel';
import { needsHelpCsv } from '@/lib/needs-help-csv';
import { linkCandidates, onAdminList, perRepCsvs, allLinksCsv, repFileName, NO_REP, type ListStatus } from '@/lib/estate-list';
import VoiceFields, { draftFromVoice, EMPTY_DRAFT, type VoiceDraft } from '@/components/VoiceFields';
import type { FirstScore } from '@/lib/first-score';
import type { ShopView } from '@/lib/shop-view';
import ShopViewPage from '@/components/admin/ShopViewPage';

// Pilot admin: add a retailer, generate invite links (never sends), see who is live.
// Behind ADMIN_PASSWORD, like /admin. Links are shown once: only their hash is stored.

const sans = "'DM Sans',sans-serif";
const mono = "'DM Mono',monospace";
const C = { bg: '#F0EDE8', card: '#FAFAF8', text: '#1A1A1A', mid: '#555', soft: '#999', green: '#2D7A4F', greenL: '#E8F5EE', amber: '#B8860B', amberL: '#FFF8E6', red: '#D93025', redL: '#FDECEA' };
const card: React.CSSProperties = { background: C.card, borderRadius: 14, padding: 16, boxShadow: '0 2px 12px rgba(0,0,0,0.06)', marginBottom: 16 };
const input: React.CSSProperties = { background: C.bg, border: 'none', borderRadius: 8, padding: '9px 12px', fontSize: 14, fontFamily: sans, outline: 'none', boxSizing: 'border-box' };
const EMAIL_SAMPLES: Array<[string, string]> = [['post_waiting', 'Post waiting for approval'], ['post_booked', 'Post booked, sent first'], ['good_review_replied', 'Good review, replied'], ['good_review_not_replied', 'Good review, replies off'], ['low_review_needs_input', 'Low review, needs the shop'], ['low_review_replied', 'Low review, hands-off'], ['connection_lost', 'Connection lost']];
const btn: React.CSSProperties = { background: C.text, color: '#fff', border: 'none', borderRadius: 8, padding: '9px 14px', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: sans };

const STATE_LABEL: Record<string, [string, string, string]> = {
  live: ['Live', C.green, C.greenL],
  connected_not_live: ['Connected, not live', C.amber, C.amberL],
  invited: ['Link issued', C.mid, '#EEE'],
  invite_expired: ['Link expired', C.red, C.redL],
  not_invited: ['Not invited', C.soft, '#F5F3EF'],
};

/** What came of a first score, in words. */
function firstScoreWords(r: FirstScore): string {
  switch (r.status) {
    case 'dry_run': return `Dry run: nothing has been saved. The score would be ${r.score}. If you save it, this is what would be written:`;
    case 'saved': return `Saved: ${r.score}.${r.historySaved ? '' : ' The score history row could not be saved.'}`;
    case 'different': return `Not saved: the score now comes out as ${r.score}. Do the dry run again.`;
    case 'already_scored': return 'This shop already has a score, so nothing was done.';
    case 'failed': return `Not scored, and nothing saved: ${r.why}`;
    default: return 'This shop has no connected Stellar listing to score.';
  }
}

type Help = { key: string; label: string; live: boolean; needsHelp: boolean; severity: number; why: string; action: string; since: string | null; buttons: string[] };
type Change = { id: string; when: string; what: string; before: string; after: string; source: string; status: string; undone: boolean; canUndo: boolean; whyNot: string | null };
type Row = { contactName: string | null; rep: string | null; listStatus: ListStatus; firstOpenedAt: string | null; working: { mode: string; label: string; paused: boolean; permissionOn: string | null; wordingVersion: string | null; postsOn: boolean; repliesOn: boolean } | null; help: Help; note: string | null; adSpendPence: number | null; adEndDate: string | null; firstLiveOn: string | null; excludedFromCount: boolean; id: string; name: string; town: string | null; contactEmail: string | null; source: string; state: string; detail: string; joinedAt: string | null; delisted: boolean; adStartDate: string | null; connection: { status: string; label: string; detail: string | null; checkedAt: string | null; nextStep: string | null } | null; voice: Voice | null; voiceUpdatedAt: string | null; voiceUpdatedBy: string | null; photos: { pending: number; approved: number } | null; inviteScore: InviteScore | null; review: { link: string; cardPath: string; pdfPath: string; source: 'connected' | 'baseline' } | null };
type Voice = { tone: string | null; about: string | null; specialities: string[]; signOff: string | null; wordsToUse: string[]; wordsToAvoid: string[] };
// The June score, for operators only: "62 · June public data", or "No June
// score". Never for the invitation email or the shop. Decided on the server by
// lib/retailer-score.ts (inviteScore); this page only shows it.
type InviteScore = { kind: 'june' | 'none'; score: number | null; text: string };
const inviteScoreOf = (rows: Row[], id: string): InviteScore | null => rows.find((r) => r.id === id)?.inviteScore ?? null;
function InviteScoreNote({ s }: { s: InviteScore | null }) {
  if (!s) return null;
  return <span title="For operators only. Never put it in the invitation email or show it to the shop: the invite page shows plain findings instead. The June score from public Google data, before the shop connected." style={{ color: s.kind === 'june' ? C.text : C.amber, whiteSpace: 'nowrap' }}>{s.text}</span>;
}

type Minted = { retailerId: string; name?: string; ok: boolean; link?: string; expiresAt?: string; error?: string };

export default function PilotAdminPage() {
  const [password, setPassword] = useState('');
  const [authed, setAuthed] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [repFilter, setRepFilter] = useState('');
  // Shops not on Tarkett's list are hidden unless this is ticked. Nothing about them is deleted.
  const [showHidden, setShowHidden] = useState(false);
  const [listCounts, setListCounts] = useState<{ on: number; hold: number; hidden: number }>({ on: 0, hold: 0, hidden: 0 });
  const [linksOpen, setLinksOpen] = useState(false);
  const [minted, setMinted] = useState<Minted[]>([]);
  const [form, setForm] = useState({ name: '', town: '', contactEmail: '' });
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  // Voice editor: which shop is open, and what has been typed so far.
  const [voiceFor, setVoiceFor] = useState<Row | null>(null);
  const [voiceDraft, setVoiceDraft] = useState<VoiceDraft>(EMPTY_DRAFT);
  // Photos: only shown when the server says SHOP_PHOTOS is on.
  const [photosEnabled, setPhotosEnabled] = useState(false);
  const [photosFor, setPhotosFor] = useState<Row | null>(null);
  // Review requests for one shop's customers (components/admin/ReviewRequestPanel.tsx). Dry run only unless REVIEW_REQUESTS=on.
  const [requestsFor, setRequestsFor] = useState<Row | null>(null);

  const call = async (payload: object) => {
    const res = await fetch('/api/admin/pilot', {
      method: 'POST',
      headers: { Authorization: `Bearer ${password}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Failed (${res.status})`);
    return data;
  };

  const load = async () => {
    setBusy(true); setMsg('');
    try {
      const d = await call({ action: 'list' });
      setRows(d.retailers); setCounts(d.counts); setPhotosEnabled(!!d.photosEnabled); setAuthed(true);
      setListCounts(d.listCounts || { on: 0, hold: 0, hidden: 0 }); setLinksOpen(!!d.linksOpen);
    } catch (e: any) { setMsg(e.message === 'Unauthorized' ? 'Wrong password' : e.message); }
    setBusy(false);
  };

  const add = async () => {
    setBusy(true); setMsg('');
    try {
      const d = await call({ action: 'add', ...form });
      setMsg(`Added ${d.added.name}.`); setForm({ name: '', town: '', contactEmail: '' });
      await load();
    } catch (e: any) { setMsg(e.message); }
    setBusy(false);
  };

  // Links for any number of shops in one go. The server makes at most 25 per
  // request (so no request runs long); this sends as many requests as it takes
  // and gathers the results into one list and one download. If a request fails
  // partway, the links already made are still shown, and pressing again only
  // makes the ones still missing: a shop with a valid link is never given a second.
  const CHUNK = 25;
  const inviteIds = async (ids: string[]) => {
    if (!ids.length) return;
    setBusy(true); setMsg('');
    // Added to the links already on screen, never replacing them: links are shown once.
    const all: Minted[] = minted.slice();
    try {
      for (let i = 0; i < ids.length; i += CHUNK) {
        setMsg(`Making links: ${Math.min(i + CHUNK, ids.length)} of ${ids.length}…`);
        const d = await call({ action: 'invite', retailerIds: ids.slice(i, i + CHUNK) });
        all.push(...d.results);
        setMinted([...all]);
      }
      const made = all.filter((m) => m.ok).length;
      setMsg(`${made} link${made === 1 ? '' : 's'} made. Nothing has been sent: download the list and pass it to Tarkett.`);
    } catch (e: any) { setMsg(`${e.message}. ${all.filter((m) => m.ok).length} link(s) were made before that and are listed below; press again to make the rest.`); }
    setSelected(new Set());
    await load().catch(() => {});
    setBusy(false);
  };
  const invite = () => inviteIds(Array.from(selected));
  // Only shops ON Tarkett's list (not on hold, not hidden), with no live link (lib/estate-list.ts). The server checks again.
  const withoutLink = useMemo(() => linkCandidates(rows), [rows]);

  const revoke = async (id: string) => {
    setBusy(true); setMsg('');
    try { const d = await call({ action: 'revoke', retailerId: id }); setMsg(`Revoked ${d.revoked} link(s).`); await load(); }
    catch (e: any) { setMsg(e.message); }
    setBusy(false);
  };

  const setAdStart = async (id: string, date: string) => {
    setBusy(true); setMsg('');
    try { await call({ action: 'set_ad_start', retailerId: id, date: date || null }); setMsg(date ? `Ad start date set to ${date}.` : 'Ad start date cleared.'); await load(); }
    catch (e: any) { setMsg(e.message); }
    setBusy(false);
  };

  // Needs-help actions. Each asks first where it removes or changes something.
  const act = async (payload: object, done: string) => {
    setBusy(true); setMsg('');
    try { const d = await call(payload); setMsg(done); if ((d as any).results) setMinted([...minted, ...(d as any).results]); await load(); }
    catch (e: any) { setMsg(e.message); }
    setBusy(false);
  };
  const resetShop = (r: Row) => {
    if (!window.confirm(`Reset the connection for ${r.name}?\n\nThis removes the account that connected, hands the Google permission back, and lets the shop use its link again. Its posts and review history with us are removed with the account. The shop's Google listing is not touched.`)) return;
    act({ action: 'reset_connection', retailerId: r.id }, `Connection reset for ${r.name}. Its link works again, unless it says "Not invited" below: then make a new one.`);
  };
  const newLink = async (r: Row) => {
    setBusy(true); setMsg('');
    try {
      // The server withdraws a live link only after the guards pass, so a refusal never leaves the shop without one.
      const d = await call({ action: 'invite', retailerIds: [r.id], replace: true });
      setMinted([...minted, ...d.results]); await load();
    } catch (e: any) { setMsg(e.message); }
    setBusy(false);
  };
  const editNote = (r: Row) => {
    const note = window.prompt(`Note for ${r.name} (who you spoke to, what was agreed). Leave empty to clear.`, r.note || '');
    if (note === null) return;
    act({ action: 'set_note', retailerId: r.id, note }, 'Note saved.');
  };
  const SEV: Record<number, [string, string]> = { 1: [C.red, C.redL], 2: [C.amber, C.amberL], 3: [C.mid, '#EEE'] };
  const waiting = (since: string | null) => { if (!since) return ''; const n = Math.floor((Date.now() - Date.parse(since)) / 86_400_000); return n <= 0 ? 'today' : n === 1 ? '1 day' : `${n} days`; };
  const helpRows = useMemo(() => rows.filter((r) => r.help?.needsHelp && r.listStatus !== 'off').sort((a, b) => a.help.severity - b.help.severity || (a.help.since || '9').localeCompare(b.help.since || '9')), [rows]);
  const [helpFilter, setHelpFilter] = useState('');
  const helpKinds = useMemo(() => { const m = new Map<string, number>(); for (const r of helpRows) m.set(r.help.label, (m.get(r.help.label) || 0) + 1); return Array.from(m.entries()); }, [helpRows]);

  // Ad spend, beside the ad start date. Admin and Tarkett only: never shown to the shop.
  const setAdSpend = (r: Row, spend: string) => act({ action: 'set_ad_spend', retailerId: r.id, spend }, spend ? `Ad spend for ${r.name} saved.` : `Ad spend for ${r.name} cleared.`);
  const setAdEnd = (r: Row, endDate: string) => act({ action: 'set_ad_spend', retailerId: r.id, spend: r.adSpendPence === null ? '' : String(r.adSpendPence / 100), endDate: endDate || null }, endDate ? `Ad end date for ${r.name} set to ${endDate}.` : `Ad end date for ${r.name} cleared.`);

  // Monthly statement: live shops by name, with the cap and credit worked out.
  const [stMonth, setStMonth] = useState(() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7); });
  const [statement, setStatement] = useState<any>(null);
  const [stCsv, setStCsv] = useState('');
  const loadStatement = async () => {
    setBusy(true); setMsg('');
    try { const d = await call({ action: 'statement', month: stMonth }); setStatement(d.statement); setStCsv(d.csv); }
    catch (e: any) { setMsg(e.message); }
    setBusy(false);
  };
  const downloadStatement = () => {
    const url = URL.createObjectURL(new Blob([stCsv], { type: 'text/csv' }));
    const a = document.createElement('a'); a.href = url; a.download = `stellar-live-shops-${statement.month}.csv`; a.click();
    URL.revokeObjectURL(url);
  };
  const money = (pence: number) => `£${(pence / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  // What we have changed on one shop's listing, with an Undo for each.
  const [changesFor, setChangesFor] = useState<Row | null>(null);
  const [changes, setChanges] = useState<Change[]>([]);
  const [changesNote, setChangesNote] = useState('');
  // A read-only look at a connected shop's dashboard. The server records each opening.
  const [shopView, setShopView] = useState<ShopView | null>(null);
  const openShopView = async (r: Row) => {
    setBusy(true); setMsg('');
    try {
      const res = await fetch('/api/admin/shop-view', { method: 'POST', headers: { Authorization: `Bearer ${password}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ retailerId: r.id }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || `Failed (${res.status})`);
      setShopView(d.view); window.scrollTo(0, 0);
    } catch (e: any) { setMsg(e.message); window.scrollTo(0, 0); }
    setBusy(false);
  };
  // A connected shop's first score: always a dry run first, then written only if the person says so.
  const [scoreFor, setScoreFor] = useState<{ row: Row; result: FirstScore } | null>(null);
  const askFirstScore = async (r: Row, expected?: number) => {
    if (expected !== undefined && !window.confirm(`Save ${expected} as the first score for ${r.name}?\n\nThis writes to our records only. Nothing on Google is changed.`)) return;
    setBusy(true); setMsg('');
    try { setScoreFor({ row: r, result: (await call({ action: 'first_score', retailerId: r.id, ...(expected === undefined ? {} : { write: true, expected }) })).firstScore }); }
    catch (e: any) { setScoreFor(null); setMsg(e.message); }
    setBusy(false);
  };
  const openChanges = async (r: Row) => {
    setBusy(true); setMsg(''); setChangesNote('');
    try { const d = await call({ action: 'changes', retailerId: r.id }); setChanges(d.changes); setChangesNote(d.note || ''); setChangesFor(r); }
    catch (e: any) { setMsg(e.message); }
    setBusy(false);
  };
  const undo = async (c: Change, evenIfChangedSince = false) => {
    if (!changesFor) return;
    if (!evenIfChangedSince && !window.confirm(`Undo this change for ${changesFor.name}?\n\n${c.what}\nNow: ${c.after}\nWill go back to: ${c.before}\n\nThis writes to the shop's live Google listing.`)) return;
    setBusy(true); setChangesNote('');
    try {
      const d = await call({ action: 'undo_change', retailerId: changesFor.id, changeId: c.id, evenIfChangedSince });
      setChangesNote(d.undo.message);
      if (!d.undo.ok && /changed again since/.test(d.undo.message) && window.confirm(`${d.undo.message}\n\nUndo it anyway? The later change will be lost.`)) { setBusy(false); return undo(c, true); }
      const again = await call({ action: 'changes', retailerId: changesFor.id }); setChanges(again.changes);
    } catch (e: any) { setChangesNote(e.message); }
    setBusy(false);
  };

  // Is everything in place to invite shops?
  const [ready, setReady] = useState<any>(null);
  const [cardsNote, setCardsNote] = useState('');
  const downloadCards = async (includeUnchecked: boolean) => {
    setBusy(true); setMsg(''); setCardsNote('');
    try {
      const r = await call({ action: 'review_cards', includeUnchecked });
      const left = [r.leftOut.notConnected.length && `${r.leftOut.notConnected.length} not connected yet`, r.leftOut.unconfirmed?.length && `${r.leftOut.unconfirmed.length} on a listing nobody has confirmed`, r.leftOut.noListing.length && `${r.leftOut.noListing.length} with no listing on record`].filter(Boolean).join(', ');
      if (!r.pdfBase64) { setCardsNote(`No cards to print yet${left ? ` (left out: ${left})` : ''}.`); }
      else {
        const bytes = Uint8Array.from(atob(r.pdfBase64), (c) => c.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
        const a = document.createElement('a'); a.href = url; a.download = r.fileName; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60_000);
        setCardsNote(`${r.cards} card${r.cards === 1 ? '' : 's'} in the file${r.unchecked ? `, ${r.unchecked} of them for shops not yet connected or on an unconfirmed listing: scan those before printing` : ''}.${left ? ` Left out: ${left}.` : ''}`);
      }
    } catch (e: any) { setMsg(e.message); }
    setBusy(false);
  };
  const [emailSample, setEmailSample] = useState<{ subject: string; text: string } | null>(null);
  const showEmail = async (key: string) => { setBusy(true); setMsg(''); try { setEmailSample(await call({ action: 'preview_email', key })); } catch (e: any) { setMsg(e.message); } setBusy(false); };
  const [retention, setRetention] = useState<any>(null);
  const loadRetention = async () => { setBusy(true); setMsg(''); try { setRetention(await call({ action: 'retention' })); } catch (e: any) { setMsg(e.message); } setBusy(false); };
  const downloadRetention = () => {
    const url = URL.createObjectURL(new Blob([retention.csv], { type: 'text/csv' }));
    const a = document.createElement('a'); a.href = url; a.download = `stellar-shops-at-risk-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    URL.revokeObjectURL(url);
  };
  const checkReady = async () => { setBusy(true); setMsg(''); try { setReady(await call({ action: 'readiness' })); } catch (e: any) { setMsg(e.message); } setBusy(false); };

  // The needs-help list as a file, to hand to whoever is ringing round. No contact details in it (lib/needs-help-csv.ts):
  // only the fields it needs are passed, never the row with its contact address.
  const downloadHelp = () => {
    const file = needsHelpCsv(helpRows.map((r) => ({ name: r.name, town: r.town, help: r.help, note: r.note })));
    const url = URL.createObjectURL(new Blob([file], { type: 'text/csv' }));
    const a = document.createElement('a'); a.href = url; a.download = `stellar-needs-help-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const openVoice = (r: Row) => { setVoiceFor(r); setVoiceDraft(draftFromVoice(r.voice)); setMsg(''); };

  const saveVoice = async () => {
    if (!voiceFor) return;
    setBusy(true); setMsg('');
    try {
      await call({ action: 'set_voice', retailerId: voiceFor.id, voice: voiceDraft });
      setMsg(`Voice saved for ${voiceFor.name}. It applies from the next post or reply that is written.`);
      setVoiceFor(null);
      await load();
    } catch (e: any) { setMsg(e.message); }
    setBusy(false);
  };

  const copyReviewLink = async (r: Row) => {
    if (!r.review) return;
    try { await navigator.clipboard.writeText(r.review.link); setMsg(`Review link for ${r.name} copied: ${r.review.link}`); }
    catch { setMsg(`Review link for ${r.name}: ${r.review.link}`); }
  };

  // One file per rep, made here in the browser from the links just made (lib/estate-list.ts). The links exist
  // nowhere else: only a scrambled copy is kept, so these files cannot be made again later. Never sent or stored.
  const repFiles = useMemo(() => perRepCsvs(minted, new Map(rows.map((r) => [r.id, { name: r.name, rep: r.rep, contactName: r.contactName, contactEmail: r.contactEmail }]))), [minted, rows]);
  const saveFile = (csv: string, name: string) => {
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a'); a.href = url; a.download = name; a.click();
    URL.revokeObjectURL(url);
  };
  const downloadRep = (f: { rep: string; csv: string }) => saveFile(f.csv, repFileName(f.rep, new Date().toISOString().slice(0, 10)));
  // The main download: every link made, in one file sorted by rep, the same six columns (lib/estate-list.ts).
  const downloadAllLinks = () => saveFile(allLinksCsv(minted, new Map(rows.map((r) => [r.id, { name: r.name, rep: r.rep, contactName: r.contactName, contactEmail: r.contactEmail }]))), `stellar-links-all-${new Date().toISOString().slice(0, 10)}.csv`);
  // Links on screen and not yet dismissed: leaving the page would lose them for good.
  useEffect(() => {
    if (!minted.some((m) => m.ok)) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [minted]);
  const closeMinted = () => {
    if (minted.some((m) => m.ok) && !window.confirm('Have you downloaded every rep\'s file?\n\nThese links cannot be shown again: only a scrambled copy is kept. If you close this without saving them, the shops will need new links.')) return;
    setMinted([]);
  };
  const reps = useMemo(() => Array.from(new Set(rows.filter((r) => onAdminList(r, showHidden)).map((r) => r.rep || NO_REP))).sort((a, b) => (a === NO_REP ? 1 : b === NO_REP ? -1 : a.localeCompare(b))), [rows, showHidden]);
  const editContact = (r: Row) => {
    const name = window.prompt(`Contact name for ${r.name} (leave empty to clear):`, r.contactName || '');
    if (name === null) return;
    const email = window.prompt(`Contact email for ${r.name} (leave empty to clear). A link already made is not changed by this.`, r.contactEmail || '');
    if (email === null) return;
    act({ action: 'set_contact', retailerId: r.id, contactName: name, contactEmail: email }, `Contact saved for ${r.name}.`);
  };
  const editRep = (r: Row) => {
    const rep = window.prompt(`Tarkett rep for ${r.name} (leave empty to clear):`, r.rep || '');
    if (rep === null) return;
    act({ action: 'set_rep', retailerId: r.id, rep }, `Rep saved for ${r.name}.`);
  };
  const setListStatus = (r: Row, status: string) => {
    if (status === 'off' && !window.confirm(`Take ${r.name} off the Tarkett list?\n\nIt is hidden here and in the console, and can never be given a link while off. Nothing is deleted: switch it back on at any time (tick "Show hidden").`)) return;
    act({ action: 'set_list_status', retailerId: r.id, status }, `${r.name}: ${status === 'on' ? 'on the list' : status === 'hold' ? 'on hold' : 'taken off the list'}.`);
  };

  const visible = useMemo(() => rows.filter((r) =>
    onAdminList(r, showHidden) &&
    (!repFilter || (r.rep || NO_REP) === repFilter) &&
    (!stateFilter || r.state === stateFilter) &&
    (!filter || `${r.name} ${r.town ?? ''}`.toLowerCase().includes(filter.toLowerCase()))), [rows, filter, stateFilter, repFilter, showHidden]);
  // "Select all shown": every shown shop that can be given a link (on the list, no live link).
  const selectAllShown = () => setSelected(new Set(linkCandidates(visible).map((r) => r.id)));

  if (!authed) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: C.bg, padding: 16 }}>
        <StellarAdminSkin />
        <div style={{ width: '100%', maxWidth: 340, ...card }}>
          <div style={{ fontFamily: mono, fontSize: 13, letterSpacing: '0.1em', marginBottom: 14 }}>PILOT ADMIN</div>
          <input type="password" placeholder="Admin password" value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && load()} style={{ ...input, width: '100%', marginBottom: 10 }} />
          {msg && <div style={{ color: C.red, fontSize: 12, marginBottom: 8, fontFamily: sans }}>{msg}</div>}
          <button onClick={load} disabled={busy} style={{ ...btn, width: '100%' }}>{busy ? 'Loading…' : 'Enter'}</button>
        </div>
      </div>
    );
  }

  if (shopView) return <><StellarAdminSkin /><ShopViewPage view={shopView} onBack={() => setShopView(null)} /></>;

  return (
    <div style={{ background: C.bg, minHeight: '100vh', padding: '24px 16px', fontFamily: sans, color: C.text }}>
      <StellarAdminSkin />
      <div style={{ maxWidth: 980, margin: '0 auto' }}>
        <h1 style={{ fontSize: 22, margin: '0 0 4px' }}>Stellar pilot</h1>
        <p style={{ color: C.mid, fontSize: 13, margin: '0 0 16px' }}>
          Links are generated here and never sent. Tarkett or the rep passes each one to the shop. See docs/rep-guide.md.
        </p>
        <p style={{ color: C.mid, fontSize: 13, margin: '0 0 12px' }}>
          Tarkett&rsquo;s list: <strong>{listCounts.on + listCounts.hold}</strong> shops ({listCounts.on} on, {listCounts.hold} on hold, never given a link). {listCounts.hidden} other record{listCounts.hidden === 1 ? '' : 's'} hidden, not deleted.
        </p>
        {!linksOpen && <div style={{ ...card, padding: 12, fontSize: 13, background: C.amberL, color: C.text }}><strong>New links are switched off</strong> (INVITE_LINKS_OPEN). Nothing can be made until it is switched on. A link starts the shop&rsquo;s 30-day clock.</div>}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
          {Object.entries(STATE_LABEL).map(([k, [label, fg, bg]]) => (
            <button key={k} onClick={() => setStateFilter(stateFilter === k ? '' : k)} style={{ background: bg, color: fg, border: stateFilter === k ? `2px solid ${fg}` : '2px solid transparent', borderRadius: 999, padding: '6px 12px', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: sans }}>
              {label}: {counts[k] || 0}
            </button>
          ))}
        </div>

        {msg && <div style={{ ...card, padding: 12, fontSize: 13 }}>{msg}</div>}

        {minted.length > 0 && (
          <div style={{ ...card, border: `2px solid ${C.green}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 14 }}>New links: download every rep&rsquo;s file now. They are shown once and cannot be made again.</strong>
              <button onClick={closeMinted} style={{ ...btn, background: '#888' }}>Done</button>
            </div>
            <div style={{ fontSize: 13, background: C.amberL, borderRadius: 8, padding: 10, marginBottom: 8 }}>
              Only a scrambled copy of each link is kept, so nobody (us included) can produce these links or these files again. Each file has the shop, rep, contact name, contact email, link and expiry. Nothing has been sent, and the files are not stored anywhere: keep them safe, they hold contact details.
            </div>
            {repFiles.length > 0 && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
              <button onClick={downloadAllLinks} style={{ ...btn, background: C.green }}>Download all {repFiles.reduce((a, f) => a + f.count, 0)} links (one file, sorted by rep)</button>
              <span style={{ fontSize: 12, color: C.mid }}>or one file per rep:</span>
              {repFiles.map((f) => <button key={f.rep} onClick={() => downloadRep(f)} style={{ ...btn, background: '#555' }}>{f.rep}: {f.count}</button>)}
            </div>}
            {minted.map((m) => (
              <div key={m.retailerId} style={{ fontSize: 13, padding: '6px 0', borderTop: '1px solid #eee', wordBreak: 'break-all' }}>
                <strong>{m.name || m.retailerId}</strong>{' '}
                {m.ok
                  ? <><span style={{ fontFamily: mono }}>{m.link}</span> <span style={{ color: C.soft }}>(until {m.expiresAt?.slice(0, 10)})</span> <InviteScoreNote s={inviteScoreOf(rows, m.retailerId)} /></>
                  : <span style={{ color: C.red }}>{m.error}</span>}
              </div>
            ))}
          </div>
        )}

        {scoreFor && (
          <div style={card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <strong style={{ fontSize: 15 }}>First score for {scoreFor.row.name}</strong>
              <button onClick={() => setScoreFor(null)} style={{ ...btn, background: '#888' }}>Close</button>
            </div>
            <p style={{ fontSize: 14 }}>{firstScoreWords(scoreFor.result)}</p>
            {scoreFor.result.status === 'dry_run' && (
              <>
                <ul style={{ fontSize: 13, color: C.mid }}>{scoreFor.result.audit.items.map((i) => <li key={i.key}>{i.label}: {i.score} of {i.maxScore} ({i.detail})</li>)}</ul>
                <pre style={{ fontSize: 12, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{`profiles: ${JSON.stringify(scoreFor.result.wouldWrite.profile)}\nscore_snapshots, one new row: ${JSON.stringify(scoreFor.result.wouldWrite.history, null, 1)}`}</pre>
                <button disabled={busy} onClick={() => { if (scoreFor.result.status === 'dry_run') askFirstScore(scoreFor.row, scoreFor.result.score); }} style={btn}>Save this score</button>
              </>
            )}
          </div>
        )}

        {changesFor && (
          <div style={{ ...card, border: `2px solid ${C.text}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
              <strong style={{ fontSize: 15 }}>What we have changed for {changesFor.name}</strong>
              <button onClick={() => setChangesFor(null)} style={{ ...btn, background: '#888' }}>Close</button>
            </div>
            <p style={{ color: C.mid, fontSize: 13, margin: '0 0 8px' }}>Newest first. Undo writes the earlier value back to the shop&apos;s live Google listing, checks Google has it, and is itself recorded. A customer&apos;s review can never be removed.</p>
            {changesNote && <div role="status" style={{ background: C.amberL, borderRadius: 8, padding: 10, fontSize: 13, marginBottom: 8 }}>{changesNote}</div>}
            {changes.length === 0 && !changesNote && <div style={{ color: C.mid, fontSize: 13 }}>Nothing has been changed on this listing.</div>}
            {changes.map((c) => (
              <div key={c.id} style={{ borderTop: '1px solid #e5e5e5', padding: '10px 0', fontSize: 13, display: 'grid', gap: 3 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: 14 }}>{c.what}</strong>
                  <span style={{ color: C.soft }}>{new Date(c.when).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                  <span style={{ color: C.soft }}>{c.source === 'revert' ? 'an undo' : c.source === 'onboarding' ? 'the shop chose this' : c.source}</span>
                  {c.undone && <span style={{ background: '#EEE', borderRadius: 6, padding: '1px 7px', fontWeight: 700 }}>Undone</span>}
                  {c.status === 'failed' && <span style={{ background: C.redL, color: C.red, borderRadius: 6, padding: '1px 7px', fontWeight: 700 }}>Did not go through</span>}
                </div>
                <div><span style={{ color: C.soft }}>Was:</span> {c.before}</div>
                <div><span style={{ color: C.soft }}>Became:</span> {c.after}</div>
                <div>{c.canUndo ? <button disabled={busy} onClick={() => undo(c)} style={{ ...btn, background: C.red, padding: '6px 12px' }}>Undo this</button> : <span style={{ color: C.mid }}>{c.whyNot}</span>}</div>
              </div>
            ))}
          </div>
        )}

        {photosFor && photosEnabled && (
          <div style={{ ...card, border: `2px solid ${C.text}` }}>
            <PhotoPanel shop={{ id: photosFor.id, name: photosFor.name }} password={password} onClose={() => setPhotosFor(null)} onChanged={load} />
          </div>
        )}

        {requestsFor && (
          <div style={{ ...card, border: `2px solid ${C.text}` }}>
            <ReviewRequestPanel shop={{ id: requestsFor.id, name: requestsFor.name }} password={password} onClose={() => setRequestsFor(null)} />
          </div>
        )}
          <CampaignPanel password={password} />

        {voiceFor && (
          <div style={{ ...card, border: `2px solid ${C.text}` }}>
            <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 2 }}>How {voiceFor.name} sounds</div>
            <p style={{ color: C.mid, fontSize: 12, margin: '0 0 12px' }}>
              Used when posts and 4 to 5 star review replies are written. All optional; leave everything empty to go back to the standard wording.
              It never changes the safety rules, and 1 to 3 star reviews always get the fixed holding reply.
              {voiceFor.voiceUpdatedAt ? ` Last changed ${voiceFor.voiceUpdatedAt.slice(0, 10)} by ${voiceFor.voiceUpdatedBy === 'shop' ? 'the shop' : 'a rep'}.` : ''}
            </p>
            <VoiceFields value={voiceDraft} onChange={setVoiceDraft} disabled={busy} accent={C.text}
              inputStyle={input} labelStyle={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }} hintStyle={{ fontSize: 11, color: C.soft, marginTop: 3 }} />
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button onClick={saveVoice} disabled={busy} style={btn}>Save voice</button>
              <button onClick={() => setVoiceFor(null)} disabled={busy} style={{ ...btn, background: '#888' }}>Cancel</button>
            </div>
          </div>
        )}

        {/* Every connected shop's review card in one print-ready file. Nothing is sent. */}
        <div style={card}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 15 }}>Review cards for the counter</strong>
            <button onClick={() => downloadCards(false)} disabled={busy} style={btn}>Download all cards (PDF)</button>
            <button onClick={() => { if (window.confirm('Include shops that have not connected yet?\n\nTheir link comes from the listing matched from the store list, which could be the wrong business. Scan each of those cards before printing.')) downloadCards(true); }} disabled={busy} style={{ ...btn, background: 'transparent', color: C.text, textDecoration: 'underline', padding: '2px 4px' }}>Include shops not yet connected</button>
          </div>
          <p style={{ color: C.mid, fontSize: 13, margin: '6px 0 0' }}>One A6 card per page, in name order, with 3 mm of bleed for a printer. Each has the shop&apos;s name, town and a code that opens its Google review page. No customer data and no contact details. Each shop&apos;s own card is under &ldquo;PDF&rdquo; in its row.</p>
          {cardsNote && <p role="status" style={{ color: C.text, fontSize: 13, margin: '6px 0 0' }}>{cardsNote}</p>}
        </div>

        {/* Emails that are switched off, to read before switching them on. Nothing is sent. */}
        <div style={card}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 15 }}>Read the emails that are switched off</strong>
            {EMAIL_SAMPLES.map(([key, label]) => <button key={key} onClick={() => showEmail(key)} disabled={busy} style={{ ...btn, background: 'transparent', color: C.text, textDecoration: 'underline', padding: '2px 4px' }}>{label}</button>)}
          </div>
          <p style={{ color: C.mid, fontSize: 13, margin: '6px 0 0' }}>Each opens with made-up content, in plain text as the shop would get it, and goes only to the shop's own address. Nothing is sent to anyone. The switches are EARLY_POST_PREVIEW_EMAILS, REVIEW_ALERT_EMAILS, HANDS_OFF_MODE and CONNECTION_LOST_EMAILS.</p>
          {emailSample && (
            <div style={{ marginTop: 10 }}>
              <div style={{ fontSize: 13, color: C.mid, marginBottom: 6 }}>Subject: <strong style={{ color: C.text }}>{emailSample.subject}</strong> <button onClick={() => setEmailSample(null)} style={{ ...btn, background: 'transparent', color: C.mid, textDecoration: 'underline', padding: '2px 4px' }}>Close</button></div>
              {/* Plain text, shown as the shop gets it. */}
              <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 13, lineHeight: 1.5, background: '#fff', border: '1px solid #ddd', borderRadius: 8, padding: 14, maxWidth: 620, margin: 0 }}>{emailSample.text}</pre>
            </div>
          )}
        </div>

        {/* Which shops are drifting. Off unless RETENTION_VIEW=on. */}
        <div style={card}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 15 }}>Which shops are not getting much from this?</strong>
            <button onClick={loadRetention} disabled={busy} style={btn}>Show</button>
            {retention?.enabled && <span style={{ fontSize: 13, color: C.mid }}><strong style={{ color: C.red }}>{retention.counts.high}</strong> at risk · <strong style={{ color: C.amber }}>{retention.counts.some}</strong> worth a look · {retention.counts.none} fine</span>}
            {retention?.enabled && retention.rows.length > 0 && <button onClick={downloadRetention} style={{ ...btn, background: 'transparent', color: C.text, textDecoration: 'underline', padding: '2px 4px' }}>Download as a list</button>}
          </div>
          {retention && !retention.enabled && <p style={{ color: C.mid, fontSize: 13, margin: '8px 0 0' }}>This view is switched off. Set RETENTION_VIEW=on to use it. While it is on, the app also records when each shop last opened its dashboard (one date per shop, nothing finer).</p>}
          {retention?.enabled && (
            <div style={{ overflowX: 'auto', marginTop: 10 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead><tr style={{ textAlign: 'left', color: C.soft, fontSize: 11, textTransform: 'uppercase' }}><th style={{ padding: 6 }}>Shop</th><th style={{ padding: 6 }}>Status</th><th style={{ padding: 6 }}>Dashboard last opened</th><th style={{ padding: 6 }}>On</th><th style={{ padding: 6 }}>Score</th><th style={{ padding: 6 }}>Why</th></tr></thead>
                <tbody>{retention.rows.filter((r: any) => r.risk !== 'none').map((r: any, i: number) => (
                  <tr key={i} style={{ borderTop: '1px solid #eee', verticalAlign: 'top' }}>
                    <td style={{ padding: 6 }}><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 4, background: r.risk === 'high' ? C.red : C.amber, marginRight: 6 }} />{r.name}{r.town ? <span style={{ color: C.soft }}>, {r.town}</span> : null}</td>
                    <td style={{ padding: 6 }}>{r.status}</td>
                    <td style={{ padding: 6 }}>{r.lastSeenOn || (r.joinedOn ? 'not recorded' : '–')}</td>
                    <td style={{ padding: 6 }}>{r.joinedOn ? [r.postsOn && 'posts', r.repliesOn && 'replies'].filter(Boolean).join(', ') || 'nothing' : '–'}</td>
                    <td style={{ padding: 6 }}>{r.scoreAtStart === null ? '–' : `${r.scoreAtStart} → ${r.scoreNow ?? '?'}`}</td>
                    <td style={{ padding: 6 }}>{r.signals.map((t: string, j: number) => <div key={j}>{t}</div>)}</td>
                  </tr>
                ))}</tbody>
              </table>
              {retention.rows.every((r: any) => r.risk === 'none') && <p style={{ color: C.mid, fontSize: 13 }}>No shop shows any sign of drifting.</p>}
              <p style={{ color: C.soft, fontSize: 12, margin: '8px 0 0' }}>Each line is a fact you can check, not a score. Nothing here is sent to anyone, and the download has no contact details in it.</p>
            </div>
          )}
        </div>

        {/* Ready to invite? Settings present, migrations applied, jobs running. */}
        <div style={card}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 15 }}>Ready to invite shops?</strong>
            <button onClick={checkReady} disabled={busy} style={btn}>Check now</button>
            {ready && <span style={{ fontSize: 14, fontWeight: 700, color: ready.ready ? C.green : C.red }}>{ready.ready ? 'Nothing needs fixing.' : `${ready.toFix} thing${ready.toFix === 1 ? '' : 's'} to fix first.`}</span>}
          </div>
          {ready && ([['Settings', ready.checks.settings], ['Database', ready.checks.database], ['Shops and jobs', ready.checks.shops]] as Array<[string, any[]]>).map(([title, list]) => (
            <div key={title} style={{ marginTop: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: C.soft }}>{title}</div>
              {list.map((c: any) => (
                <div key={c.key} style={{ display: 'grid', gridTemplateColumns: '20px 1fr', gap: 6, fontSize: 13, padding: '4px 0', borderTop: '1px solid #eee' }}>
                  <span style={{ fontWeight: 700, color: c.ok === true ? C.green : c.ok === false ? C.red : C.soft }}>{c.ok === true ? '✓' : c.ok === false ? '✗' : '·'}</span>
                  <span><strong>{c.label}.</strong> <span style={{ color: c.ok === false ? C.red : C.mid }}>{c.detail}</span></span>
                </div>
              ))}
            </div>
          ))}
        </div>

        {/* Needs help: every shop a person should look at, most urgent first, with what to do. */}
        <div style={{ ...card, border: helpRows.length ? `2px solid ${C.amber}` : undefined }} id="needs-help">
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
            <strong style={{ fontSize: 16 }}>Needs help: {helpRows.length}</strong>
            <span style={{ color: C.mid, fontSize: 13 }}>Shops that are stuck, why, and what to do. Shops that are fine are not listed.</span>
            {helpRows.length > 0 && <button onClick={downloadHelp} style={{ ...btn, background: 'transparent', color: C.text, textDecoration: 'underline', padding: '2px 4px' }}>Download as a list</button>}
          </div>
          {helpRows.length === 0 ? <div style={{ color: C.mid, fontSize: 14 }}>Nobody needs help right now.</div> : (
            <>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                {helpKinds.map(([label, n]) => (
                  <button key={label} onClick={() => setHelpFilter(helpFilter === label ? '' : label)} style={{ background: helpFilter === label ? C.text : '#EEE', color: helpFilter === label ? '#fff' : C.text, border: 'none', borderRadius: 999, padding: '5px 11px', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: sans }}>{label}: {n}</button>
                ))}
              </div>
              {helpRows.filter((r) => !helpFilter || r.help.label === helpFilter).map((r) => {
                const [fg, bg] = SEV[r.help.severity] || SEV[3];
                const b = (k: string) => r.help.buttons.includes(k);
                const small: React.CSSProperties = { ...btn, padding: '6px 10px', fontSize: 13 };
                return (
                  <div key={r.id} style={{ borderTop: '1px solid #e5e5e5', padding: '12px 0', display: 'grid', gap: 6 }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 15 }}>{r.name}</strong><span style={{ color: C.mid, fontSize: 13 }}>{r.town || ''}</span>
                      <span style={{ background: bg, color: fg, borderRadius: 6, padding: '2px 8px', fontWeight: 700, fontSize: 12, whiteSpace: 'nowrap' }}>{r.help.label}</span>
                      {r.help.since && <span style={{ color: C.soft, fontSize: 12 }}>waiting {waiting(r.help.since)}</span>}
                    </div>
                    <div style={{ fontSize: 14 }}>{r.help.why}</div>
                    <div style={{ fontSize: 14, color: C.mid }}><strong style={{ color: C.text }}>What to do:</strong> {r.help.action}</div>
                    {r.note && <div style={{ fontSize: 13, color: C.mid, fontStyle: 'italic' }}>Note: {r.note}</div>}
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {b('confirm_listing') && <button disabled={busy} onClick={() => act({ action: 'confirm_listing', retailerId: r.id }, `${r.name}: listing confirmed as the right one.`)} style={{ ...small, background: C.green }}>This is right</button>}
                      {b('new_link') && <button disabled={busy || !linksOpen || r.listStatus !== 'on'} title={!linksOpen ? 'New links are switched off' : r.listStatus !== 'on' ? 'Not on the Tarkett list' : ''} onClick={() => newLink(r)} style={small}>New link</button>}
                      {b('reset') && <button disabled={busy} onClick={() => resetShop(r)} style={{ ...small, background: C.red }}>Reset connection</button>}
                      {b('bounced') && <button disabled={busy} onClick={() => act({ action: 'mark_bounced', retailerId: r.id, bounced: true }, `${r.name}: marked as not delivered.`)} style={{ ...small, background: '#777' }}>Email bounced</button>}
                      {b('not_bounced') && <button disabled={busy} onClick={() => act({ action: 'mark_bounced', retailerId: r.id, bounced: false }, `${r.name}: marked as delivered.`)} style={{ ...small, background: C.green }}>Delivered now</button>}
                      <button disabled={busy} onClick={() => editNote(r)} style={{ ...small, background: 'transparent', color: C.text, textDecoration: 'underline' }}>{r.note ? 'Edit note' : 'Add note'}</button>
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>

        {/* Monthly statement: who was live, by name. A statement to check, not an invoice. */}
        <div style={card}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 15 }}>Live shops in a month</strong>
            <input type="month" value={stMonth} onChange={(e) => setStMonth(e.target.value)} style={{ ...input, padding: '6px 8px' }} aria-label="Month" />
            <button onClick={loadStatement} disabled={busy || !stMonth} style={btn}>Show</button>
            {statement && <button onClick={downloadStatement} style={{ ...btn, background: C.green }}>Download CSV</button>}
          </div>
          <p style={{ color: C.mid, fontSize: 12, margin: '6px 0 0' }}>A shop counts for a month if it was live on the month&apos;s last day. Live means connected, the right listing, verified by Google, and access not lost. For the month in progress the list is provisional: who is live now. Counting started when this was switched on; earlier months are empty.</p>
          {statement && (
            <div style={{ marginTop: 10, fontSize: 13 }}>
              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 8 }}>
                <span><strong>{statement.liveShops}</strong> live</span>
{statement.provisional && <span style={{ color: C.amber, fontWeight: 600 }}>provisional</span>}
                {statement.money ? <span>{money(statement.money.grossPence)}{statement.cap?.applies && statement.settings.capPence !== null ? <> · cap {money(statement.settings.capPence)}</> : null}{statement.money.creditPence ? <> · credit {money(statement.money.creditPence)} ({statement.shopsAboveCap} above the cap)</> : null}{statement.money.ceilingCreditPence ? <> · credit {money(statement.money.ceilingCreditPence)} (above the total ceiling)</> : null} = <strong>{money(statement.money.totalPence)}</strong></span> : <span style={{ color: C.soft }}>No price is set (BILLING_PRICE_PENCE_PER_SHOP), so counts only.</span>}
              </div>
              {statement.ceiling?.note && <div style={{ color: statement.ceiling.state === 'reached' ? C.text : C.mid, fontWeight: statement.ceiling.state === 'reached' ? 700 : 400, marginBottom: 6 }}>{statement.ceiling.note}</div>}
              {statement.cap?.note && <div style={{ color: ['no_term', 'bad_term'].includes(statement.cap.reason) ? C.red : C.mid, fontWeight: ['no_term', 'bad_term'].includes(statement.cap.reason) ? 700 : 400, marginBottom: 6 }}>{statement.cap.note}</div>}
              {statement.cap?.applies && <div style={{ color: C.mid, marginBottom: 6 }}>The cap applies for the term {statement.settings.termStart} to {statement.settings.termEnd}.</div>}
              {statement.noCountOnLastDay && <div style={{ color: C.red, fontWeight: 700, marginBottom: 6 }}>No count was taken on the last day of {statement.month} (the hourly job did not run that day), so nobody is shown as live. Do not use this statement as it stands: the shops live during the month are listed below as not counted.</div>}
              {statement.lines.length === 0 ? <div style={{ color: C.mid }}>No shop counts for {statement.month}.</div> : (
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead><tr style={{ textAlign: 'left', color: C.soft, fontSize: 11, textTransform: 'uppercase' }}><th style={{ padding: 4 }}>Shop</th><th style={{ padding: 4 }}>Town</th><th style={{ padding: 4 }}>Days live</th><th style={{ padding: 4 }}>First</th><th style={{ padding: 4 }}>Last</th><th style={{ padding: 4 }}></th></tr></thead>
                  <tbody>{statement.lines.map((l: any, i: number) => (
                    <tr key={i} style={{ borderTop: '1px solid #eee' }}><td style={{ padding: 4 }}>{l.name}</td><td style={{ padding: 4, color: C.mid }}>{l.town || ''}</td><td style={{ padding: 4 }}>{l.liveDays}</td><td style={{ padding: 4 }}>{l.firstLiveOn}</td><td style={{ padding: 4 }}>{l.lastLiveOn}</td><td style={{ padding: 4, color: C.amber, fontWeight: 600 }}>{l.aboveCap ? 'above the cap' : ''}</td></tr>
                  ))}</tbody>
                </table>
              )}
              {statement.notCounted.length > 0 && <div style={{ color: C.mid, marginTop: 6 }}>Not counted ({statement.provisional ? 'live earlier this month, not now' : 'live during the month, not on its last day'}): {statement.notCounted.map((l: any) => `${l.name} (last live ${l.lastLiveOn})`).join(', ')}</div>}
            </div>
          )}
        </div>

        <div style={card}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Add a shop Tarkett has given you</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input placeholder="Shop name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} style={{ ...input, flex: '2 1 200px' }} />
            <input placeholder="Town" value={form.town} onChange={(e) => setForm({ ...form, town: e.target.value })} style={{ ...input, flex: '1 1 120px' }} />
            <input placeholder="Contact email (optional)" value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} style={{ ...input, flex: '2 1 200px' }} />
            <button onClick={add} disabled={busy || !form.name.trim()} style={btn}>Add</button>
          </div>
        </div>

        <div style={card}>
          <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
            <input placeholder="Search shop or town" value={filter} onChange={(e) => setFilter(e.target.value)} style={{ ...input, flex: '1 1 200px' }} />
            <select value={repFilter} onChange={(e) => setRepFilter(e.target.value)} style={{ ...input, flex: '0 1 180px' }} aria-label="Filter by rep">
              <option value="">All reps</option>
              {reps.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
            <label style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 4 }}><input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} /> Show hidden ({listCounts.hidden})</label>
            <button onClick={selectAllShown} disabled={busy || !linkCandidates(visible).length} style={{ ...btn, background: '#555' }}>Select all shown ({linkCandidates(visible).length})</button>
            <button onClick={invite} disabled={busy || !selected.size || !linksOpen} style={btn}>Generate links for {selected.size} selected</button>
            <button onClick={() => { if (window.confirm(`Make a link for each of the ${withoutLink.length} shops on Tarkett's list that do not have one?\n\nEach link starts that shop's 30-day clock. Nothing is sent. You get one file per rep to download.`)) inviteIds(withoutLink.map((r) => r.id)); }} disabled={busy || !withoutLink.length || !linksOpen} style={{ ...btn, background: C.green }}>Generate links for all {withoutLink.length} on the list without one</button>
            <button onClick={load} disabled={busy} style={{ ...btn, background: '#888' }}>Refresh</button>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: 'left', color: C.soft, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  <th style={{ padding: 6 }}></th><th style={{ padding: 6 }}>Shop</th><th style={{ padding: 6 }}>Town</th><th style={{ padding: 6 }}>Rep</th><th style={{ padding: 6 }} title="The person to ask for, from Tarkett's list. Changing it does not change a link already made.">Contact</th><th style={{ padding: 6 }}>Status</th><th style={{ padding: 6 }}>Detail</th><th style={{ padding: 6 }}>Google connection</th><th style={{ padding: 6 }} title="Hands-off: the shop gave permission for us to post and reply without asking each time. Ask me first: nothing goes up without its say-so. Also shows what is switched on, and whether the shop has pressed Pause.">How we work</th><th style={{ padding: 6 }} title="When Tarkett's ads for this shop started, when they stopped, and what was spent. The dates feed the shop's 'change during your ads' section. The spend is seen by you and Tarkett only: it is never sent to the shop.">Ads: started, ended, spend</th><th style={{ padding: 6 }} title="How this shop's posts and replies should sound. Answered by the shop at onboarding, or set here by a rep.">Voice</th><th style={{ padding: 6 }} title="The shop's Google review link, and a card with a QR code to print for the counter. The same link for every customer: nothing is sent and no customer details are involved.">Review link</th>{photosEnabled && <th style={{ padding: 6 }} title="Photos of the shop's work. Uploaded through a link, used on posts only after you approve them.">Photos</th>}<th style={{ padding: 6 }}></th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => {
                  const [label, fg, bg] = STATE_LABEL[r.state] || [r.state, C.mid, '#eee'];
                  const canInvite = (r.state === 'not_invited' || r.state === 'invite_expired') && r.listStatus === 'on' && !r.delisted;
                  return (
                    <tr key={r.id} style={{ borderTop: '1px solid #eee' }}>
                      <td style={{ padding: 6 }}>
                        <input type="checkbox" disabled={!canInvite} checked={selected.has(r.id)} onChange={(e) => {
                          const next = new Set(selected); e.target.checked ? next.add(r.id) : next.delete(r.id); setSelected(next);
                        }} />
                      </td>
                      <td style={{ padding: 6 }}>{r.name}{r.source === 'admin' && <span style={{ color: C.soft }}> (added)</span>}{r.delisted && <span style={{ color: C.red }}> (delisted)</span>}
                        <div><select value={r.listStatus} onChange={(e) => setListStatus(r, e.target.value)} disabled={busy} aria-label={`Tarkett list status for ${r.name}`} style={{ fontSize: 11, border: 'none', background: r.listStatus === 'on' ? C.greenL : r.listStatus === 'hold' ? C.amberL : '#EEE', borderRadius: 999, padding: '1px 4px', marginTop: 3 }}>
                          <option value="on">On the list</option><option value="hold">On hold</option><option value="off">Not on the list</option>
                        </select></div></td>
                      <td style={{ padding: 6, color: C.mid }}>{r.town || ''}</td>
                      <td style={{ padding: 6, color: C.mid }}><button onClick={() => editRep(r)} disabled={busy} title="Change the rep" style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: r.rep ? C.text : C.soft, fontFamily: sans, fontSize: 13, textAlign: 'left' }}>{r.rep || 'add rep'}</button></td>
                      <td style={{ padding: 6, color: C.mid, fontSize: 12 }}>
                        <div>{r.contactName || <span style={{ color: C.soft }}>no name</span>}</div>
                        <div style={{ wordBreak: 'break-all' }}>{r.contactEmail || <span style={{ color: C.amber }}>no email</span>}</div>
                        <button onClick={() => editContact(r)} disabled={busy} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: C.text, textDecoration: 'underline', fontSize: 12, fontFamily: sans }}>edit</button>
                      </td>
                      <td style={{ padding: 6 }}><span style={{ background: bg, color: fg, borderRadius: 999, padding: '2px 8px', fontWeight: 600, whiteSpace: 'nowrap' }}>{label}</span>
                        {/* Only while the shop has not connected: the invitation is the only place this score is for. */}
                        {(canInvite || r.state === 'invited') && <div style={{ fontSize: 12, marginTop: 4 }}><InviteScoreNote s={r.inviteScore} /></div>}</td>
                      <td style={{ padding: 6, color: C.mid }}>{r.help && !r.help.live ? r.help.label : r.detail}{r.joinedAt ? `, joined ${r.joinedAt.slice(0, 10)}` : ''}</td>
                      <td style={{ padding: 6, color: C.mid }} title={r.connection?.nextStep || ''}>
                        {r.connection ? <><strong style={{ color: ['no_access', 'check_listing', 'waiting_google'].includes(r.connection.status) ? C.amber : C.text }}>{r.connection.label}</strong>{r.connection.detail ? <div style={{ fontSize: 12 }}>{r.connection.detail}</div> : null}</> : <span style={{ color: C.soft }}>&ndash;</span>}
                      </td>
                      <td style={{ padding: 6, color: C.mid }}>
                        {r.working ? <>
                          <strong style={{ color: r.working.paused ? C.amber : r.working.mode === 'hands_off' ? C.green : C.text }}>{r.working.paused ? 'Paused by the shop' : r.working.label}</strong>
                          <div style={{ fontSize: 12 }}>{[r.working.postsOn && 'posts on', r.working.repliesOn && 'replies on'].filter(Boolean).join(', ') || 'nothing switched on'}</div>
                          {r.working.permissionOn && <div style={{ fontSize: 12 }} title={`Wording version ${r.working.wordingVersion}`}>permission given {String(r.working.permissionOn).slice(0, 10)}</div>}
                        </> : <span style={{ color: C.soft }}>&ndash;</span>}
                      </td>
                      <td style={{ padding: 6 }}>
                        <input type="date" aria-label={`Ads started for ${r.name}`} defaultValue={r.adStartDate ?? ''} disabled={busy} onBlur={(e) => { if ((e.target.value || null) !== r.adStartDate) setAdStart(r.id, e.target.value); }} style={{ ...input, padding: '4px 6px', fontSize: 12, display: 'block', marginBottom: 3 }} />
                        <input type="date" aria-label={`Ads ended for ${r.name}`} title="When the ads stopped (optional)" defaultValue={r.adEndDate ?? ''} disabled={busy || !r.adStartDate} onBlur={(e) => { if ((e.target.value || null) !== r.adEndDate) setAdEnd(r, e.target.value); }} style={{ ...input, padding: '4px 6px', fontSize: 12, display: 'block', marginBottom: 3 }} />
                        <input type="text" inputMode="decimal" aria-label={`Ad spend in pounds for ${r.name}`} placeholder="Spend £ (optional)" title="Total spent on ads for this shop, in pounds. Seen by you and Tarkett only." defaultValue={r.adSpendPence === null ? '' : String(r.adSpendPence / 100)} disabled={busy} onBlur={(e) => { const was = r.adSpendPence === null ? '' : String(r.adSpendPence / 100); if (e.target.value.trim() !== was) setAdSpend(r, e.target.value.trim()); }} style={{ ...input, padding: '4px 6px', fontSize: 12, width: 130, display: 'block' }} />
                      </td>
                      <td style={{ padding: 6, whiteSpace: 'nowrap' }}>
                        <button onClick={() => openVoice(r)} disabled={busy} style={{ ...btn, background: 'transparent', color: r.voice ? C.green : C.mid, padding: '2px 6px', textDecoration: 'underline' }}>{r.voice ? 'Set, edit' : 'Not set'}</button>
                      </td>
                      <td style={{ padding: 6, whiteSpace: 'nowrap' }}>
                        {r.review ? (
                          <>
                            <button onClick={() => copyReviewLink(r)} title={r.review.link} style={{ ...btn, background: 'transparent', color: C.text, padding: '2px 6px', textDecoration: 'underline' }}>Copy link</button>
                            {r.review.cardPath && <a href={r.review.cardPath} target="_blank" rel="noreferrer" style={{ color: C.text, fontSize: 13, fontWeight: 600, padding: '2px 6px' }}>Card</a>}
                            {r.review.pdfPath && <a href={r.review.pdfPath} title="Print-ready A6 PDF, with bleed, for a printer" style={{ color: C.text, fontSize: 13, fontWeight: 600, padding: '2px 6px' }}>PDF</a>}
                            {r.review.source === 'baseline' && <span title="This shop has not connected its listing yet, so the link uses the listing matched from Tarkett's store list. Scan the card and check it opens the right shop before printing." style={{ color: C.amber, fontSize: 12 }}> check first</span>}
                            {r.review.source === 'connected' && <button onClick={() => setRequestsFor(r)} title="Email the shop's customers, from a list the shop gives you, asking for a review. Dry run first." style={{ ...btn, background: 'transparent', color: C.text, padding: '2px 6px', textDecoration: 'underline' }}>Ask customers</button>}
                          </>
                        ) : <span style={{ color: C.soft }} title="No Google place ID on record for this shop yet. It appears once the shop connects its listing.">No listing yet</span>}
                      </td>
                      {photosEnabled && (
                        <td style={{ padding: 6, whiteSpace: 'nowrap' }}>
                          <button onClick={() => setPhotosFor(r)} style={{ ...btn, background: 'transparent', color: r.photos?.pending ? C.amber : C.mid, padding: '2px 6px', textDecoration: 'underline' }}>
                            {r.photos ? `${r.photos.approved} approved${r.photos.pending ? `, ${r.photos.pending} to check` : ''}` : 'None'}
                          </button>
                        </td>
                      )}
                      <td style={{ padding: 6, whiteSpace: 'nowrap' }}>{r.state === 'invited' && <button onClick={() => revoke(r.id)} disabled={busy} style={{ ...btn, background: 'transparent', color: C.red, padding: '2px 6px' }}>Revoke</button>}{(r.state === 'live' || r.state === 'connected_not_live') && <button onClick={() => openChanges(r)} disabled={busy} title="What we have changed on this shop's listing, with an Undo for each" style={{ ...btn, background: 'transparent', color: C.text, padding: '2px 6px', textDecoration: 'underline' }}>Changes</button>}{(r.state === 'live' || r.state === 'connected_not_live') && <button onClick={() => openShopView(r)} disabled={busy} title="A read-only look at this shop's dashboard. Each opening is recorded." style={{ ...btn, background: 'transparent', color: C.text, padding: '2px 6px', textDecoration: 'underline' }}>View as shop</button>}{(r.state === 'live' || r.state === 'connected_not_live') && <button onClick={() => askFirstScore(r)} disabled={busy} title="For a connected shop with no score yet. Shows what it would be; saves nothing." style={{ ...btn, background: 'transparent', color: C.text, padding: '2px 6px', textDecoration: 'underline' }}>First score (dry run)</button>}<label title="A test or internal shop: left out of the monthly count of live shops, and hidden from the Tarkett console, its campaign figures and campaign posts" style={{ fontSize: 12, color: C.mid, display: 'block', whiteSpace: 'nowrap' }}><input type="checkbox" checked={r.excludedFromCount} disabled={busy} onChange={(e) => act({ action: 'set_excluded', retailerId: r.id, excluded: e.target.checked }, e.target.checked ? `${r.name} will be left out of the monthly count and hidden from the console.` : `${r.name} will be counted and shown in the console.`)} /> test shop</label>{(r.state === 'live' || r.state === 'connected_not_live') && <button onClick={() => resetShop(r)} disabled={busy} title="Remove the connected account and let the shop start again with its link" style={{ ...btn, background: 'transparent', color: C.red, padding: '2px 6px' }}>Reset</button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
