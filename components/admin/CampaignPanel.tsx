'use client';
/**
 * Campaigns, for the operator (CAMPAIGNS=on only). Add a campaign; see Google's figures
 * during it against the days before and the same weeks last year, network-wide, by
 * region and per shop. The words never claim cause. Reads and writes through
 * /api/admin/pilot with the admin password.
 */
import { useState, type CSSProperties } from 'react';

const sans = "'DM Sans',sans-serif";
const box: CSSProperties = { background: '#FAFAF8', borderRadius: 14, padding: 16, marginBottom: 16, fontFamily: sans };
const field: CSSProperties = { padding: '9px 12px', fontSize: 14, borderRadius: 8, border: '1px solid rgba(0,0,0,0.15)', fontFamily: sans };

export default function CampaignPanel({ password }: { password: string }) {
  const [list, setList] = useState<any[] | null>(null);
  const [f, setF] = useState({ name: '', regions: '', startDate: '', endDate: '', spend: '' });
  const [msg, setMsg] = useState('');
  const call = async (body: any) => {
    const r = await fetch('/api/admin/pilot', { method: 'POST', headers: { Authorization: `Bearer ${password}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: r.status, data: await r.json().catch(() => ({})) };
  };
  const load = async () => { setMsg(''); const r = await call({ action: 'campaign_list' }); if (r.status !== 200) { setMsg(r.data.error || 'Could not load'); return; } setList(r.data.campaigns); };
  const save = async () => { const r = await call({ action: 'campaign_save', ...f }); if (r.status !== 200) { setMsg(r.data.error || 'Not saved'); return; } setF({ name: '', regions: '', startDate: '', endDate: '', spend: '' }); load(); };
  const group = (g: any) => g && (
    <div key={g.label} style={{ borderTop: '1px solid rgba(0,0,0,0.08)', padding: '8px 0' }}>
      <div style={{ fontWeight: 700, fontSize: 14 }}>{g.label} <span style={{ fontWeight: 400, color: '#555' }}>({g.shops} shop{g.shops === 1 ? '' : 's'} counted)</span></div>
      {g.lines.map((l: string) => <div key={l} style={{ fontSize: 13, color: '#333', marginTop: 2 }}>{l}</div>)}
    </div>
  );
  return (
    <div style={box}>
      <div style={{ fontSize: 13, letterSpacing: '0.1em', fontWeight: 600, marginBottom: 10 }}>CAMPAIGNS</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
        <input style={field} placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} aria-label="Campaign name" />
        <input style={field} placeholder="Regions, comma separated (empty: all)" value={f.regions} onChange={(e) => setF({ ...f, regions: e.target.value })} aria-label="Regions" />
        <input style={field} type="date" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} aria-label="Start" />
        <input style={field} type="date" value={f.endDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} aria-label="End" />
        <input style={field} placeholder="Spend in pounds (optional)" value={f.spend} onChange={(e) => setF({ ...f, spend: e.target.value })} aria-label="Spend" />
        <button onClick={save} style={{ ...field, background: '#1A1A1A', color: '#fff', cursor: 'pointer' }}>Add campaign</button>
        <button onClick={load} style={{ ...field, cursor: 'pointer' }}>Show campaigns</button>
      </div>
      {msg && <div role="status" style={{ color: '#B4372B', fontSize: 13 }}>{msg}</div>}
      {list?.length === 0 && <div style={{ fontSize: 14, color: '#555' }}>No campaigns yet.</div>}
      {list?.map(({ row, result }: any) => (
        <div key={row.id} style={{ marginTop: 14 }}>
          <div style={{ fontWeight: 700 }}>{row.name}: {row.start_date} to {row.end_date}{row.regions?.length ? `, ${row.regions.join(', ')}` : ', all regions'}</div>
          {result.note && <div style={{ fontSize: 13, color: '#555' }}>{result.note}</div>}
          {group(result.network)}
          {result.regions.length > 1 && result.regions.map(group)}
          <details><summary style={{ cursor: 'pointer', fontSize: 13 }}>Each shop</summary>{result.shops.map(group)}</details>
          <div style={{ fontSize: 12, color: '#555', marginTop: 6 }}>{result.caveat}</div>
        </div>
      ))}
    </div>
  );
}
