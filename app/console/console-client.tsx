'use client';
/**
 * The Tarkett console, in the Stellar design. Read only for Tarkett users, except
 * adding a campaign (CAMPAIGNS=on). Sign-in by an emailed link; every load is logged
 * (console_views). Contact details, review text, anything about shops' customers,
 * review-request data and Google logins are never in the data this page receives.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Page, Header, Footer, Btn, Eyebrow, EndMark } from '@/components/stellar/ui';
import Overview from './overview';
import Shops from './shops';
import { Arrow, ChangeBar } from './charts';
import { movedEnough } from '@/lib/year-on-year';
import { consoleTabs, PATHS, type View } from '@/lib/console-tabs';

const STATE: Record<string, string> = { live: 'Live', connected_not_live: 'Connected, not live', invited: 'Invited', invite_expired: 'Link expired', not_invited: 'Not invited', unknown: 'Not known' };
const pct = (n: number | null | undefined) => (n === null || n === undefined ? 'n/a' : `${n > 0 ? '+' : ''}${n}%`);
const num = (n: number | null | undefined) => (n === null || n === undefined ? 'n/a' : n.toLocaleString('en-GB'));

function Shell({ view, viewer, onLogout, onView, children }: { view?: View; viewer?: string | null; onLogout?: () => void; onView?: (v: View, e: React.MouseEvent) => void; children: React.ReactNode }) {
  const nav = view ? ([['Shops', 'console'], ['Monthly summary', 'summary'], ['League', 'league']] as Array<[string, View]>).map(([label, v]) => ({
    label, href: PATHS[v], current: view === v,
    onClick: (e: React.MouseEvent) => onView?.(v, e),
  })) : undefined;
  // Light unless this person has chosen dark here before. The device's own setting is not followed.
  const [theme, setTheme] = useState('light');
  useEffect(() => { try { if (localStorage.getItem(THEME) === 'dark') setTheme('dark'); } catch { /* no storage: light */ } }, []);
  useEffect(() => { document.documentElement.dataset.console = theme; return () => { delete document.documentElement.dataset.console; }; }, [theme]);
  const choose = (t: string) => { setTheme(t); try { localStorage.setItem(THEME, t); } catch { /* it lasts until the page is closed */ } };
  return (
    <div className="sl-console"><Page header={<Header logoVariant="endorsed" nav={nav} />} footer={<Footer links={[{ label: 'Privacy', href: '/privacy' }]} note={viewer ? `Signed in as ${viewer}` : undefined} />}>
      <div className="cv-theme" role="group" aria-label="Page colours">{[['light', 'Light'], ['dark', 'Dark']].map(([t, label]) => <button key={t} type="button" aria-pressed={theme === t} onClick={() => choose(t)}>{label}</button>)}</div>
      {children}
      {onLogout && <p style={{ marginTop: 24 }}><button type="button" className="sl-link" onClick={onLogout}>Sign out</button></p>}
    </Page></div>
  );
}

const THEME = 'stellar-console-colours';

type SortKey = 'name' | 'region' | 'rep' | 'state' | 'start' | 'now' | 'move' | 'rating' | 'actions';

export default function ConsoleClient({ view: firstView }: { view: View }) {
  const [view, setView] = useState<View>(firstView);
  const [data, setData] = useState<any>(null);
  const [months, setMonths] = useState<any>(null);
  const [needLogin, setNeedLogin] = useState(false);
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState('');
  const [problem, setProblem] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'name', dir: 1 });
  const [repFilter, setRepFilter] = useState('');
  const [camp, setCamp] = useState({ name: '', regions: '', startDate: '', endDate: '', spend: '' });
  const [campMsg, setCampMsg] = useState('');
  const [brief, setBrief] = useState({ body: '', regions: '', postOn: '' });
  const [briefImage, setBriefImage] = useState<{ data: string; name: string } | null>(null);
  const [briefMsg, setBriefMsg] = useState('');
  const [briefBusy, setBriefBusy] = useState(false);

  const [tabs] = useState(() => consoleTabs(firstView, {
    view: setView,
    data: setData,
    // Old figures are never left up when newer ones could not be read.
    problem: (m) => { setProblem(m); if (m) setData(null); },
    signedOut: () => { setData(null); setNeedLogin(true); },
  }));
  useEffect(() => tabs.start(), [tabs]);
  // A year of daily figures is read on its own, so the page never waits for it. Asked again only when the page's own figures are, not on every change of tab.
  const monthsFor = useRef<string | null>(null);
  const loadedFor = view === 'console' ? data?.generatedAt : null;
  useEffect(() => {
    if (!loadedFor || monthsFor.current === loadedFor) return;
    monthsFor.current = loadedFor;
    fetch('/api/console/months').then((r) => (r.ok ? r.json() : 'failed')).catch(() => 'failed').then((m) => { if (monthsFor.current === loadedFor) setMonths(m); });
  }, [loadedFor]);

  const requestLink = async () => {
    setMsg('');
    const res = await fetch('/api/console/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
    const d = await res.json().catch(() => ({}));
    setMsg(d.message || d.error || 'Something went wrong.');
  };
  const logout = async () => { await fetch('/api/console/logout', { method: 'POST' }); setData(null); setNeedLogin(true); };
  const addCampaign = async () => {
    setCampMsg('');
    const r = await fetch('/api/console/campaigns', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(camp) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setCampMsg(d.error || 'Not saved.'); return; }
    setCamp({ name: '', regions: '', startDate: '', endDate: '', spend: '' }); setCampMsg('Saved.'); tabs.load();
  };

  const sendBrief = async () => {
    setBriefMsg(''); setBriefBusy(true);
    try {
      const r = await fetch('/api/console/briefs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...brief, image: briefImage }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setBriefMsg(d.error || 'Not sent.'); return; }
      setBrief({ body: '', regions: '', postOn: '' }); setBriefImage(null);
      setBriefMsg(`Sent to ${d.saved.shops} ${d.saved.shops === 1 ? 'shop' : 'shops'}. Each one waits for the shop to approve it.`); tabs.load();
    } finally { setBriefBusy(false); }
  };
  const pickImage = (f: File | undefined) => {
    setBriefImage(null); if (!f) return;
    f.arrayBuffer().then((b) => { let bin = ''; const u = new Uint8Array(b); for (let i = 0; i < u.length; i++) bin += String.fromCharCode(u[i]); setBriefImage({ data: btoa(bin), name: f.name }); });
  };

  const shops = useMemo(() => {
    if (!data) return [];
    const val = (s: any): any => ({ name: s.name, region: s.region || '', rep: s.rep || '', state: STATE[s.pilotState] || s.pilotState, start: s.scoreAtActivation ?? -1, now: s.latestScore ?? -1, move: s.scoreMovement ?? -999, rating: s.rating ?? -1, actions: s.actionsChange ?? -999 } as any)[sort.key];
    return [...data.shops].filter((s: any) => !repFilter || (s.rep || 'No rep') === repFilter).sort((a: any, b: any) => { const x = val(a), y = val(b); return (typeof x === 'string' ? x.localeCompare(y) : x - y) * sort.dir; });
  }, [data, sort, repFilter]);
  const repNames = useMemo(() => Array.from(new Set((data?.shops || []).map((s: any) => s.rep || 'No rep'))).sort() as string[], [data]);

  if (needLogin) return (
    <Shell>
      <section className="sl-section sl-narrow sl-stack-lg" style={{ paddingLeft: 0 }}>
        <h1 className="sl-h1">Stellar Local console</h1>
        <p className="sl-lead">For named people at Tarkett. Enter your work email and we will send you a sign-in link.</p>
        <label className="sl-field" style={{ maxWidth: 420 }}><span className="sl-label">Work email</span>
          <input className="sl-input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <Btn onClick={requestLink} blockPhone>Email me a link</Btn>
        {msg && <p role="status" className="sl-p">{msg}</p>}
      </section>
    </Shell>
  );
  if (problem) return (
    <Shell view={view} onLogout={logout} onView={tabs.click}>
      <section className="sl-section sl-stack-lg">
        <p role="alert" className="sl-p">{problem}</p>
        <Btn onClick={() => { tabs.load(); }}>Try again</Btn>
      </section>
    </Shell>
  );
  if (!data) return <Shell><section className="sl-section"><p className="sl-p sl-muted" aria-live="polite">One moment…</p></section></Shell>;

  const s = data.summary;
  const unread: number = data.figuresUnread, connected = data.shops.filter((x: any) => x.participating).length;
  const notRanked = unread > 0 && unread === connected ? 'Google\'s figures could not be read just now, so no shop can be ranked. Refresh the page to try again.' : `No shop can be ranked yet: each needs four full weeks since joining, and figures from the same weeks last year.${data.league.earliest ? ` The earliest is ${new Date(`${data.league.earliest}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.` : ''}${unread > 0 ? ` The figures for ${unread} ${unread === 1 ? 'shop' : 'shops'} could not be read just now.` : ''}`;
  const th = (label: string, key: SortKey) => (
    <th scope="col" aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="sl-th-btn" onClick={() => setSort({ key, dir: sort.key === key ? (sort.dir === 1 ? -1 : 1) : (key === 'name' || key === 'region' || key === 'rep' || key === 'state' ? 1 : -1) })}>{label}{sort.key === key ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''}</button>
    </th>
  );

  if (view === 'summary') return (
    <Shell view={view} viewer={data.viewer} onLogout={logout} onView={tabs.click}>
      <section className="sl-section">
        <Eyebrow>Monthly summary</Eyebrow>
        <h1 className="sl-h1" style={{ marginTop: 12 }}>The network in {s.monthLabel}</h1>
        <p className="sl-p sl-muted" style={{ marginTop: 8 }}>Updated {new Date(data.generatedAt).toLocaleString('en-GB')}</p>
        <dl className="sl-cols3" style={{ marginTop: 24 }}>
          {[[s.shops.live, `shops live, of ${s.shops.total}`], [s.shops.liveQuiet, 'of those, with nothing switched on'], [s.shops.connectedNotLive, 'connected, not live yet'], [s.shops.invited, 'invited, not connected'], [s.shops.notInvited, 'not invited yet']].map(([n, l]: any) => (
            <div key={l} className="sl-stat"><dd className="sl-stat-n">{num(n)}</dd><dt className="sl-p">{l}</dt></div>
          ))}
        </dl>
        <p className="sl-p sl-muted" style={{ marginTop: 16 }}>A shop is live when it is connected to the right listing, Google has verified that listing, and our access to it works.</p>
      </section>
      <section className="sl-section">
        <h2 className="sl-h2">What customers did, across the connected shops</h2>
        <p className="sl-p sl-muted" style={{ marginTop: 8 }}>{s.totals.note}</p>
        {s.totals.lines.length > 0 && <>
          <dl className="cv-tiles">{s.totals.lines.map((l: any) => (
            <div key={l.label} className="cv-tile"><dt>{l.label}</dt><dd className="cv-tile-n">{num(l.thisMonth)}</dd>
              {l.before === null ? <dd className="sl-muted">Nothing to compare with yet</dd> : <><dd><Arrow way={l.change === null ? 'few' : Math.abs(l.change) < 5 || !movedEnough(l.before, l.sameShopsThisMonth) ? 'level' : l.change > 0 ? 'up' : 'down'} settled={s.totals.settled} than={s.totals.basis === 'last_year' ? 'last year' : 'the month before'} /></dd>
                <dd className="sl-muted">{s.totals.shopsCompared < s.totals.shopsCounted ? `${num(l.sameShopsThisMonth)} against ${num(l.before)} in ${s.totals.beforeLabel}, for the ${s.totals.shopsCompared} with both` : `${num(l.before)} in ${s.totals.beforeLabel}`}</dd></>}
            </div>
          ))}</dl>
          <details className="cv-more" style={{ marginTop: 16 }}><summary className="sl-link"><span className="cv-when-shut">Show as a table</span><span className="cv-when-open">Hide the table</span></summary>
          <div className="sl-table-wrap"><table className="sl-table">
            <thead><tr><th scope="col"></th><th scope="col">{s.totals.shopsCounted} shop{s.totals.shopsCounted === 1 ? '' : 's'}, {s.monthLabel}</th><th scope="col">Shops with both months</th><th scope="col">{s.totals.basis === 'last_year' ? `Same shops, ${s.totals.beforeLabel}` : 'The month before'}</th><th scope="col">Change per day</th></tr></thead>
            <tbody>{s.totals.lines.map((l: any) => <tr key={l.label}><th scope="row">{l.label}</th><td className="sl-strong">{num(l.thisMonth)}</td><td>{num(l.sameShopsThisMonth)}</td><td>{num(l.before)}</td><td>{pct(l.change)}</td></tr>)}</tbody>
          </table></div>
          </details>
        </>}
        <p className="sl-p sl-muted" style={{ marginTop: 12 }}>These are Google&apos;s own figures for each listing, added up. They show what happened, not what caused it.</p>
      </section>
      {(s.reviews.rating !== null || s.reviews.shareAnswered !== null) && <section className="sl-section">
        <h2 className="sl-h2">Reviews, across the network</h2>
        <p className="sl-p sl-muted" style={{ marginTop: 8 }}>{s.reviews.note}</p>
        {s.reviews.rating !== null && <p className="sl-lead" style={{ marginTop: 12 }}>{s.reviews.rating.toFixed(1)} out of 5: the network rating, from {num(s.reviews.totalReviews)} reviews across {s.reviews.ratedShops} shops.</p>}
        {s.reviews.shareAnswered !== null && <p className="sl-p" style={{ marginTop: 8 }}>{s.reviews.shareAnswered}% of reviews have a reply from the shop.</p>}
        <p className="sl-p sl-muted" style={{ marginTop: 12 }}>Live shops only. Each shop&apos;s own rating is in the Shops table. No review text is shown.</p>
      </section>}
      {data.reviewRequests && (
        <section className="sl-section">
          <h2 className="sl-h2">Review requests, across the network</h2>
          <p className="sl-lead" style={{ marginTop: 12 }}>{num(data.reviewRequests.asked)} customers asked by {data.reviewRequests.shops} shops, in {data.reviewRequests.sends} sends. The review page was opened {num(data.reviewRequests.opened)} times. In the 14 days after each send, {num(data.reviewRequests.newReviews)} new reviews arrived on Google, against about {Math.round(data.reviewRequests.usual)} usually.</p>
          <p className="sl-p sl-muted" style={{ marginTop: 12 }}>The last 180 days, finished sends only, shown from 3 shops up. Counts only: no customer is named or counted. Google does not say who wrote a review, so no review is credited to an ask, and some email systems open links to check them.</p>
        </section>
      )}
      {data.league.ranked.length === 0 ? <section className="sl-section"><h2 className="sl-h2">Most improved</h2><p className="sl-p" style={{ marginTop: 8 }}>{notRanked}</p></section> : (
      <section className="sl-section sl-split sl-split--even" style={{ display: 'grid' }}>
        <div>
          <h2 className="sl-h2">Against the same weeks last year</h2>
          <p className="sl-p sl-muted" style={{ marginTop: 8 }}>Customer actions (calls, website clicks, direction requests) in the latest four weeks, against each shop&apos;s own figures for the same four weeks a year ago.</p>
          <ul className="sl-list" style={{ marginTop: 12 }}>{[['Rising', s.improvement.rising], ['Steady', s.improvement.steady], ['Falling', s.improvement.falling], ['Too early, or no figures from last year', s.improvement.tooEarly], ...(s.improvement.unread ? [['Figures could not be read just now', s.improvement.unread]] : [])].map(([l, n]: any) => <li key={l} className="sl-row" style={{ justifyContent: 'space-between' }}><span>{l}</span><span className="sl-strong">{n} shop{n === 1 ? '' : 's'}</span></li>)}</ul>
          {s.improvement.medianActionsChange !== null && <p className="sl-p" style={{ marginTop: 8 }}>The middle shop is at <strong>{pct(s.improvement.medianActionsChange)}</strong>.</p>}
        </div>
        <div>
          <h2 className="sl-h2">Most improved</h2>
          <ol className="sl-list" style={{ marginTop: 12 }}>{s.topMovers.map((m: any, i: number) => <li key={i} className="sl-row" style={{ justifyContent: 'space-between' }}><span>{i + 1}. {m.name}{m.town ? `, ${m.town}` : ''}</span><span className="sl-strong">{m.band} ({pct(m.actionsChange)})</span></li>)}</ol>
        </div>
      </section>
      )}
      {s.ads.shops.length > 0 && <section className="sl-section">
        <h2 className="sl-h2">Change alongside your ads</h2>
          <div className="sl-table-wrap"><table className="sl-table">
            <thead><tr><th scope="col">Shop</th><th scope="col">Ads from</th><th scope="col">Spend</th><th scope="col">Alongside the ads</th></tr></thead>
            <tbody>{s.ads.shops.map((a: any, i: number) => <tr key={i}><th scope="row">{a.name}{a.town ? `, ${a.town}` : ''}</th><td>{a.from}</td><td>{a.spend || 'n/a'}</td><td><strong>{a.label}</strong><br /><span className="sl-muted">{a.detail}</span></td></tr>)}</tbody>
          </table></div>
        <p className="sl-p sl-muted" style={{ marginTop: 12 }}>The four weeks after the ads started against the same four weeks last year (or the four weeks before, where a row says the listing has nothing from last year), set against shops with no ads measured the same way. It shows what changed, not what caused it.</p>
      </section>}
      <section className="sl-section">
        <h2 className="sl-h2">Shops with a link, not live yet: {data.linksKnown ? s.notLive.total : 'n/a'}</h2>
        {s.notLive.total > 0 && <ul className="sl-list" style={{ marginTop: 12 }}>{s.notLive.byReason.map((r: any) => <li key={r.label} className="sl-row" style={{ justifyContent: 'space-between' }}><span>{r.label}</span><span className="sl-strong">{r.count}</span></li>)}</ul>}
        {!data.linksKnown && <p className="sl-p sl-muted" style={{ marginTop: 12 }}>The links could not be read just now, so shops that have not joined cannot be counted.{s.notLive.total > 0 ? ' These are only the ones we know about.' : ''}</p>}
        <p className="sl-p sl-muted" style={{ marginTop: 16 }}>Contact details, review text, anything about shops&apos; customers, review-request lists and Google logins are never shown in this console.</p>
        <EndMark />
      </section>
    </Shell>
  );

  if (view === 'league') return (
    <Shell view={view} viewer={data.viewer} onLogout={logout} onView={tabs.click}>
      <section className="sl-section">
        <Eyebrow>League</Eyebrow>
        <h1 className="sl-h1" style={{ marginTop: 12 }}>Most improved on last year</h1>
        <p className="sl-p sl-muted" style={{ marginTop: 12 }}>Customer actions (calls, website clicks and direction requests) over the latest four weeks, against the same four weeks a year ago, so the time of year is not counted as a change. Bigger shops do not win by being bigger. This shows change, not what caused it.</p>
        {data.league.ranked.length === 0 ? <p className="sl-p" style={{ marginTop: 16 }}>{notRanked}</p> : (
          <div className="sl-table-wrap"><table className="sl-table">
            <thead><tr><th scope="col">#</th><th scope="col">Shop</th><th scope="col">Town</th><th scope="col">Improvement</th><th scope="col">Customer actions</th><th scope="col">Views</th></tr></thead>
            <tbody>{data.league.ranked.map((e: any) => <tr key={e.retailerId}><td>{e.rank}</td><th scope="row">{e.name}</th><td>{e.town || ''}</td><td className="sl-strong">{e.band}</td><td>{pct(e.actionsChange)}{e.actionsChange !== null && <ChangeBar change={e.actionsChange} most={Math.max(...data.league.ranked.map((x: any) => Math.abs(x.actionsChange ?? 0)))} />}</td><td>{pct(e.viewsChange)}</td></tr>)}</tbody>
          </table></div>
        )}
        {data.league.excluded.length > 0 && <><h2 className="sl-h3" style={{ marginTop: 24 }}>Not ranked yet</h2><ul className="sl-list">{data.league.excluded.map((e: any) => <li key={e.retailerId}>{e.name}: {e.reason}</li>)}</ul></>}
        {data.scoreLeague && (
          <div style={{ marginTop: 56 }}>
            <h2 className="sl-h2">Score league, {data.scoreLeague.monthLabel}</h2>
            <p className="sl-p sl-muted" style={{ marginTop: 12 }}>Live shops only, by their latest connected score out of 100. A shop on a listing waiting for a check is left out, and the June public-data score is never counted. Shops never see the league.</p>
            {data.scoreLeague.rows.length === 0 ? <p className="sl-p" style={{ marginTop: 16 }}>No live shop has a score yet.</p> : (
              <div className="sl-table-wrap"><table className="sl-table">
                <thead><tr><th scope="col">#</th><th scope="col">Shop</th><th scope="col">Town</th><th scope="col">Score</th><th scope="col">{data.scoreLeague.lastMonthLabel}</th><th scope="col">Movement</th></tr></thead>
                <tbody>{data.scoreLeague.rows.map((r: any) => <tr key={r.retailerId}><td>{r.tied ? `=${r.position}` : r.position}</td><th scope="row">{r.name}</th><td>{r.town || ''}</td><td className="sl-strong">{r.score}</td><td>{r.lastScore ?? 'n/a'}</td><td>{r.movement === null ? 'new' : r.movement > 0 ? `up ${r.movement}` : r.movement < 0 ? `down ${-r.movement}` : 'same'}</td></tr>)}</tbody>
              </table></div>
            )}
          </div>
        )}
        <EndMark />
      </section>
    </Shell>
  );

  const trend = data.trend.filter((t: any) => t.average !== null);
  const latest = trend[trend.length - 1];
  // Connected shops first, then those with a link, and the rest folded away. A column with nothing in it for any shop is left out.
  const withLink = [...shops.filter((x: any) => x.participating), ...shops.filter((x: any) => !x.participating && x.linkMade)];
  const noLink = shops.filter((x: any) => !x.participating && !x.linkMade);
  const hasRegion = data.shops.some((x: any) => x.region), hasAds = data.shops.some((x: any) => x.adStartDate || x.adSpend);
  return (
    <Shell view={view} viewer={data.viewer} onLogout={logout} onView={tabs.click}>
      <section className="sl-section">
        <Eyebrow>Your shops on Stellar Local</Eyebrow>
        <h1 className="sl-h1" style={{ marginTop: 12 }}>{s.shops.live} live, of {s.shops.total} shops</h1>
        <p className="sl-p sl-muted" style={{ marginTop: 8 }}>Updated {new Date(data.generatedAt).toLocaleString('en-GB')}</p>
        <dl className="sl-cols3" style={{ marginTop: 24 }}>
          <div className="sl-stat"><dd className="sl-stat-n">{latest ? latest.average : 'n/a'}</dd><dt className="sl-p">average score of joined shops{latest ? `, across ${latest.shops}` : ''}</dt></div>
          <div className="sl-stat"><dd className="sl-stat-n">{s.reviews.rating !== null ? s.reviews.rating.toFixed(1) : 'n/a'}</dd><dt className="sl-p">network rating{s.reviews.rating !== null ? `, from ${s.reviews.ratedShops} live ${s.reviews.ratedShops === 1 ? 'shop' : 'shops'}` : ' (no live shop has reviews yet)'}</dt></div>
        </dl>
      </section>

      <Overview data={data} months={months} />

      {trend.length > 0 && <section className="sl-section">
        <h2 className="sl-h2">Score by month</h2>
        <p className="sl-p sl-muted" style={{ marginTop: 8 }}>The average of each joined shop&apos;s latest score, out of 100. Shops join at different times, so the mix changes month to month.{trend.length === 1 ? ' There is one month of scores so far, so there is no movement to show yet.' : ''}</p>
        <div className="sl-table-wrap"><table className="sl-table">
          <thead><tr><th scope="col">Month</th><th scope="col">Shops</th><th scope="col">Average score</th></tr></thead>
          <tbody>{trend.map((t: any) => <tr key={t.month}><th scope="row">{t.label}</th><td>{t.shops}</td><td>{t.average}</td></tr>)}</tbody>
        </table></div>
      </section>}

      <section className="sl-section">
        <h2 className="sl-h2">Every shop</h2>
        <label className="sl-field" style={{ maxWidth: 280, marginTop: 8 }}><span className="sl-label">Rep</span>
          <select className="sl-input" value={repFilter} onChange={(e) => setRepFilter(e.target.value)}>
            <option value="">All reps ({data.shops.length} shops)</option>
            {repNames.map((r) => <option key={r} value={r}>{r} ({data.shops.filter((s: any) => (s.rep || 'No rep') === r).length})</option>)}
          </select>
        </label>
        <Shops shops={shops.filter((x: any) => x.participating)} states={STATE} months={months} />
        <details className="cv-more" style={{ marginTop: 16 }}><summary className="sl-link"><span className="cv-when-shut">Show as a table, with every shop that has a link</span><span className="cv-when-open">Hide the table</span></summary>
        <p className="sl-p sl-muted" style={{ marginTop: 8 }}>Press a column to sort. Scores and figures only for shops that have joined. &ldquo;Actions on last year&rdquo; is calls, website clicks and direction requests in the latest four weeks against the same four weeks last year. It shows what changed, not what caused it.{hasAds ? <> &ldquo;Change alongside the ads&rdquo; compares the four weeks after the ads started with the same four weeks last year, against shops with no ads.</> : null}</p>
        <div className="sl-table-wrap"><table className="sl-table">
          <thead><tr>{th('Shop', 'name')}{hasRegion && th('Region', 'region')}{th('Rep', 'rep')}{th('Status', 'state')}{th('Score at joining', 'start')}{th('Score now', 'now')}{th('Movement', 'move')}{th('Google rating', 'rating')}{th('Actions on last year', 'actions')}<th scope="col">Link first opened</th><th scope="col">Calls, 4 weeks</th><th scope="col">Directions, 4 weeks</th><th scope="col">Website clicks, 4 weeks</th><th scope="col">What we changed, 30 days</th><th scope="col">Posts, 30 days</th><th scope="col">Replies, 30 days</th>{hasAds && <><th scope="col">Ads from</th><th scope="col">Ad spend</th><th scope="col">Change alongside the ads</th></>}</tr></thead>
          <tbody>{withLink.map((x: any) => (
            <tr key={x.retailerId}>
              <th scope="row">{x.name}{x.town ? <span className="sl-muted">, {x.town}</span> : null}</th>
              {hasRegion && <td>{x.region || ''}</td>}<td>{x.rep || ''}</td>
              <td>{STATE[x.pilotState] || x.pilotState}{x.statusNote ? <><br /><span className="sl-muted">{x.statusNote.label}</span></> : null}</td>
              <td>{x.scoreAtActivation ?? ''}</td><td>{x.latestScore ?? ''}</td>
              <td>{x.scoreMovement === null ? '' : `${x.scoreMovement > 0 ? '+' : ''}${x.scoreMovement}`}</td>
              <td>{x.rating === null ? '' : `${x.rating.toFixed(1)} (${x.reviewCount ?? 0})`}</td><td>{x.actionsChange === null ? (x.improvement || '') : pct(x.actionsChange)}</td>
              <td>{x.linkOpenedAt ? new Date(x.linkOpenedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : data.linksKnown ? '' : 'n/a'}</td>
              {(['calls', 'directions', 'websiteClicks'] as const).map((k) => <td key={k}>{x.split ? <>{x.split[k].toLocaleString('en-GB')}{x.split.lastYear ? <><br /><span className="sl-muted">last year {x.split.lastYear[k].toLocaleString('en-GB')}</span></> : null}</> : ''}</td>)}
              <td>{x.changes || ''}</td>
              <td>{x.postsLast30 ?? ''}</td><td>{x.repliesLast30 ?? ''}</td>
              {hasAds && <><td>{x.adStartDate || ''}</td><td>{x.adSpend || ''}</td>
              <td>{x.adChange ? <><strong>{x.adChange.label}</strong><br /><span className="sl-muted">{x.adChange.detail}</span></> : ''}</td></>}
            </tr>
          ))}</tbody>
        </table></div>
        </details>
        {noLink.length > 0 && <details style={{ marginTop: 24 }}>
          <summary className="sl-link" style={{ cursor: 'pointer' }}>{noLink.length} {noLink.length === 1 ? 'shop has' : 'shops have'} {data.linksKnown ? 'no link yet' : 'not joined (their links could not be read just now)'}</summary>
          <div className="sl-table-wrap"><table className="sl-table">
            <thead><tr><th scope="col">Shop</th>{hasRegion && <th scope="col">Region</th>}<th scope="col">Rep</th></tr></thead>
            <tbody>{noLink.map((x: any) => <tr key={x.retailerId}><th scope="row">{x.name}{x.town ? <span className="sl-muted">, {x.town}</span> : null}</th>{hasRegion && <td>{x.region || ''}</td>}<td>{x.rep || ''}</td></tr>)}</tbody>
          </table></div>
        </details>}
      </section>

      {data.campaigns && (
        <section className="sl-section">
          <h2 className="sl-h2">Campaigns</h2>
          <p className="sl-p sl-muted" style={{ marginTop: 8 }}>Google&apos;s figures during each campaign, against the days before it and the same weeks last year.</p>
          {data.campaigns.length === 0 && <p className="sl-p" style={{ marginTop: 12 }}>No campaigns yet.</p>}
          {data.campaigns.map(({ row, result, headline }: any) => (
            <div key={row.id} className="sl-box sl-stack" style={{ marginTop: 16 }}>
              <h3 className="sl-h3">{row.name}: {row.start_date} to {row.end_date}, {row.regions?.length ? row.regions.join(', ') : 'all regions'}</h3>
              {headline && <p className="sl-p sl-strong">{headline}</p>}
              {result.note && <p className="sl-p sl-muted">{result.note}</p>}
              {result.network && <ul className="sl-list">{result.network.lines.map((l: string) => <li key={l}>{l}</li>)}</ul>}
              {result.regions.length > 1 && <details><summary className="sl-link" style={{ cursor: 'pointer' }}>By region</summary>{result.regions.map((g: any) => <div key={g.label} style={{ marginTop: 8 }}><p className="sl-p sl-strong">{g.label} ({g.shops} shops)</p><ul className="sl-list">{g.lines.map((l: string) => <li key={l}>{l}</li>)}</ul></div>)}</details>}
              <p className="sl-p sl-muted">{result.caveat}</p>
            </div>
          ))}
          <div className="sl-stack" style={{ marginTop: 24 }}>
            <h3 className="sl-h3">Add a campaign</h3>
            <div className="sl-row" style={{ alignItems: 'end' }}>
              <label className="sl-field" style={{ margin: 0 }}><span className="sl-label">Name</span><input className="sl-input" value={camp.name} onChange={(e) => setCamp({ ...camp, name: e.target.value })} /></label>
              <label className="sl-field" style={{ margin: 0 }}><span className="sl-label">Regions (empty for all)</span><input className="sl-input" value={camp.regions} onChange={(e) => setCamp({ ...camp, regions: e.target.value })} /></label>
              <label className="sl-field" style={{ margin: 0 }}><span className="sl-label">Starts</span><input className="sl-input" type="date" value={camp.startDate} onChange={(e) => setCamp({ ...camp, startDate: e.target.value })} /></label>
              <label className="sl-field" style={{ margin: 0 }}><span className="sl-label">Ends</span><input className="sl-input" type="date" value={camp.endDate} onChange={(e) => setCamp({ ...camp, endDate: e.target.value })} /></label>
              <label className="sl-field" style={{ margin: 0 }}><span className="sl-label">Spend in pounds (optional)</span><input className="sl-input" value={camp.spend} onChange={(e) => setCamp({ ...camp, spend: e.target.value })} /></label>
              <Btn small onClick={addCampaign}>Add campaign</Btn>
            </div>
            {campMsg && <p role="status" className="sl-p">{campMsg}</p>}
          </div>
        </section>
      )}
      {data.briefs && (
        <section className="sl-section">
          <h2 className="sl-h2">Campaign posts</h2>
          <p className="sl-p sl-muted" style={{ marginTop: 8 }}>Write a post once and every connected shop (or the regions you choose) gets it on its Home page. It waits for each shop to approve it, even shops that let us post without asking, unless the shop itself has said campaign posts may go up without asking. A shop can skip it.</p>
          {data.briefs.length > 0 && (
            <div className="sl-table-wrap"><table className="sl-table">
              <thead><tr><th scope="col">Post</th><th scope="col">Goes up</th><th scope="col">Shops</th><th scope="col">Accepted</th><th scope="col">Declined</th><th scope="col">Not answered yet</th><th scope="col">Ignored</th></tr></thead>
              <tbody>{data.briefs.map((b: any) => (
                <tr key={b.id}><th scope="row" style={{ fontWeight: 400, maxWidth: 360 }}>{b.body.length > 140 ? `${b.body.slice(0, 140)}…` : b.body}<br /><span className="sl-muted">{b.regions?.length ? b.regions.join(', ') : 'All regions'}{b.hasImage ? ', with an image' : ''}. {b.by}</span></th>
                  <td>{new Date(b.postOn).toLocaleDateString('en-GB')}</td><td>{b.result.shops}</td><td className="sl-strong">{b.result.accepted}</td><td>{b.result.declined}</td><td>{b.result.waiting}</td><td>{b.result.ignored}</td></tr>
              ))}</tbody>
            </table></div>
          )}
          <div className="sl-stack" style={{ marginTop: 24 }}>
            <h3 className="sl-h3">Send a campaign post</h3>
            <label className="sl-field"><span className="sl-label">The post, as shops&apos; customers will read it</span><textarea className="sl-input" rows={5} value={brief.body} onChange={(e) => setBrief({ ...brief, body: e.target.value })} /></label>
            <div className="sl-row" style={{ alignItems: 'end' }}>
              <label className="sl-field" style={{ margin: 0 }}><span className="sl-label">Regions (empty for all)</span><input className="sl-input" value={brief.regions} onChange={(e) => setBrief({ ...brief, regions: e.target.value })} /></label>
              <label className="sl-field" style={{ margin: 0 }}><span className="sl-label">Goes up on (optional)</span><input className="sl-input" type="date" value={brief.postOn} onChange={(e) => setBrief({ ...brief, postOn: e.target.value })} /></label>
              <label className="sl-field" style={{ margin: 0 }}><span className="sl-label">Image (optional)</span><input className="sl-input" type="file" accept="image/jpeg,image/png" onChange={(e) => pickImage(e.target.files?.[0])} /></label>
            </div>
            <div><Btn onClick={sendBrief} disabled={briefBusy || !brief.body.trim()}>{briefBusy ? 'Sending…' : 'Send to shops for approval'}</Btn></div>
            {briefMsg && <p role="status" className="sl-p">{briefMsg}</p>}
          </div>
        </section>
      )}
      <p className="sl-p sl-muted" style={{ marginTop: 16 }}>Contact details, review text, anything about shops&apos; customers, review-request lists and Google logins are never shown in this console.</p>
      <EndMark />
    </Shell>
  );
}
