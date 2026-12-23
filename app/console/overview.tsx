/**
 * The top of the console's Shops tab: how far the shops have got, who to ring, what
 * happened this week, and where the connected shops started. Presentation only.
 * An empty section is left out, or says in one line when it will fill.
 */
import type { ConsoleData } from '@/lib/console-data';
import type { CallEntry } from '@/lib/console-extra';
import type { FourWeeks, MonthByMonth, Sums } from '@/lib/console-figures';
import type { WeekLine } from '@/lib/console-rollout';

const num = (n: number) => n.toLocaleString('en-GB');
const day = (d: string, year = false) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });
const FIGURES: Array<[keyof Sums, string]> = [['views', 'Times seen on Google'], ['calls', 'Calls'], ['directions', 'Direction requests'], ['websiteClicks', 'Website clicks']];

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

/** Why there is no four-week total, when some figures could not be read. If the rest have gaps, that is said too: a refresh would not mend it. */
export function noTotal(unread: number, connected: number): string {
  const gaps = connected - unread;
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

export default function Overview({ data, months }: { data: ConsoleData; /** null: still loading. 'failed': could not be read. */ months: MonthByMonth | 'failed' | null }) {
  const f = data.starting;
  const connected = data.shops.filter((s) => s.participating).length;
  const noLink = data.linksKnown ? data.shops.filter((s) => !s.linkMade && !s.participating).length : 0;
  const note = f && startNote(f);
  return (
    <>
      <section className="sl-section">
        <h2 className="sl-h2">How far the shops have got</h2>
        <dl className="sl-steps">{data.rollout.map((s) => (
          <div key={s.key} className="sl-stat"><dt className="sl-p">{s.label}</dt><dd className="sl-stat-n">{s.count === null ? 'n/a' : num(s.count)}</dd>{s.note && <dd className="sl-p sl-muted" style={{ margin: 0 }}>{s.note}</dd>}</div>
        ))}</dl>
      </section>

      <section className="sl-section">
        <h2 className="sl-h2">Who needs a call</h2>
        {data.needsCall.length === 0 && data.linksKnown && <p className="sl-p" style={{ marginTop: 8 }}>Nobody right now.</p>}
        {GROUPS.map(([group, heading]) => { const list = data.needsCall.filter((c) => c.group === group); return list.length === 0 ? null : (
          <div key={group} style={{ marginTop: 16 }}>
            <h3 className="sl-h3">{heading}</h3>
            <ul className="sl-list">{list.map((c) => (
              <li key={c.retailerId}><span className="sl-strong">{c.name}{c.town ? `, ${c.town}` : ''}</span>{c.rep ? <span className="sl-muted"> (rep: {c.rep})</span> : null}<br />{c.reasons.join('. ')}.{c.say ? <><br />{c.say}</> : null}</li>
            ))}</ul>
          </div>
        ); })}
        {!data.linksKnown && <p className="sl-p sl-muted" style={{ marginTop: 16 }}>The links could not be read just now, so shops that have not joined may be missing here. Refresh the page to try again.</p>}
        {noLink > 0 && <p className="sl-p sl-muted" style={{ marginTop: 16 }}>{num(noLink)} {noLink === 1 ? 'shop has' : 'shops have'} no link yet.</p>}
      </section>

      <section className="sl-section">
        <h2 className="sl-h2">What happened this week</h2>
        {data.week.days.map((d) => (
          <div key={d.date} style={{ marginTop: 16 }}><h3 className="sl-h3">{d.label}</h3><ul className="sl-list">{d.lines.map((l) => <li key={l.text}><Line line={l} /></li>)}</ul></div>
        ))}
        {/* Not said when something could not be read: "nothing new" might be untrue. */}
        {data.week.days.length === 0 && !data.week.partial && <p className="sl-p" style={{ marginTop: 8 }}>{data.week.last ? <>Nothing new in the last seven days. The last thing was on {data.week.last.label}: <Line line={data.week.last.line} />.</> : 'Nothing new in the last 30 days.'}</p>}
        {data.week.partial && <p className="sl-p sl-muted" style={{ marginTop: 8 }}>Some of this could not be read just now, so it may not be everything.</p>}
      </section>

      {!f && data.figuresUnread > 0 && (
        <section className="sl-section">
          <h2 className="sl-h2">The latest four weeks</h2>
          <p className="sl-p sl-muted" style={{ marginTop: 8 }}>{noTotal(data.figuresUnread, connected)}</p>
        </section>
      )}

      {f && (
        <section className="sl-section">
          <h2 className="sl-h2">{note ? 'Where these shops started' : 'The latest four weeks'}</h2>
          {note && <p className="sl-p sl-strong" style={{ marginTop: 8 }}>{note}</p>}
          <p className="sl-p sl-muted" style={{ marginTop: 8 }}>{day(f.from)} to {day(f.to, true)}, {acrossShops(f.shops, f.connected)}{f.compared ? `, against the same four weeks last year (${day(f.lastYearFrom)} to ${day(f.lastYearTo, true)})` : ''}.{leftOut(f.shops, f.connected, 'these weeks', f.unread)}</p>
          <div className="sl-table-wrap"><table className="sl-table">
            <thead><tr><th scope="col"></th><th scope="col">This year</th>{f.compared && f.compared.shops < f.shops && <th scope="col">This year, the {f.compared.shops} with last year&apos;s figures</th>}{f.compared && <th scope="col">Last year{f.compared.shops < f.shops ? `, the same ${f.compared.shops}` : ''}</th>}</tr></thead>
            <tbody>{FIGURES.map(([k, label]) => <tr key={k}><th scope="row">{label}</th><td className="sl-strong">{num(f.total[k])}</td>{f.compared && f.compared.shops < f.shops && <td>{num(f.compared.now[k])}</td>}{f.compared && <td>{num(f.compared.lastYear[k])}</td>}</tr>)}</tbody>
          </table></div>
          <p className="sl-p sl-muted" style={{ marginTop: 12 }}>These are Google&apos;s own figures for each listing, added up. They show what happened, not what caused it.</p>
        </section>
      )}

      {months === 'failed' && <section className="sl-section"><h2 className="sl-h2">Month by month</h2><p className="sl-p sl-muted" style={{ marginTop: 8 }}>This could not be loaded just now. Refresh the page to try again.</p></section>}
      {months && months !== 'failed' && months.months.length > 0 && (
        <section className="sl-section">
          <h2 className="sl-h2">Month by month</h2>
          <p className="sl-p sl-muted" style={{ marginTop: 8 }}>The latest 12 whole months, {acrossShops(months.shops, months.connected)}, the same shops in every row.{leftOut(months.shops, months.connected, 'these months')}{months.firstJoined ? (months.firstJoined > `${months.months[0].month}-31` ? ` The first of them joined on ${day(months.firstJoined, true)}, so every month here is from before that.` : ' Months from before a shop joined are included.') : ''}</p>
          <div className="sl-table-wrap"><table className="sl-table sl-table--months">
            <thead><tr><th scope="col">Month</th><th scope="col">Seen on Google</th><th scope="col">Calls</th><th scope="col">Directions</th><th scope="col">Website clicks</th></tr></thead>
            <tbody>{months.months.map((m) => <tr key={m.month}><th scope="row">{m.label}</th><td>{num(m.views)}</td><td>{num(m.calls)}</td><td>{num(m.directions)}</td><td>{num(m.websiteClicks)}</td></tr>)}</tbody>
          </table></div>
          <p className="sl-p sl-muted" style={{ marginTop: 12 }}>When another shop connects, its past months are added too. The totals then step up because there are more shops, not because of growth.</p>
        </section>
      )}
    </>
  );
}
