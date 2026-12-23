'use client';
/**
 * The top of the console's Shops tab: a dot for every shop, the latest four weeks, the
 * months behind them, who to ring, and what happened this week. Presentation only.
 * What has no data yet says so in one line, and when it will fill.
 */
import { useState } from 'react';
import { Arrow, FIGURES, Icon, Spark, TrendChart, num, valueOf } from './charts';
import { smallNumbers, stageOf, wayOf } from '@/lib/console-visual';
import type { ConsoleData, ConsoleShop } from '@/lib/console-data';
import type { CallEntry } from '@/lib/console-extra';
import type { FourWeeks, MonthByMonth } from '@/lib/console-figures';
import type { EventKind, Week, WeekLine } from '@/lib/console-rollout';

const day = (d: string, year = false) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });

/** "across the 2 connected shops", or, when one had to be left out, "across 1 of the 2 connected shops". */
export function acrossShops(shops: number, connected: number): string {
  if (shops < connected) return `across ${num(shops)} of the ${num(connected)} connected shops`;
  return connected === 1 ? 'across the 1 connected shop' : `across the ${num(connected)} connected shops`;
}
const isAre = (n: number) => `${num(n)} ${n === 1 ? 'is' : 'are'}`;
/** Why any shop is left out: days we do not hold, or figures that could not be read just now. Two different things. */
export function leftOut(shops: number, connected: number, period: string, unread = 0): string {
  const gaps = connected - shops - unread;
  return (gaps > 0 ? ` ${isAre(gaps)} left out, because we do not hold every day of ${period}.` : '')
    + (unread > 0 ? ` ${isAre(unread)} left out, because ${unread === 1 ? 'its' : 'their'} figures could not be read just now.` : '');
}

/** Why there is no four-week total: figures that could not be read, days we do not hold, or both. A refresh is only suggested when it could mend it. */
export function noTotal(unread: number, connected: number): string {
  const gaps = connected - unread;
  if (!connected) return 'No shop is connected yet. This fills when the first one is.';
  if (!unread) return 'There is no total here. We do not hold every day of these weeks for any connected shop yet.';
  if (gaps <= 0) return "Google's figures could not be read just now, so there is no total here. Refresh the page to try again.";
  return `There is no total here. The figures for ${num(unread)} of the ${num(connected)} connected shops could not be read just now, and for the other${gaps === 1 ? '' : ` ${num(gaps)}`} we do not hold every day of these weeks.`;
}

/** Whose doing these weeks are: said until every shop counted has been with us for all of them. */
export function startNote(f: FourWeeks): string | null {
  const not = f.joinedAfter + f.joinedDuring;
  if (!not) return null;
  if (f.joinedAfter === f.shops) return f.shops === 1 ? 'These weeks are from before the shop joined.' : 'These weeks are from before the shops joined.';
  if (not === f.shops) return 'Some of these days are from before the shops joined.';
  return `${not} of these shops joined during or after these weeks, so part of this is from before ${not === 1 ? 'it' : 'they'} joined.`;
}

function Line({ line }: { line: WeekLine }) { return <><span className="sl-strong">{line.text}</span>: {line.names}</>; }

const GROUPS: Array<[CallEntry['group'], string]> = [['connected', 'Connected'], ['tried', 'Tried to connect and could not'], ['bounced', 'Invitation not delivered'], ['opened', 'Opened the link and stopped'], ['not_opened', 'Link not used']];
const FIRST = 3;

/** The rest of a list, one tap away. */
function More({ count, children }: { count: number; children: React.ReactNode }) {
  return <details className="cv-more"><summary className="sl-link"><span className="cv-when-shut">Show {num(count)} more</span><span className="cv-when-open">Show fewer</span></summary>{children}</details>;
}

/** Which shops have reached each step: the same tests as the counts (lib/console-rollout.ts). */
export const REACHED: Record<string, (s: ConsoleShop) => boolean> = {
  list: () => true, links: (s) => s.linkMade, opened: (s) => s.linkOpened || (s.linkMade && s.participating), connected: (s) => s.participating,
  score: (s) => s.participating && s.scoreAtActivation !== null, post: (s) => s.participating && !!s.firstPostApprovedAt,
};

function Dots({ data }: { data: ConsoleData }) {
  const [open, setOpen] = useState('');
  const dots = data.shops.map((s) => ({ s, stage: stageOf(s, data.linksKnown) })).sort((a, b) => (b.stage ?? -1) - (a.stage ?? -1));
  const chosen = data.rollout.find((r) => r.key === open), list = open ? data.shops.filter(REACHED[open]) : [];
  const connected = data.shops.filter((s) => s.participating).length;
  // Approved posts could not be read: a connected shop has got at least as far as its shade, and may have got further.
  const postsUnread = data.rollout.some((r) => r.key === 'post' && r.count === null), unsure = (s: ConsoleShop) => postsUnread && s.participating && !s.firstPostApprovedAt;
  return (
    <section className="sl-section">
      <h2 className="sl-h2">How far the shops have got</h2>
      <p className="sl-p sl-muted" style={{ marginTop: 8 }}>One dot for each shop on the list. Its shade is the furthest step it has reached, matched to the steps below. Press a step to see its shops.</p>
      <div className="cv-dots" role="img" aria-label={`${num(data.shops.length)} dots, one for each shop. ${num(connected)} connected.`}>{dots.map(({ s, stage }) => <i key={s.retailerId} title={`${s.name}${s.town ? `, ${s.town}` : ''}`} className={`${stage === null ? 'cv-unknown' : `cv-s${stage}`}${unsure(s) ? ' cv-unsure' : ''}${open && !REACHED[open](s) ? ' cv-dim' : ''}`} />)}</div>
      {!data.linksKnown && <p className="sl-p sl-muted" style={{ marginTop: 12 }}>The links could not be read just now. A dashed dot is a shop that has not joined, at a step we cannot say.</p>}
      {dots.some(({ s }) => unsure(s)) && <p className="sl-p sl-muted" style={{ marginTop: 12 }}>Approved posts could not be read just now. A dot with a dashed ring may have got further than its shade shows.</p>}
      <ul className="cv-stepkey">{data.rollout.map((r, i) => (
        <li key={r.key}><button type="button" className="cv-step" aria-expanded={open === r.key} aria-controls="cv-step-list" disabled={r.count === null} onClick={() => setOpen(open === r.key ? '' : r.key)}>
          <b>{r.count === null ? 'n/a' : num(r.count)}</b><span><i className={`cv-swatch cv-s${i}`} aria-hidden="true" />{r.label}</span>{r.note && <span className="sl-muted">{r.note}</span>}
        </button></li>
      ))}</ul>
      <div id="cv-step-list" aria-live="polite">{chosen && <><h3 className="sl-h3" style={{ marginTop: 24 }}>{chosen.label}: {num(list.length)} {list.length === 1 ? 'shop' : 'shops'}</h3>
        {list.length === 0 ? <p className="sl-p">None yet.</p> : <p className="sl-p" style={{ marginTop: 8 }}>{list.map((s) => `${s.name}${s.town ? ` (${s.town})` : ''}`).join(', ')}.</p>}</>}</div>
    </section>
  );
}

/** Four figures for the latest four weeks: the number, which way it went, last year's, and the months behind it. */
function Tiles({ f, months }: { f: FourWeeks; months: MonthByMonth | null }) {
  const c = f.compared, fewer = !!c && c.shops < f.shops, settled = !f.joinedAfter && !f.joinedDuring, old = months ? [...months.months].reverse() : [];
  return (
    <dl className="cv-tiles">{FIGURES.map(([k, label]) => (
      <div key={k} className="cv-tile"><dt>{label}</dt><dd className="cv-tile-n">{num(f.total[k])}</dd>
        {c ? <><dd><Arrow way={wayOf(c.lastYear[k], c.now[k])} settled={settled} than="last year" /></dd>
          <dd className="sl-muted">{fewer ? `${num(c.now[k])} against ${num(c.lastYear[k])} last year, for the ${c.shops} with last year's figures` : `${num(c.lastYear[k])} last year`}</dd></> : <dd className="sl-muted">No figures from last year to compare with</dd>}
        {old.length > 1 && <dd><Spark months={old} figure={k} label={`${label} by month, ${old[0].label} to ${old[old.length - 1].label}`} /></dd>}
      </div>
    ))}</dl>
  );
}

/** Months as a table, for anyone who would rather read than look. */
function MonthsTable({ months }: { months: MonthByMonth }) {
  return (
    <details className="cv-more" style={{ marginTop: 16 }}><summary className="sl-link"><span className="cv-when-shut">Show as a table</span><span className="cv-when-open">Hide the table</span></summary>
      <div className="sl-table-wrap"><table className="sl-table sl-table--months">
        <thead><tr><th scope="col">Month</th><th scope="col">Seen on Google</th><th scope="col">Calls</th><th scope="col">Directions</th><th scope="col">Website clicks</th></tr></thead>
        <tbody>{months.months.map((m) => <tr key={m.month}><th scope="row">{m.label}</th><td>{num(m.views)}</td><td>{num(m.calls)}</td><td>{num(m.directions)}</td><td>{num(m.websiteClicks)}</td></tr>)}</tbody>
      </table></div>
    </details>
  );
}

export const adLabel = (n: number, of: number) => (of === 1 ? 'While ads ran' : `While ads ran for ${num(n)} of ${num(of)} shops`);

function Trends({ months }: { months: MonthByMonth | 'failed' | null }) {
  const [figure, setFigure] = useState<(typeof FIGURES)[number][0]>('views');
  const Shell = ({ children }: { children: React.ReactNode }) => <section className="sl-section"><h2 className="sl-h2">Month by month</h2>{children}</section>;
  if (months === null) return Shell({ children: <p className="sl-p sl-muted" style={{ marginTop: 8 }}>Loading the months…</p> });
  if (months === 'failed') return Shell({ children: <p className="sl-p sl-muted" style={{ marginTop: 8 }}>This could not be loaded just now. Refresh the page to try again.</p> });
  if (!months.months.length) return Shell({ children: <p className="sl-p sl-muted" style={{ marginTop: 8 }}>{months.connected ? 'We do not hold twelve whole months for any connected shop yet, so there is no chart to draw.' : 'No shop is connected yet. This fills when the first one is.'}</p> });
  const old = [...months.months].reverse(), name = FIGURES.find(([k]) => k === figure)![1], across = acrossShops(months.shops, months.connected);
  const last = old.filter((m) => m.lastYear).length;
  return Shell({ children: <>
    <p className="sl-p sl-muted" style={{ marginTop: 8 }}>The latest {old.length} whole months, {across}, the same shops in every month.{leftOut(months.shops, months.connected, 'these months')}{months.firstJoined ? (months.firstJoined > `${months.months[0].month}-31` ? ` The first of them joined on ${day(months.firstJoined, true)}, so every month here is from before that.` : ' Months from before a shop joined are included.') : ''}</p>
    <div className="cv-trends">
      <div className="cv-pick" role="group" aria-label="Which figure to show">{FIGURES.map(([k, label]) => (
        <button key={k} type="button" className="cv-step" aria-pressed={k === figure} onClick={() => setFigure(k)}><span className="sl-strong">{label}</span><Spark months={old} figure={k} label={`${label}, the shape by month`} /></button>
      ))}</div>
      <div>
        <TrendChart key={figure} months={old} figure={figure} name={name} today={months.today} joins={months.joins} across={across} bands={months.ads.map((b) => ({ ...b, label: adLabel(b.shops, months.shops) }))} />
        {smallNumbers(old.map((m) => valueOf(m, figure))) && <p className="sl-p sl-muted" style={{ marginTop: 8 }}>These are small numbers: one busy week can move the line.</p>}
        <p className="sl-p sl-muted" style={{ marginTop: 8 }}>{last === 0 ? 'We do not hold last year in full for all of these shops yet, so there is no dashed line.' : last < old.length ? `Last year is drawn for the ${last} ${last === 1 ? 'month' : 'months'} where we hold it in full for all of these shops.` : ''} {months.ads.length ? 'The shading shows when ads ran. It does not show what they did.' : 'No ad dates have been entered for these shops. Once they are, the time the ads ran is shaded here.'} <a className="sl-link" href="#ads">How to add ad dates</a></p>
      </div>
    </div>
    <MonthsTable months={months} />
    <p className="sl-p sl-muted" style={{ marginTop: 12 }}>These are Google&apos;s own figures for each listing, added up. They show what happened, not what caused it. When another shop connects, its past months are added too. The totals then step up because there are more shops, not because of growth.</p>
  </> });
}

function Call({ c }: { c: CallEntry }) {
  return <li className="cv-item"><Icon kind={c.group} /><div><span className="sl-strong">{c.name}{c.town ? `, ${c.town}` : ''}</span>{c.rep ? <span className="sl-muted"> (rep: {c.rep})</span> : null}<br />{c.reasons.join('. ')}.{c.say ? <><br />{c.say}</> : null}</div></li>;
}

/** The five things worth a glance. Everything else that happened is in the list, on tap. */
const GLANCE: Array<[EventKind, string, string]> = [['link_made', 'Links made', 'Link made'], ['opened', 'Links opened', 'Link opened'], ['connected', 'Connected', 'Connected'], ['first_score', 'First scores', 'First score'], ['listing', 'Listings changed', 'Listing changed']];

export function WeekShort({ week }: { week: Week }) {
  return (
    <section className="sl-section">
      <h2 className="sl-h2">What happened this week</h2>
      <p className="sl-p sl-muted" style={{ marginTop: 8 }}>Shops, in the last seven days.{week.partial ? ' Some of this could not be read just now, so it may not be everything.' : ''}</p>
      {/* Nothing is a nought when something could not be read: it might be untrue. */}
      <ul className="cv-week">{GLANCE.map(([kind, many, one]) => { const n = week.counts[kind] ?? 0; return <li key={kind} className={n ? '' : 'cv-week-none'}><Icon kind={kind} /><b>{n || !week.partial ? num(n) : 'n/a'}</b><span>{n === 1 ? one : many}</span></li>; })}</ul>
      {week.days.length > 0 && <details className="cv-more" style={{ marginTop: 12 }}><summary className="sl-link"><span className="cv-when-shut">Show which shops</span><span className="cv-when-open">Hide the list</span></summary>
        {week.days.map((d) => <div key={d.date} style={{ marginTop: 16 }}><h3 className="sl-h3">{d.label}</h3><ul className="sl-list">{d.lines.map((l) => <li key={l.text} className="cv-item"><Icon kind={l.kind} /><div><Line line={l} /></div></li>)}</ul></div>)}
      </details>}
      {week.days.length === 0 && !week.partial && <p className="sl-p" style={{ marginTop: 12 }}>{week.last ? <>Nothing new. The last thing was on {week.last.label}: <Line line={week.last.line} />.</> : 'Nothing new in the last 30 days.'}</p>}
    </section>
  );
}

const ADS_EMAIL = 'hello@stellarlocal.co.uk';
const ADS_MAIL = `mailto:${ADS_EMAIL}?subject=${encodeURIComponent('Ad dates for a shop')}&body=${encodeURIComponent('Shop:\nAds started:\nAds ended (leave empty if still running):\nTotal spent, in pounds (optional):\n')}`;

/** Where ad dates and spend come from today. Nothing can be typed in here: we enter them (app/admin/pilot). */
export function Ads({ shops }: { shops: ConsoleShop[] }) {
  const list = shops.filter((s) => s.participating && (s.adStartDate || s.adSpend));
  return (
    <section className="sl-section" id="ads">
      <h2 className="sl-h2">Ad dates and spend</h2>
      <p className="sl-p" style={{ marginTop: 8 }}>You cannot type these in here yet. Send us the shop, the day its ads started, the day they ended and the total spent, and we will add them. The time the ads ran is then shaded on the charts.</p>
      <p style={{ marginTop: 16 }}><a className="sl-btn" href={ADS_MAIL}>Email us ad dates and spend</a></p>
      <p className="sl-p sl-muted" style={{ marginTop: 8 }}>This opens an email to {ADS_EMAIL} with the four questions filled in. Shops never see what was spent.</p>
      {list.length === 0 ? <p className="sl-p" style={{ marginTop: 16 }}>No ad dates have been added for any connected shop.</p> : (
        <div className="sl-table-wrap"><table className="sl-table">
          <thead><tr><th scope="col">Shop</th><th scope="col">Ads started</th><th scope="col">Ads ended</th><th scope="col">Spent</th></tr></thead>
          <tbody>{list.map((s) => <tr key={s.retailerId}><th scope="row">{s.name}</th><td>{s.adStartDate ? day(s.adStartDate, true) : 'Not added'}</td><td>{s.adEndDate ? day(s.adEndDate, true) : 'No end date'}</td><td>{s.adSpend || 'Not added'}</td></tr>)}</tbody>
        </table></div>
      )}
    </section>
  );
}

export default function Overview({ data, months }: { data: ConsoleData; /** null: still loading. 'failed': could not be read. */ months: MonthByMonth | 'failed' | null }) {
  const f = data.starting;
  const connected = data.shops.filter((s) => s.participating).length;
  const noLink = data.linksKnown ? data.shops.filter((s) => !s.linkMade && !s.participating).length : 0;
  const note = f && startNote(f);
  return (
    <>
      <Dots data={data} />

      <section className="sl-section">
        <h2 className="sl-h2">{note ? 'Where these shops started' : 'The latest four weeks'}</h2>
        {!f && <p className="sl-p sl-muted" style={{ marginTop: 8 }}>{noTotal(data.figuresUnread, connected)}</p>}
        {f && <>
          {note && <p className="sl-p sl-strong" style={{ marginTop: 8 }}>{note}</p>}
          <p className="sl-p sl-muted" style={{ marginTop: 8 }}>{day(f.from)} to {day(f.to, true)}, {acrossShops(f.shops, f.connected)}{f.compared ? `, against the same four weeks last year (${day(f.lastYearFrom)} to ${day(f.lastYearTo, true)})` : ''}.{leftOut(f.shops, f.connected, 'these weeks', f.unread)}</p>
          <Tiles f={f} months={months && months !== 'failed' ? months : null} />
          <p className="sl-p sl-muted" style={{ marginTop: 12 }}>These are Google&apos;s own figures for each listing, added up. They show what happened, not what caused it.</p>
        </>}
      </section>

      <Trends months={months} />

      <Ads shops={data.shops} />

      <section className="sl-section">
        <h2 className="sl-h2">Who needs a call</h2>
        {data.needsCall.length === 0 && data.linksKnown && <p className="sl-p" style={{ marginTop: 8 }}>Nobody right now.</p>}
        {GROUPS.map(([group, heading]) => { const list = data.needsCall.filter((c) => c.group === group); return list.length === 0 ? null : (
          <div key={group} style={{ marginTop: 16 }}>
            <h3 className="sl-h3">{heading}{list.length > FIRST ? ` (${num(list.length)})` : ''}</h3>
            <ul className="sl-list">{list.slice(0, FIRST).map((c) => <Call key={c.retailerId} c={c} />)}</ul>
            {list.length > FIRST && <More count={list.length - FIRST}><ul className="sl-list">{list.slice(FIRST).map((c) => <Call key={c.retailerId} c={c} />)}</ul></More>}
          </div>
        ); })}
        {!data.linksKnown && <p className="sl-p sl-muted" style={{ marginTop: 16 }}>The links could not be read just now, so shops that have not joined may be missing here. Refresh the page to try again.</p>}
        {noLink > 0 && <p className="sl-p sl-muted" style={{ marginTop: 16 }}>{num(noLink)} {noLink === 1 ? 'shop has' : 'shops have'} no link yet.</p>}
      </section>

      <WeekShort week={data.week} />
    </>
  );
}
