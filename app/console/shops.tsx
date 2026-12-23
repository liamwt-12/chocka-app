'use client';
/** Every connected shop as a row: its score, the shape of its months, and the rest on tap. Presentation only. */
import { useState } from 'react';
import type { ConsoleShop } from '@/lib/console-data';
import type { MonthByMonth, ShopTrend, Sums } from '@/lib/console-figures';
import { smallNumbers, wayOf } from '@/lib/console-visual';
import { Arrow, FIGURES, ScoreBar, ScoreRing, Spark, TrendChart, num, valueOf, type Figure } from './charts';

const AT_FIRST = 12;
const PICK: Array<[Figure, string]> = [['actions', 'Calls, directions and clicks'], ...FIGURES];

const dayOf = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Four figures in a small list. An arrow only against the same weeks last year: never "before" against "now". */
function Four({ now, lastYear }: { now: Sums; lastYear?: Sums | null }) {
  return <dl className="cv-four">{FIGURES.map(([k, label]) => <div key={k}><dt>{label}</dt><dd><b>{num(now[k])}</b>{lastYear && <Arrow way={wayOf(lastYear[k], now[k])} settled than={`last year (${num(lastYear[k])})`} />}</dd></div>)}</dl>;
}

export function Panel({ shop, trend, today, months }: { shop: ConsoleShop; trend: ShopTrend | undefined; today: string; months: MonthByMonth | 'failed' | null }) {
  const [figure, setFigure] = useState<Figure>('actions');
  const w = shop.weeks, before = trend?.before, unread = !!shop.improvement?.startsWith('Not worked out'), name = PICK.find(([k]) => k === figure)![1];
  return (
    <div className="cv-panel">
      <h4 className="sl-h3">Before and after</h4>
      <div className="cv-then">
        <section className="cv-tile"><h5>When it joined</h5><p className="sl-muted">{shop.joinedOn ? dayOf(shop.joinedOn) : ''}</p>
          {shop.scoreAtActivation !== null ? <ScoreRing score={shop.scoreAtActivation} /> : <p className="sl-muted">No score was taken.</p>}
          {before ? <><p className="sl-strong">Four weeks before it joined</p><p className="sl-muted">{dayOf(before.from)} to {dayOf(before.to)}</p><Four now={before} /></>
            : <p className="sl-muted">{months === null ? 'Loading the figures…' : months === 'failed' ? 'The figures could not be loaded just now.' : 'We do not hold every day of the four weeks before it joined.'}</p>}
        </section>
        <section className="cv-tile"><h5>Now</h5><p className="sl-muted">{shop.reach ? `Score measured ${dayOf(shop.reach.measuredOn)}` : 'The latest score we have'}</p>
          {shop.latestScore !== null ? <ScoreRing score={shop.latestScore} /> : <p className="sl-muted">No score yet.</p>}
          {w?.settled ? <><p className="sl-strong">The latest four weeks</p><p className="sl-muted">All since it joined</p><Four now={w.now} lastYear={w.lastYear} /></>
            : <p className="sl-muted">{unread ? 'The figures could not be read just now.' : shop.weeksReadyOn && shop.weeksReadyOn > today ? `Its first four full weeks with us can be shown from ${dayOf(shop.weeksReadyOn)}.` : 'We do not hold every day of the latest four weeks.'}</p>}
        </section>
        <section className="cv-tile"><h5>Could reach</h5><p className="sl-muted">With the jobs we can do for it</p>
          {!shop.reach ? <p className="sl-muted">Not known until the score is next measured.</p> : <>
            <ScoreRing score={shop.reach.score} from={shop.latestScore ?? undefined} />
            {shop.reach.gains.length === 0 ? <p>There is nothing left on the score that we can do for it.</p> : <ul className="cv-gains">{shop.reach.gains.map((g) => <li key={g.key}><b>+{g.points}</b> {g.label}</li>)}</ul>}
            {shop.reach.replyPoints > 0 && <div className="cv-apart"><p className="sl-strong">Replies, not in the total</p><p>+{shop.reach.replyPoints} more if every review is answered.</p><p className="sl-muted">We only reply to 4 and 5 star reviews. The shop answers the rest itself.</p></div>}
          </>}
        </section>
      </div>
      <p className="sl-p sl-muted" style={{ marginTop: 12 }}>The score is how complete and active the Google listing is. &ldquo;Could reach&rdquo; adds up points for jobs not done yet. It is not a forecast, and says nothing about calls or customers.{before && w?.settled ? ' The two sets of four weeks can be from different times of year, so the season alone can make them differ.' : ''}</p>
      <h4 className="sl-h3" style={{ marginTop: 24 }}>Month by month</h4>
      {!trend?.months.length ? <p className="sl-p sl-muted">{months === 'failed' ? 'This could not be loaded just now. Refresh the page to try again.' : months === null ? 'Loading the months…' : 'We do not hold a whole month for this shop yet.'}</p> : <>
        <div className="sl-row" role="group" aria-label="Which figure to show" style={{ marginTop: 8 }}>{PICK.map(([k, label]) => <button key={k} type="button" className="cv-step" style={{ width: 'auto', height: 'auto', padding: '8px 12px' }} aria-pressed={k === figure} onClick={() => setFigure(k)}>{label}</button>)}</div>
        <TrendChart key={figure} months={trend.months} figure={figure} name={name} today={today} joins={[trend.joinedOn]} across={`for ${shop.name}`} bands={trend.ad ? [{ from: trend.ad.from, to: trend.ad.to, label: trend.ad.running ? 'While ads ran (still running)' : 'While ads ran' }] : []} />
        {smallNumbers(trend.months.map((m) => valueOf(m, figure))) && <p className="sl-p sl-muted" style={{ marginTop: 8 }}>These are small numbers: one busy week can move the line.</p>}
      </>}
      <h4 className="sl-h3" style={{ marginTop: 24 }}>Ads</h4>
      <p className="sl-p">{!shop.adStartDate ? <>No ad dates have been added for this shop. <a className="sl-link" href="#ads">How to add them</a></> : shop.adChange ? <><span className="sl-strong">{shop.adChange.label}</span>. {shop.adChange.detail}</> : 'The change while the ads ran could not be worked out just now.'}</p>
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
            <span><ScoreBar score={s.latestScore} reach={s.reach?.score ?? null} /></span>
            <span className="cv-mini">{t && last && t.months.length > 1 ? <><Spark months={t.months} figure="actions" label={`Calls, directions and website clicks by month, ${t.months[0].label} to ${last.label}`} /><span><b>{num(valueOf(last, 'actions'))}</b> <span className="sl-muted">calls, directions and clicks in {last.label}</span></span></> : <span className="sl-muted">{months === null ? 'Loading the months…' : months === 'failed' ? 'The months could not be loaded' : 'No months to draw yet'}</span>}</span>
            <span className="cv-chev" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" /></svg></span>
          </button>
          {open === s.retailerId && <Panel shop={s} trend={t} today={got?.today ?? new Date().toISOString().slice(0, 10)} months={months} />}
        </li>
      ); })}</ul>
      {shops.length > AT_FIRST && <button type="button" className="sl-link" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${num(shops.length)} connected shops`}</button>}
    </>
  );
}
