'use client';
/** Every connected shop as a row: its score, the shape of its months, and the rest on tap. Presentation only. */
import { useState } from 'react';
import type { ConsoleShop } from '@/lib/console-data';
import type { MonthByMonth, ShopTrend } from '@/lib/console-figures';
import { smallNumbers, wayOf } from '@/lib/console-visual';
import { Arrow, FIGURES, ScoreBar, ScoreRing, Spark, TrendChart, num, valueOf, type Figure } from './charts';

const AT_FIRST = 12;
const PICK: Array<[Figure, string]> = [['actions', 'Calls, directions and clicks'], ...FIGURES];

function Panel({ shop, trend, today, months }: { shop: ConsoleShop; trend: ShopTrend | undefined; today: string; months: MonthByMonth | 'failed' | null }) {
  const [figure, setFigure] = useState<Figure>('actions');
  const w = shop.weeks, name = PICK.find(([k]) => k === figure)![1];
  return (
    <div className="cv-panel">
      <div className="cv-panel-top">
        {shop.latestScore !== null ? <ScoreRing score={shop.latestScore} start={shop.scoreAtActivation} /> : <p className="sl-p sl-muted">No score yet.</p>}
        <div>
          <h4 className="sl-h3">The latest four weeks</h4>
          {!w && <p className="sl-p sl-muted">{shop.improvement?.startsWith('Not worked out') ? 'The figures could not be read just now.' : 'We do not hold every day of these weeks for this shop yet.'}</p>}
          {w && <>{!w.settled && <p className="sl-p sl-muted">Some or all of these days are from before the shop joined.</p>}
            <dl className="cv-tiles" style={{ marginTop: 12 }}>{FIGURES.map(([k, label]) => <div key={k} className="cv-tile"><dt>{label}</dt><dd className="cv-tile-n">{num(w.now[k])}</dd>{w.lastYear ? <><dd><Arrow way={wayOf(w.lastYear[k], w.now[k])} settled={w.settled} than="last year" /></dd><dd className="sl-muted">{num(w.lastYear[k])} last year</dd></> : <dd className="sl-muted">No figures from last year to compare with</dd>}</div>)}</dl></>}
        </div>
      </div>
      <h4 className="sl-h3" style={{ marginTop: 24 }}>Month by month</h4>
      {!trend?.months.length ? <p className="sl-p sl-muted">{months === 'failed' ? 'This could not be loaded just now. Refresh the page to try again.' : months === null ? 'Loading the months…' : 'We do not hold a whole month for this shop yet.'}</p> : <>
        <div className="sl-row" role="group" aria-label="Which figure to show" style={{ marginTop: 8 }}>{PICK.map(([k, label]) => <button key={k} type="button" className="cv-step" style={{ width: 'auto', height: 'auto', padding: '8px 12px' }} aria-pressed={k === figure} onClick={() => setFigure(k)}>{label}</button>)}</div>
        <TrendChart key={figure} months={trend.months} figure={figure} name={name} today={today} joins={[trend.joinedOn]} across={`for ${shop.name}`} bands={trend.ad ? [{ from: trend.ad.from, to: trend.ad.to, label: trend.ad.running ? 'While ads ran (still running)' : 'While ads ran' }] : []} />
        {smallNumbers(trend.months.map((m) => valueOf(m, figure))) && <p className="sl-p sl-muted" style={{ marginTop: 8 }}>These are small numbers: one busy week can move the line.</p>}
      </>}
      <h4 className="sl-h3" style={{ marginTop: 24 }}>Ads</h4>
      <p className="sl-p">{!shop.adStartDate ? 'No ad dates have been entered for this shop.' : shop.adChange ? <><span className="sl-strong">{shop.adChange.label}</span>. {shop.adChange.detail}</> : 'The change while the ads ran could not be worked out just now.'}</p>
      <h4 className="sl-h3" style={{ marginTop: 24 }}>What we did, last 30 days</h4>
      <p className="sl-p">{shop.changes || 'No changes to the listing'}. Posts: {shop.postsLast30 ?? 'n/a'}. Replies to reviews: {shop.repliesLast30 ?? 'n/a'}.</p>
    </div>
  );
}

export default function Shops({ shops, states, months }: { shops: ConsoleShop[]; states: Record<string, string>; months: MonthByMonth | 'failed' | null }) {
  const [open, setOpen] = useState('');
  const [all, setAll] = useState(false);
  if (!shops.length) return <p className="sl-p sl-muted" style={{ marginTop: 12 }}>No connected shop to show here yet.</p>;
  const got = months && months !== 'failed' ? months : undefined;
  return (
    <>
      <ul className="cv-shops">{(all ? shops : shops.slice(0, AT_FIRST)).map((s) => { const t = got?.each[s.retailerId], last = t?.months[t.months.length - 1]; return (
        <li key={s.retailerId}>
          <button type="button" className="cv-shop" aria-expanded={open === s.retailerId} onClick={() => setOpen(open === s.retailerId ? '' : s.retailerId)}>
            <span><span className="sl-strong">{s.name}</span>{s.town ? <span className="sl-muted">, {s.town}</span> : null}<br /><span className="sl-muted sl-small">{states[s.pilotState] || s.pilotState}{s.statusNote ? `: ${s.statusNote.label}` : ''}{s.rep ? `. Rep: ${s.rep}` : ''}</span></span>
            <span><ScoreBar score={s.latestScore} /></span>
            <span className="cv-mini">{t && last && t.months.length > 1 ? <><Spark months={t.months} figure="actions" label={`Calls, directions and website clicks by month, ${t.months[0].label} to ${last.label}`} /><span><b>{num(valueOf(last, 'actions'))}</b> <span className="sl-muted">calls, directions and clicks in {last.label}</span></span></> : <span className="sl-muted">{months === null ? 'Loading the months…' : months === 'failed' ? 'The months could not be loaded' : 'No months to draw yet'}</span>}</span>
            <span className="cv-chev" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" /></svg></span>
          </button>
          {open === s.retailerId && <Panel shop={s} trend={t} today={got?.today ?? ''} months={months} />}
        </li>
      ); })}</ul>
      {shops.length > AT_FIRST && <button type="button" className="sl-link" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${num(shops.length)} connected shops`}</button>}
    </>
  );
}
