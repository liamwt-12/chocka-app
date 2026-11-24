'use client';
/**
 * The shop's home page, Stellar's presentation. app/dashboard/page.tsx loads /api/dashboard
 * exactly as before; this draws what it returns. Every block here is a feature that exists:
 * the score, posts waiting, replies waiting, how the shop chose to work, the hours prompts,
 * the change log with Undo, and Google's own figures.
 *
 * The floor of tiles takes only the CONNECTED score: audit_score (when the shop connected)
 * and audit_score_after (latest measured). The June public-data score is a different
 * measurement and is shown, alone, only when there is no connected score yet.
 */
import { useTenant } from '@/lib/tenant-context';
import AutomationChoice from '@/components/AutomationChoice';
import PostsToManage from '@/components/PostsToManage';
import ChangesList from '@/components/ChangesList';
import { Page, Header, Footer, Btn, Eyebrow, Notice, RoundIcon, BigScore, Floor, EndMark } from './ui';

export const STELLAR_NAV = (current: 'home' | 'report' | 'settings') => [
  { label: 'Home', href: '/dashboard', current: current === 'home' },
  { label: 'Monthly report', href: '/report', current: current === 'report' },
  { label: 'Settings', href: '/settings', current: current === 'settings' },
];

export function StellarAppPage({ current, children }: { current: 'home' | 'report' | 'settings'; children: React.ReactNode }) {
  const t = useTenant();
  return (
    <Page header={<Header nav={STELLAR_NAV(current)} />}
      footer={<Footer links={[{ label: 'Help', href: `mailto:${t.supportEmail}` }, { label: 'Privacy', href: '/privacy' }, { label: 'Terms', href: '/terms' }]} />}>
      {children}
    </Page>
  );
}

export function StellarHomeLoading({ failed }: { failed?: boolean }) {
  return (
    <StellarAppPage current="home">
      <section className="sl-section">
        {failed
          ? <><h1 className="sl-h1">We could not load your home page</h1><p className="sl-lead" style={{ margin: '12px 0 24px' }}>Nothing is wrong with your listing. Please try again in a minute.</p><Btn href="/dashboard">Try again</Btn></>
          : <p className="sl-p sl-muted" aria-live="polite">One moment…</p>}
      </section>
    </StellarAppPage>
  );
}

const fmt = (n: unknown) => (typeof n === 'number' ? n.toLocaleString('en-GB') : '');

export function StellarHome({ d, live, juneScore }: { d: any; live: { now: number; start: number | null } | null; juneScore: number | null }) {
  const t = useTenant();
  const p = d.profile;
  const g = d.google;
  const figures = g?.metrics && (g.metrics.views + g.metrics.calls + g.metrics.directions + g.metrics.websiteClicks > 0) ? g.metrics : null;

  return (
    <StellarAppPage current="home">
      <div className="sl-split sl-split--rev">
        <section className="sl-section">
          <Eyebrow>Your listing on Google</Eyebrow>
          <h1 className="sl-display">{p?.business_name || d.user?.name}</h1>
          {p?.city ? <p className="sl-p sl-muted" style={{ marginTop: 10 }}>{p.city}</p> : null}
          {d.lostAccess
            ? <p className="sl-status" style={{ marginTop: 20 }}><RoundIcon>!</RoundIcon>Not connected</p>
            : <p className="sl-status" style={{ marginTop: 20 }}><RoundIcon star />Connected to Google</p>}
        </section>

        <section className="sl-section" aria-labelledby="score-h">
          {live ? (
            <>
              <Eyebrow as="h2"><span id="score-h">Your listing now</span></Eyebrow>
              <BigScore n={live.now} size="md" />
              <Floor now={live.now} start={live.start} />
            </>
          ) : juneScore !== null ? (
            <>
              <Eyebrow as="h2"><span id="score-h">Your listing in June</span></Eyebrow>
              <BigScore n={juneScore} size="md" />
              <p className="sl-p sl-muted">From public Google data in June. Your first full score appears once we have read your listing.</p>
            </>
          ) : (
            <>
              <Eyebrow as="h2"><span id="score-h">Your score</span></Eyebrow>
              <p className="sl-p" style={{ marginTop: 12 }}>Your score appears here once we have read your listing.</p>
            </>
          )}
        </section>
      </div>

      {(d.lostAccess || d.connection) && (
        <section className="sl-section sl-stack">
          {d.lostAccess && (
            <Notice tone="error" role="alert" title={d.lostAccess.title}>
              <p className="sl-p">{d.lostAccess.message}</p>
              <p className="sl-p" style={{ margin: '8px 0 16px' }}>{d.lostAccess.nextStep}</p>
              <Btn href="/api/auth/callback/google?action=reconnect">Reconnect Google</Btn>
            </Notice>
          )}
          {d.connection && (
            <Notice title={d.connection.title}>
              <p className="sl-p">{d.connection.message}</p>
              <p className="sl-p" style={{ marginTop: 8 }}>{d.connection.nextStep}</p>
            </Notice>
          )}
        </section>
      )}

      {d.postsToManage?.length > 0 && <section className="sl-section"><PostsToManage posts={d.postsToManage} cardStyle={{}} /></section>}

      {d.pendingReplies?.length > 0 && (
        <section className="sl-section sl-stack" aria-labelledby="replies-h">
          <p className="sl-eyebrow">Waiting for you</p>
          <h2 id="replies-h" className="sl-h2">Replies waiting for you</h2>
          <p className="sl-p sl-muted">We never reply to a 1 to 3 star review without your say-so. Nothing here is posted until you approve it.</p>
          {d.pendingReplies.map((r: any, i: number) => (
            <div key={i} className="sl-box sl-stack" style={{ marginTop: 16 }}>
              <p className="sl-p"><span className="sl-strong">{r.reviewerName}</span> <span className="sl-muted">{r.rating} star{r.rating === 1 ? '' : 's'}</span></p>
              {r.comment && <p className="sl-p sl-muted">{r.comment}</p>}
              <p className="sl-quote" style={{ borderLeft: '2px solid #000', paddingLeft: 16 }}>{r.reply}</p>
              <div className="sl-row">
                <Btn small href={r.approveUrl}>Approve this reply</Btn>
                <a className="sl-link" href={r.rejectUrl}>I will handle it myself</a>
              </div>
            </div>
          ))}
        </section>
      )}

      <div className="sl-split sl-split--even">
        <section className="sl-section">
          <AutomationChoice variant="settings" cardStyle={{}}>
            {/* While the Hands-off choice is switched off: what is on, in words. */}
            <div className="sl-stack">
              <p className="sl-eyebrow">What we do for you</p>
              <ul className="sl-list">
                {[['Write a short post each week', d.user?.auto_post_enabled], ['Reply to good reviews', d.user?.auto_reply_enabled]].map(([label, on]: any) => (
                  <li key={label} className="sl-row" style={{ justifyContent: 'space-between' }}><span>{label}</span><span className="sl-strong">{on ? 'On' : 'Off'}</span></li>
                ))}
              </ul>
              <div className="sl-row"><Btn small quiet href="/settings">Change these</Btn></div>
            </div>
          </AutomationChoice>
        </section>

        <section className="sl-section sl-stack-lg">
          {d.holiday && (
            <div className="sl-stack">
              <h2 className="sl-h2">{d.holiday.title}</h2>
              <p className="sl-p">{d.holiday.message}</p>
              <Btn small href="/settings#holiday">Set holiday hours</Btn>
            </div>
          )}
          {d.nextStep && !d.lostAccess && d.nextStep.key !== 'approve_post' && (
            <div className="sl-stack">
              <p className="sl-eyebrow">One thing worth doing next</p>
              <h2 className="sl-h3">{d.nextStep.title}</h2>
              <p className="sl-p sl-muted">{d.nextStep.why}</p>
              <Btn small quiet={!d.nextStep.byUs} href={d.nextStep.href} {...(d.nextStep.byUs ? {} : { target: '_blank', rel: 'noopener noreferrer' })}>{d.nextStep.button}</Btn>
            </div>
          )}
          {!d.holiday && !(d.nextStep && !d.lostAccess && d.nextStep.key !== 'approve_post') && (
            <div className="sl-stack">
              <h2 className="sl-h2">See what we could improve</h2>
              <p className="sl-p sl-muted">We look at your listing and suggest changes. You tick what you want.</p>
              <Btn small quiet href="/onboarding">Look at my listing</Btn>
            </div>
          )}
        </section>
      </div>

      <section className="sl-section">
        <ChangesList cardStyle={{}} labelStyle={{}} supportEmail={t.supportEmail} limit={5} />
      </section>

      {figures && (
        <section className="sl-section" aria-labelledby="figs-h">
          <h2 id="figs-h" className="sl-h2">The last 28 days on Google</h2>
          <dl className="sl-cols3" style={{ marginTop: 24 }}>
            {[['Seen on Google', figures.views], ['Calls from your listing', figures.calls], ['Asked for directions', figures.directions]].map(([k, v]) => (
              <div key={k as string} style={{ borderTop: '1px solid #D1D3D4', paddingTop: 16 }}>
                <dt className="sl-strong">{k}</dt>
                <dd className="sl-num" style={{ fontSize: 'clamp(44px, 5vw, 64px)', fontWeight: 300, lineHeight: 1.1, margin: '6px 0 0' }}>{fmt(v)}</dd>
              </div>
            ))}
          </dl>
          {g?.reviews?.total > 0 && <p className="sl-p sl-muted" style={{ marginTop: 24 }}>{g.reviews.total} review{g.reviews.total === 1 ? '' : 's'}, {g.reviews.avgRating} stars on average, {g.reviews.replied} with a reply.</p>}
          <p style={{ marginTop: 16 }}><a className="sl-link" href="/report">See your monthly report</a></p>
        </section>
      )}

      <EndMark />
    </StellarAppPage>
  );
}
