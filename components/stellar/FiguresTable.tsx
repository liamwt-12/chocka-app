'use client';
/**
 * A shop's figures month by month. The table is drawn from what it is given; the
 * loader below fetches the signed-in shop's own for Home. If they cannot be read, or
 * there is no whole month yet, Home simply has no table: nothing is guessed.
 */
import { useEffect, useState } from 'react';
import type { ShopMonth } from '@/lib/shop-figures';

export const FIRST_MONTHS = 6;
const n = (v: number) => v.toLocaleString('en-GB');

export function StellarFiguresTable({ months }: { months: ShopMonth[] }) {
  return (
    <div className="sl-table-wrap">
      <table className="sl-table sl-table--months sl-num">
        <thead><tr><th scope="col">Month</th><th scope="col">Seen on Google</th><th scope="col">Calls</th><th scope="col">Directions</th><th scope="col">Website clicks</th></tr></thead>
        <tbody>{months.map((m) => <tr key={m.month}><th scope="row">{m.label}</th><td>{n(m.views)}</td><td>{n(m.calls)}</td><td>{n(m.directions)}</td><td>{n(m.websiteClicks)}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

export function StellarFiguresHistory() {
  const [months, setMonths] = useState<ShopMonth[]>([]);
  const [all, setAll] = useState(false);
  useEffect(() => { fetch('/api/figures').then((r) => (r.ok ? r.json() : null)).then((d) => setMonths(d?.months || [])).catch(() => {}); }, []);
  if (!months.length) return null;
  return (
    <section className="sl-section" aria-labelledby="months-h">
      <h2 id="months-h" className="sl-h2">Month by month</h2>
      <p className="sl-p sl-muted" style={{ marginTop: 8 }}>Google&apos;s own figures for your listing, newest first. Whole months only, including the time before you joined.</p>
      <StellarFiguresTable months={all ? months : months.slice(0, FIRST_MONTHS)} />
      {months.length > FIRST_MONTHS && <button type="button" className="sl-btn sl-btn--quiet sl-btn--small" style={{ marginTop: 16 }} aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${months.length} months`}</button>}
    </section>
  );
}
