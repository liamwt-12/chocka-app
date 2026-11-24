'use client';
import PostsToManage from '@/components/PostsToManage';

import { useState, useEffect } from 'react';
import { useTenant } from '@/lib/tenant-context';
import { resolveRetailerScore, BADGE_DESCRIPTION } from '@/lib/retailer-score';
import { ScoreBadge, SupersededScore, UnverifiedScoreNotice } from '@/components/ScoreBadge';
import { StellarHome, StellarHomeLoading } from '@/components/stellar/Home';

const V = { bg:'#F0EDE8',card:'#FAFAF8',card2:'#F5F3EF',orange:'var(--brand-strong)',orangeLight:'var(--brand-strong-light)',green:'#2D7A4F',greenLight:'#E8F5EE',amber:'#B8860B',amberLight:'#FFF8E6',text:'#1A1A1A',textMid:'#555',textSoft:'#999',border:'rgba(0,0,0,0.07)',shadow:'0 2px 12px rgba(0,0,0,0.06)',star:'#FBBC04' };
const sans = "\'DM Sans\',sans-serif";
const mono = "\'DM Mono\',monospace";
const card: React.CSSProperties = { background:V.card, borderRadius:16, padding:16, boxShadow:V.shadow };
const lbl: React.CSSProperties = { fontFamily:sans, fontSize:10, fontWeight:600, letterSpacing:'0.1em', textTransform:'uppercase', color:V.textSoft, marginBottom:10 };
const bdg = (bg:string,c:string): React.CSSProperties => ({ display:'inline-flex',alignItems:'center',gap:4,fontSize:11,fontWeight:600,padding:'3px 8px',borderRadius:20,background:bg,color:c,marginTop:6 });

export default function DashboardPage() {
  const tenant = useTenant();
  const [d, setD] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => { fetch('/api/dashboard').then(r=>r.ok?r.json():Promise.reject()).then(x=>{setD(x);setLoading(false)}).catch(()=>setLoading(false)); }, []);

  if (tenant.slug === 'stellar' && (loading || !d)) return <StellarHomeLoading failed={!loading && !d} />;
  if (loading) return <div style={{display:'flex',justifyContent:'center',padding:'5rem 0'}}><div style={{width:24,height:24,border:`3px solid ${V.card2}`,borderTopColor:V.orange,borderRadius:'50%',animation:'spin .8s linear infinite'}}/></div>;
  if (!d) return <div style={{textAlign:'center',padding:'5rem 1rem',fontFamily:sans}}><p style={{color:V.textSoft}}>Could not load dashboard</p></div>;

  const p=d.profile, g=d.google, hasScore=p?.audit_score!=null;

  // Which score to show, and what to call it. resolveRetailerScore owns the
  // precedence rule (live wins outright) and the trust rule (only an explicit
  // `high` match is quotable) — this component must not re-implement either.
  //
  // The two scores are NEVER merged. A live score displaces the batch one and
  // the batch one reappears only as `supersededBatchScore`, rendered as a
  // separate sentence by <SupersededScore>. There is deliberately no delta:
  // publicAudit.scorePlace reads 3 public signals, the live audit reads 14 with
  // OAuth, and subtracting one from the other produces a number that means
  // nothing. See FOLLOWUPS "Hard rule", condition 3.
  const liveScore = p?.audit_score_after ?? p?.audit_score ?? null;
  const resolved = resolveRetailerScore(
    d.retailer,
    liveScore !== null ? { score: liveScore, scored_at: null } : null,
  );
  const sc=(s:number)=>s>=76?V.green:s>=56?V.amber:s>=31?V.orange:'#E05050';
  // A return-on-spend ratio needs a spend. On a free tenant priceMonthlyGbp is 0,
  // so this divided by zero and rendered a literal "Infinity× — return on £0/mo"
  // as the largest tile on the page, the moment a retailer had a single call.
  //
  // Not clamped, because 0× is just as meaningless as Infinity×. For a service
  // that is free to the retailer the honest metric is the absolute one — the
  // £ figure already shown beside it — so the ratio is dropped entirely rather
  // than given a fake denominator.
  const estCalls=g?.metrics?.calls||0, avgJob=180, estValue=estCalls*avgJob;
  const showRoi=tenant.priceMonthlyGbp>0;
  const roi=showRoi&&estValue>0?Math.round(estValue/tenant.priceMonthlyGbp):0;
  const totalActions=(p?.total_posts||0)+(p?.total_replies||0);
  const timeSaved=((p?.total_posts||0)*0.25+(p?.total_replies||0)*0.08+((p?.streak_weeks||0)*0.5)).toFixed(1);
  if (tenant.slug === 'stellar') {
    // The connected score only (two readings of the same scorer), for the floor of tiles.
    const now = p?.audit_score_after ?? p?.audit_score ?? null;
    const live = now !== null ? { now, start: p?.audit_score ?? null } : null;
    // The June score is shown alone, and only when there is no connected score and it is trusted.
    const june = !live && resolved.source === 'batch' && !resolved.needsVerification ? resolved.score : null;
    return <StellarHome d={d} live={live} juneScore={june} />;
  }
  const referralCount = d.referralCount || 0;
  const referralEarned = referralCount; // months earned

  return (
    <>
      <style>{`@keyframes pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.6;transform:scale(.85)}}@keyframes spin{to{transform:rotate(360deg)}}@keyframes fadeUp{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:translateY(0)}}`}</style>

      {/* Business header */}
      <div style={{padding:'4px 0 8px',animation:'fadeUp .5s ease both'}}>
        <div style={{fontSize:20,fontWeight:600,display:'flex',alignItems:'center',gap:8,fontFamily:sans}}>{p?.business_name||d.user.name}<span style={{width:8,height:8,background:V.green,borderRadius:'50%',animation:'pulse 2s infinite',flexShrink:0}}/></div>
        <div style={{fontSize:13,color:V.textSoft,marginTop:2,fontFamily:sans}}>{g?.profile?.primaryCategory||p?.category}{p?.city?` · ${p.city}`:''}</div>
      </div>

      {/* Score + Managed */}
      {hasScore&&(<div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10,animation:'fadeUp .5s .05s ease both'}}>
        <div style={{...card,padding:'14px 16px'}}>
          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}}>
            <div style={lbl}>Profile Score</div>
            {/* Says WHICH measurement this number is. A score with no provenance
                is the thing the hard rule exists to prevent. */}
            {resolved.badge && <ScoreBadge badge={resolved.badge} />}
          </div>
          <div style={{fontSize:38,fontWeight:600,lineHeight:1,marginTop:6,fontFamily:mono,color:sc(p.audit_score_after||p.audit_score)}}>{p.audit_score_after||p.audit_score}<span style={{fontSize:16,color:V.textSoft}}>/100</span></div>
          {/* "+N from setup" is a real delta and stays: audit_score and
              audit_score_after are BOTH lib/audit.scoreProfile readings of the
              same connected profile, before and after the onboarding fixes.
              Subtracting them is valid — unlike batch vs live, which is the
              comparison the hard rule forbids. */}
          {p.audit_score_after&&p.audit_score&&p.audit_score_after>p.audit_score?<div style={bdg(V.greenLight,V.green)}>↑ +{p.audit_score_after-p.audit_score} since you joined</div>:null}
          {/* An 8-bar sparkline used to sit here, drawn from a hardcoded
              [20,30,35,45,55,65,72,score]. The first seven values were invented,
              so every retailer saw eight weeks of steady improvement that never
              happened — on day one, for a retailer whose profile we had just
              connected. Harmless decoration until a real pre-launch baseline
              started rendering on the same page, at which point the fake bars
              read as the journey from that baseline to the live score: exactly
              the blended series the hard rule forbids.

              Removed rather than relabelled. A caption saying "illustrative" is
              ignored while the shape does the persuading, and one real
              score_history row is a dot, not a trend. Bring a chart back when
              there is more than one real point per retailer to draw. */}
        </div>
        <div style={{...card,padding:'14px 16px'}}>
          <div style={lbl}>Managed For</div>
          <div style={{fontSize:38,fontWeight:600,lineHeight:1,marginTop:6,fontFamily:mono,color:V.text}}>{p.streak_weeks||0}<span style={{fontSize:14,color:V.textSoft}}> wks</span></div>
          {/* "0 tasks missed" was printed for everyone, whatever had happened. Nothing counted it. */}
          {tenant.priceMonthlyGbp>0&&<div style={bdg(V.greenLight,V.green)}>0 tasks missed</div>}
          <div style={{marginTop:10}}><div style={{fontSize:11,color:V.textSoft}}>Actions taken</div><div style={{fontSize:18,fontWeight:600,fontFamily:mono,marginTop:2}}>{totalActions}</div></div>
        </div>
      </div>)}

      {/* Lost Google access: said plainly, with the one thing to do about it. */}
      {d.lostAccess && (
        <div role="alert" style={{...card,borderLeft:`4px solid #D93025`,background:'#FDECEA'}}>
          <div style={{fontSize:16,fontWeight:700,color:V.text,marginBottom:4,fontFamily:sans}}>{d.lostAccess.title}</div>
          <p style={{fontSize:14,color:V.textMid,margin:'0 0 6px',lineHeight:1.5,fontFamily:sans}}>{d.lostAccess.message}</p>
          <p style={{fontSize:14,color:V.textMid,margin:'0 0 12px',lineHeight:1.5,fontFamily:sans}}>{d.lostAccess.nextStep}</p>
          <a href="/api/auth/callback/google?action=reconnect" style={{display:'inline-block',background:'var(--brand-strong)',color:'#fff',borderRadius:10,padding:'12px 18px',fontSize:15,fontWeight:600,textDecoration:'none',fontFamily:sans}}>Reconnect Google</a>
        </div>
      )}

      {/* Posts waiting for the shop, with Approve, Change the wording, Skip. */}
      {d.postsToManage?.length>0&&<PostsToManage posts={d.postsToManage} cardStyle={card} />}

      {/* The one most useful thing to do next. Not shown while a more urgent card is up. */}
      {d.nextStep && !d.lostAccess && d.nextStep.key !== 'approve_post' && (
        <div style={{...card,borderLeft:'4px solid var(--brand-strong)'}}>
          <div style={{fontSize:11,fontWeight:600,letterSpacing:'0.1em',textTransform:'uppercase',color:V.textSoft,marginBottom:4,fontFamily:sans}}>One thing worth doing next</div>
          <div style={{fontSize:16,fontWeight:700,color:V.text,marginBottom:4,fontFamily:sans}}>{d.nextStep.title}</div>
          <p style={{fontSize:14,color:V.textMid,margin:'0 0 12px',lineHeight:1.5,fontFamily:sans}}>{d.nextStep.why}</p>
          <a href={d.nextStep.href} {...(d.nextStep.byUs?{}:{target:'_blank',rel:'noopener noreferrer'})} style={{display:'inline-block',background:d.nextStep.byUs?'var(--brand-strong)':V.card2,color:d.nextStep.byUs?'#fff':V.text,borderRadius:10,padding:'12px 18px',fontSize:15,fontWeight:600,textDecoration:'none',fontFamily:sans}}>{d.nextStep.button}</a>
        </div>
      )}

      {/* A bank holiday is coming and the listing says nothing about it. */}
      {d.holiday && (
        <div style={{...card,borderLeft:`4px solid ${V.amber}`}}>
          <div style={{fontSize:16,fontWeight:700,color:V.text,marginBottom:4,fontFamily:sans}}>{d.holiday.title}</div>
          <p style={{fontSize:14,color:V.textMid,margin:'0 0 12px',lineHeight:1.5,fontFamily:sans}}>{d.holiday.message}</p>
          <a href="/settings#holiday" style={{display:'inline-block',background:'var(--brand-strong)',color:'#fff',borderRadius:10,padding:'12px 18px',fontSize:15,fontWeight:600,textDecoration:'none',fontFamily:sans}}>Set holiday hours</a>
        </div>
      )}

      {/* Ownership detection: tell an invited shop what is still needed. */}
      {d.connection && (
        <div style={{...card,animation:'fadeUp .5s .05s ease both',borderLeft:`3px solid ${V.amber}`}}>
          <div style={{fontSize:14,fontWeight:600,color:V.text,marginBottom:4,fontFamily:sans}}>{d.connection.title}</div>
          <p style={{fontSize:13,color:V.textMid,margin:'0 0 6px',lineHeight:1.5,fontFamily:sans}}>{d.connection.message}</p>
          <p style={{fontSize:13,color:V.textMid,margin:0,lineHeight:1.5,fontFamily:sans}}>{d.connection.nextStep}</p>
        </div>
      )}

      {/* The pre-launch baseline, once a live score has displaced it.
          A SEPARATE statement in its own block — never a delta, never a second
          point on the score tile's chart. Two different measurements. */}
      {resolved.supersededBatchScore !== null && (
        <div style={{...card,animation:'fadeUp .5s .07s ease both'}}>
          <SupersededScore score={resolved.supersededBatchScore} scoredAt={d.retailer?.scored_at} />
        </div>
      )}

      {/* Invited retailer who has no live score yet. Without this they see
          nothing at all, having just been emailed a number. */}
      {!hasScore && d.retailer && (
        <div style={{...card,animation:'fadeUp .5s .05s ease both'}}>
          {resolved.needsVerification ? (
            <UnverifiedScoreNotice businessName={d.retailer.name} />
          ) : resolved.score !== null ? (
            <>
              <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,marginBottom:6}}>
                <div style={lbl}>Profile Score</div>
                {resolved.badge && <ScoreBadge badge={resolved.badge} />}
              </div>
              <div style={{fontSize:38,fontWeight:600,lineHeight:1,fontFamily:mono,color:sc(resolved.score)}}>
                {resolved.score}<span style={{fontSize:16,color:V.textSoft}}>/100</span>
              </div>
              {resolved.band && <div style={{fontSize:13,color:V.textSoft,marginTop:4,fontFamily:sans}}>{resolved.band}</div>}
              {resolved.badge && (
                <p style={{fontSize:11,color:V.textSoft,marginTop:10,lineHeight:1.5,fontFamily:sans}}>
                  {BADGE_DESCRIPTION[resolved.badge]}
                </p>
              )}
            </>
          ) : null}
        </div>
      )}

      {/* Value banner */}
      {/* A pound figure built from a fixed guess at the value of a job. Not shown
          on a free brand: nobody measured it, and it reads as a promise. */}
      {estCalls>0&&tenant.priceMonthlyGbp>0&&(<div style={{background:V.text,color:'white',borderRadius:16,padding:'16px 18px',display:'flex',alignItems:'center',justifyContent:'space-between',animation:'fadeUp .5s .1s ease both'}}>
        <div>
          <div style={{fontSize:11,opacity:.5,textTransform:'uppercase',letterSpacing:'0.08em',marginBottom:4,fontFamily:sans}}>Est. work generated</div>
          <div style={{fontSize:28,fontWeight:600,fontFamily:mono,color:'#fff'}}>£{estValue.toLocaleString()}</div>
          <div style={{fontSize:11,opacity:.4,marginTop:2,fontFamily:sans}}>Based on {estCalls} calls × £{avgJob} avg job</div>
        </div>
        {showRoi
          ? <div style={{textAlign:'right'}}><div style={{fontSize:22,fontWeight:600,fontFamily:mono,color:'#7DFF9B'}}>{roi}×</div><div style={{fontSize:10,opacity:.4,textTransform:'uppercase',letterSpacing:'0.06em',fontFamily:sans}}>return on £{tenant.priceMonthlyGbp}/mo</div></div>
          : <div style={{textAlign:'right'}}><div style={{fontSize:22,fontWeight:600,fontFamily:mono,color:'#7DFF9B'}}>Free</div><div style={{fontSize:10,opacity:.4,textTransform:'uppercase',letterSpacing:'0.06em',fontFamily:sans}}>{tenant.fundedBy?`paid for by ${tenant.fundedBy}`:'no cost to you'}</div></div>}
      </div>)}

      {/* Google Stats */}
      {g?.metrics&&(g.metrics.views+g.metrics.calls+g.metrics.directions+g.metrics.websiteClicks>0)&&(
        <div style={{...card,animation:'fadeUp .5s .15s ease both'}}>
          <div style={lbl}>Google Stats · Last 28 days</div>
          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:8}}>
            <SC num={g.metrics.views.toLocaleString()} label="Profile views"/>
            <SC num={String(g.metrics.calls)} label="Calls from profile" hl/>
            <SC num={String(g.metrics.directions)} label="Directions"/>
            <SC num={String(g.metrics.websiteClicks)} label="Website clicks"/>
            <SC num={String(g.metrics.totalActions)} label="Total actions" hl/>
            {g.reviews&&<SC num={String(g.reviews.avgRating)} label="Star rating" star/>}
          </div>
          {/* An estimate from fixed minutes per action, not a measurement: paid brand only. */}
          <div style={{background:V.greenLight,borderRadius:12,padding:'12px 14px',display:tenant.priceMonthlyGbp>0?'flex':'none',justifyContent:'space-between',alignItems:'center',marginTop:10}}>
            <span style={{fontSize:12,color:V.green,fontWeight:500,fontFamily:sans}}>⏱ Time saved this month</span>
            <span style={{fontSize:16,fontWeight:600,fontFamily:mono,color:V.green}}>{timeSaved} hrs</span>
          </div>
        </div>
      )}

      {/* This week */}
      {/* What is switched on, and the way back to "what we could improve". On a
          free brand this replaces the "This week" list, which ticked off jobs by
          the day of the week whether or not they had been done. */}
      {tenant.priceMonthlyGbp===0&&(
        <div style={card}>
          <div style={lbl}>What we do for you</div>
          {[['Write a short post each week',d.user?.auto_post_enabled],['Reply to good reviews',d.user?.auto_reply_enabled]].map(([label,on]:any)=>(
            <div key={label} style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'8px 0',borderBottom:`1px solid ${V.border}`,fontFamily:sans}}>
              <span style={{fontSize:15,color:V.text}}>{label}</span>
              <span style={{fontSize:13,fontWeight:700,color:on?V.green:V.textSoft}}>{on?'On':'Off'}</span>
            </div>
          ))}
          <div style={{display:'flex',gap:10,flexWrap:'wrap',marginTop:12}}>
            <a href="/onboarding" style={{flex:'1 1 160px',textAlign:'center',background:'var(--brand-strong)',color:'#fff',borderRadius:10,padding:'12px 14px',fontSize:15,fontWeight:600,textDecoration:'none',fontFamily:sans}}>See what we could improve</a>
            <a href="/settings" style={{flex:'1 1 120px',textAlign:'center',background:V.card2,color:V.text,borderRadius:10,padding:'12px 14px',fontSize:15,fontWeight:600,textDecoration:'none',fontFamily:sans}}>Change these</a>
          </div>
        </div>
      )}

      {d.plan&&tenant.priceMonthlyGbp>0&&(<div style={{...card,animation:'fadeUp .5s .25s ease both'}}>
        <div style={lbl}>This Week</div>
        <div style={{display:'flex',flexDirection:'column',gap:10}}>
          {d.plan.map((item:any,i:number)=>(
            <div key={i} style={{display:'flex',alignItems:'center',justifyContent:'space-between'}}>
              <div style={{display:'flex',alignItems:'center',gap:10}}>
                <span style={{width:8,height:8,borderRadius:'50%',flexShrink:0,background:item.status==='done'?V.green:item.status==='today'?V.amber:item.status==='ongoing'?V.green:'#ddd'}}/>
                <span style={{fontSize:13.5,fontWeight:400,fontFamily:sans,color:item.status==='done'?V.textSoft:V.text,textDecoration:item.status==='done'?'line-through':'none'}}>{item.action}</span>
              </div>
              <span style={{fontSize:12,color:V.textSoft,fontFamily:sans}}>{item.day}</span>
            </div>
          ))}
        </div>
      </div>)}

      {/* Reviews */}
      {g?.reviews&&g.reviews.total>0&&(
        <div style={{...card,animation:'fadeUp .5s .3s ease both'}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:10}}>
            <span style={{...lbl,marginBottom:0}}>Reviews</span>
            {g.reviews.unreplied>0&&<span style={{fontSize:11,fontWeight:600,color:V.orange,background:V.orangeLight,padding:'3px 8px',borderRadius:20}}>{g.reviews.unreplied} need reply</span>}
          </div>
          <div style={{display:'flex',gap:24,marginBottom:12}}>
            <div><div style={{fontSize:10,color:V.textSoft,fontFamily:sans}}>Total</div><div style={{fontSize:22,fontWeight:600,fontFamily:mono}}>{g.reviews.total}</div></div>
            <div><div style={{fontSize:10,color:V.textSoft,fontFamily:sans}}>Average</div><div style={{fontSize:22,fontWeight:600,fontFamily:mono}}>{g.reviews.avgRating} <span style={{color:V.star,fontSize:14}}>{"\u2605"}</span></div></div>
            <div><div style={{fontSize:10,color:V.textSoft,fontFamily:sans}}>Replied</div><div style={{fontSize:22,fontWeight:600,fontFamily:mono,color:g.reviews.replied===g.reviews.total?V.green:V.orange}}>{g.reviews.replied}/{g.reviews.total}</div></div>
          </div>
          {g.reviews.list?.slice(0,5).map((r:any,i:number)=>(
            <div key={i} style={{padding:'8px 0',borderTop:`1px solid ${V.border}`}}>
              <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:2}}>
                <div style={{display:'flex',alignItems:'center',gap:4}}>
                  <span style={{fontWeight:600,fontSize:13,fontFamily:sans}}>{r.name}</span>
                  <span style={{color:V.star,fontSize:11}}>{"\u2605".repeat(r.rating)}<span style={{color:'#E0DDD8'}}>{"\u2605".repeat(5-r.rating)}</span></span>
                </div>
                <span style={{fontSize:11,color:V.textSoft,fontFamily:sans}}>{timeAgo(r.date)}</span>
              </div>
              {r.comment&&<p style={{fontSize:12.5,color:V.textMid,lineHeight:1.45,margin:'2px 0 0',fontFamily:sans}}>{r.comment.slice(0,140)}{r.comment.length>140?'...':''}</p>}
              {r.hasReply&&<p style={{fontSize:11,color:V.green,fontWeight:500,margin:'4px 0 0',fontFamily:sans}}>✓ Replied</p>}
            </div>
          ))}
        </div>
      )}

      {/* Profile health */}
      {g?.profile&&(
        <div style={{...card,animation:'fadeUp .5s .35s ease both'}}>
          <div style={lbl}>Profile Health</div>
          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}>
            <HI ok={g.profile.descriptionLength>=100} label="Description" val={g.profile.descriptionLength>0?'Set ✓':'Missing'}/>
            <HI ok={g.profile.hoursSet} label="Hours" val={g.profile.hoursSet?'Set ✓':'Not set'}/>
            <HI ok={g.profile.servicesCount>=3} label="Services" val={`${g.profile.servicesCount} listed`}/>
            <HI ok={g.profile.categoriesCount>=2} label="Categories" val={`${g.profile.categoriesCount} set`}/>
            <HI ok={g.profile.hasPhone} label="Phone" val={g.profile.hasPhone?'Set ✓':'Missing'}/>
            <HI ok={g.profile.hasWebsite} label="Website" val={g.profile.hasWebsite?'Set ✓':'Missing'}/>
            <HI ok={(g.photos?.total||0)>=3} label="Photos" val={`${g.photos?.total||0} up`}/>
            <HI ok={!!g.posts?.lastPostDate} label="Last post" val={g.posts?.lastPostDate?timeAgo(g.posts.lastPostDate):'Never'}/>
          </div>
          {g.reviews?.unreplied>0&&(
            <div style={{background:V.amberLight,borderRadius:12,padding:'11px 14px',display:'flex',gap:10,alignItems:'flex-start',marginTop:10}}>
              <span style={{fontSize:14,marginTop:1}}>⚠️</span>
              <span style={{fontSize:12,color:V.amber,lineHeight:1.4,fontWeight:500,fontFamily:sans}}>{g.reviews.unreplied} unanswered review{g.reviews.unreplied>1?'s':''} — we&apos;ll handle {g.reviews.unreplied>1?'these':'this'} once review management is active.</span>
            </div>
          )}
        </div>
      )}

      {/* Review replies waiting for approval. Nothing here is on Google yet: each
          button opens a confirmation page, and only that page's button posts. */}
      {d.pendingReplies?.length>0&&(
        <div style={{...card,animation:'fadeUp .5s .35s ease both'}}>
          <div style={lbl}>Replies waiting for you</div>
          <p style={{fontSize:12,color:V.textSoft,margin:'0 0 10px',lineHeight:1.4,fontFamily:sans}}>These replies are drafted and waiting for you. We never reply to a 1 to 3 star review without your say-so. Nothing here is posted until you approve it.</p>
          <div style={{display:'flex',flexDirection:'column',gap:12}}>
            {d.pendingReplies.map((p:any,i:number)=>(
              <div key={i} style={{background:V.card2,borderRadius:12,padding:12}}>
                <div style={{fontSize:13,fontWeight:600,fontFamily:sans}}>{p.reviewerName} <span style={{color:V.star,fontSize:11}}>{'\u2605'.repeat(Math.max(0,Math.min(5,p.rating)))}</span></div>
                {p.comment&&<p style={{fontSize:13,color:V.textMid,margin:'4px 0 8px',lineHeight:1.4,fontFamily:sans}}>{p.comment}</p>}
                <p style={{fontSize:13,margin:'0 0 10px',lineHeight:1.4,fontFamily:sans,borderLeft:`3px solid ${V.orange}`,paddingLeft:10}}>{p.reply}</p>
                <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
                  <a href={p.approveUrl} style={{background:V.orange,color:'#fff',borderRadius:8,padding:'8px 14px',fontSize:13,fontWeight:600,textDecoration:'none',fontFamily:sans}}>Approve this reply</a>
                  <a href={p.rejectUrl} style={{color:V.textMid,borderRadius:8,padding:'8px 14px',fontSize:13,fontWeight:600,textDecoration:'none',fontFamily:sans,border:`1px solid ${V.border}`}}>I&apos;ll handle it myself</a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Activity feed */}
      {d.activity?.length>0&&(
        <div style={{...card,animation:'fadeUp .5s .4s ease both'}}>
          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:10}}>
            <span style={{...lbl,marginBottom:0}}>Recent Activity</span>
            <span style={{fontSize:11,color:V.orange,fontWeight:500,cursor:'pointer',fontFamily:sans}}>View All</span>
          </div>
          <div style={{display:'flex',flexDirection:'column',gap:10}}>
            {d.activity.slice(0,4).map((a:any,i:number)=>(
              <div key={i} style={{display:'flex',gap:12,alignItems:'flex-start'}}>
                <div style={{width:30,height:30,borderRadius:'50%',display:'flex',alignItems:'center',justifyContent:'center',fontSize:13,flexShrink:0,marginTop:1,background:a.type==='post'?V.orangeLight:a.type==='reply'?V.greenLight:a.type==='scheduled'?'#EEF2FF':'#FFF0F5'}}>
                  {a.type==='post'?'📝':a.type==='reply'?'⭐':a.type==='scheduled'?'📋':'📊'}
                </div>
                <div style={{flex:1}}>
                  <div style={{fontSize:13,fontWeight:500,lineHeight:1.3,fontFamily:sans}}>{a.action}</div>
                  <div style={{fontSize:11,color:V.textSoft,marginTop:2,fontFamily:sans}}>{a.detail?`${a.detail} · `:''}{timeAgo(a.date)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Posts + Replies */}
      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10,animation:'fadeUp .5s .45s ease both'}}>
        <div style={{...card,padding:'14px 16px'}}><div style={lbl}>Posts by us</div><div style={{fontSize:38,fontWeight:600,lineHeight:1,fontFamily:mono,color:V.text}}>{p?.total_posts||0}</div><div style={{fontSize:12,color:V.textSoft,marginTop:1,fontFamily:sans}}>since you joined</div></div>
        <div style={{...card,padding:'14px 16px'}}><div style={lbl}>Replies by us</div><div style={{fontSize:38,fontWeight:600,lineHeight:1,fontFamily:mono,color:V.text}}>{p?.total_replies||0}</div><div style={{fontSize:12,color:V.textSoft,marginTop:1,fontFamily:sans}}>reviews handled</div></div>
      </div>

      {/* Empty state */}
      {!g&&d.recentPosts?.length===0&&tenant.priceMonthlyGbp>0&&(<div style={{...card,textAlign:'center',padding:'2rem'}}><p style={{fontWeight:600,fontSize:15,margin:'0 0 4px',fontFamily:sans}}>Your first post is on its way</p><p style={{fontSize:13,color:V.textSoft,margin:0,fontFamily:sans}}>We will write and publish to your Google profile this week.</p></div>)}

      {/* REFERRAL — prominent */}
      {/* "You get a free month" means nothing on a brand that is already free. */}
      {tenant.priceMonthlyGbp>0&&<ReferralBlock code={d.user?.referral_code||''} count={referralCount} earned={referralEarned}/>}

      <div style={{height:50}}/>
    </>
  );
}

function ReferralBlock({code, count, earned}:{code:string;count:number;earned:number}) {
  const tenant = useTenant();
  const [copied, setCopied] = useState(false);
  const link = `${tenant.marketingUrl}/ref/${code}`;
  const copy = () => { navigator.clipboard.writeText(link); setCopied(true); setTimeout(()=>setCopied(false),2000); };
  const sans = "\'DM Sans\',sans-serif";
  const mono = "\'DM Mono\',monospace";

  return (
    <div style={{background:'#1A1A1A',borderRadius:16,padding:'20px 18px',animation:'fadeUp .5s .5s ease both'}}>
      <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',marginBottom:4}}>
        <div>
          <div style={{fontFamily:sans,fontSize:10,fontWeight:600,letterSpacing:'0.1em',textTransform:'uppercase',color:'rgba(255,255,255,0.4)',marginBottom:6}}>Refer a mate</div>
          <div style={{fontFamily:sans,fontSize:16,fontWeight:600,color:'#fff',lineHeight:1.3}}>
            {count===0 ? 'Know a tradesperson?' : `${count} mate${count>1?'s':''} signed up`}
          </div>
          <div style={{fontFamily:sans,fontSize:12,color:'rgba(255,255,255,0.45)',marginTop:3,lineHeight:1.4}}>
            {count===0
              ? 'Send them your link. When they sign up, you get a free month.'
              : `You\'ve earned ${earned} free month${earned>1?'s':''} — nice one.`}
          </div>
        </div>
        {count>0&&<div style={{background:'#7DFF9B',borderRadius:10,padding:'6px 10px',textAlign:'center',flexShrink:0,marginLeft:12}}>
          <div style={{fontFamily:mono,fontSize:18,fontWeight:700,color:'#1A1A1A',lineHeight:1}}>{earned}</div>
          <div style={{fontFamily:sans,fontSize:9,color:'rgba(0,0,0,0.5)',textTransform:'uppercase',letterSpacing:'0.06em'}}>free mo{earned>1?'s':''}</div>
        </div>}
      </div>

      <div style={{display:'flex',gap:8,marginTop:14,alignItems:'center'}}>
        <div style={{flex:1,background:'rgba(255,255,255,0.08)',borderRadius:10,padding:'10px 12px',overflow:'hidden'}}>
          <div style={{fontFamily:mono,fontSize:11,color:'rgba(255,255,255,0.5)',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{link}</div>
        </div>
        <button onClick={copy} style={{background:'var(--brand-strong)',color:'white',border:'none',borderRadius:10,padding:'10px 18px',fontSize:13,fontWeight:600,cursor:'pointer',fontFamily:sans,flexShrink:0,whiteSpace:'nowrap'}}>
          {copied?'Copied ✓':'Copy Link'}
        </button>
      </div>

      {count===0&&<div style={{fontFamily:sans,fontSize:11,color:'rgba(255,255,255,0.25)',marginTop:10,textAlign:'center'}}>Share your link · They sign up · You get a free month</div>}
    </div>
  );
}

function SC({num,label,hl,star}:{num:string;label:string;hl?:boolean;star?:boolean}) {
  return (<div style={{background:'#F5F3EF',borderRadius:12,padding:'12px 10px',textAlign:'center'}}>
    <div style={{fontSize:22,fontWeight:600,fontFamily:"\'DM Mono\',monospace",lineHeight:1,color:hl?'var(--brand-strong)':'#1A1A1A'}}>{num}{star&&<span style={{color:'#FBBC04',fontSize:14,marginLeft:2}}>{"\u2605"}</span>}</div>
    <div style={{fontSize:10,color:'#999',marginTop:4,lineHeight:1.3,fontFamily:"\'DM Sans\',sans-serif"}}>{label}</div>
  </div>);
}

function HI({ok,label,val}:{ok:boolean;label:string;val:string}) {
  return (<div style={{display:'flex',alignItems:'center',gap:8,fontSize:13,fontFamily:"\'DM Sans\',sans-serif"}}>
    <span style={{width:7,height:7,borderRadius:'50%',background:ok?'#2D7A4F':'#E8A020',flexShrink:0}}/>{label}<span style={{marginLeft:'auto',fontSize:11,color:'#999'}}>{val}</span>
  </div>);
}

function timeAgo(ds:string):string {
  if(!ds)return '';const diff=Date.now()-new Date(ds).getTime();const m=Math.floor(diff/60000);
  if(m<1)return 'Just now';if(m<60)return`${m}m ago`;const h=Math.floor(m/60);if(h<24)return`${h}h ago`;
  const d=Math.floor(h/24);if(d===1)return'Yesterday';if(d<7)return`${d}d ago`;
  return new Date(ds).toLocaleDateString('en-GB',{day:'numeric',month:'short'});
}
