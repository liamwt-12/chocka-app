'use client';

import ChangesList from '@/components/ChangesList';
import AutomationChoice from '@/components/AutomationChoice';
import ListingSettings from '@/components/ListingSettings';
import VoiceSettings from '@/components/VoiceSettings';
import { useState, useEffect, useCallback } from 'react';
import { useTenant } from '@/lib/tenant-context';
import { StellarAppPage } from '@/components/stellar/Home';
import { RoundIcon, EndMark } from '@/components/stellar/ui';

const V = { bg:'#F0EDE8',card:'#FAFAF8',card2:'#F5F3EF',orange:'var(--brand-strong)',orangeLight:'var(--brand-strong-light)',green:'#2D7A4F',greenLight:'#E8F5EE',red:'#D93025',text:'#1A1A1A',textMid:'#555',textSoft:'#999',border:'rgba(0,0,0,0.07)',shadow:'0 2px 12px rgba(0,0,0,0.06)' };
const sans = "'DM Sans',sans-serif";
const mono = "'DM Mono',monospace";
const card: React.CSSProperties = { background:V.card, borderRadius:16, padding:16, boxShadow:V.shadow };
const lbl: React.CSSProperties = { fontFamily:sans, fontSize:10, fontWeight:600, letterSpacing:'0.1em', textTransform:'uppercase', color:V.textSoft, marginBottom:12 };

export default function SettingsPage() {
  const tenant = useTenant();
  const [d, setD] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [autoPost, setAutoPost] = useState(true);
  const [autoReply, setAutoReply] = useState(true);
  const [smsEnabled, setSmsEnabled] = useState(true);
  const [saving, setSaving] = useState<string|null>(null);
  const [toast, setToast] = useState('');
  const [showDelete, setShowDelete] = useState(false);
  const [deleteText, setDeleteText] = useState('');

  useEffect(() => {
    fetch('/api/dashboard').then(r=>r.ok?r.json():Promise.reject()).then(data=>{
      setD(data);
      setAutoPost(data.user.auto_post_enabled !== false);
      setAutoReply(data.user.auto_reply_enabled !== false);
      setSmsEnabled(data.user.sms_enabled !== false);
      setLoading(false);
    }).catch(()=>setLoading(false));
  }, []);

  const save = useCallback(async (field:string, value:boolean) => {
    setSaving(field);
    try {
      await fetch('/api/account/delete', { method:'PATCH', headers:{'Content-Type':'application/json'}, body:JSON.stringify({[field]:value}) });
      setToast('Updated'); setTimeout(()=>setToast(''),2000);
    } catch { setToast('Failed'); setTimeout(()=>setToast(''),2000); }
    setSaving(null);
  }, []);

  const handleBilling = async () => {
    setSaving('billing');
    try {
      const res = await fetch('/api/billing-portal', { method:'POST' });
      const data = await res.json();
      if (data.url) window.location.href = data.url;
    } catch { setToast('Failed to open billing'); setTimeout(()=>setToast(''),2000); }
    setSaving(null);
  };

  const handleDelete = async () => {
    if (deleteText !== 'DELETE') return;
    setSaving('delete');
    try {
      const res = await fetch('/api/account/delete', { method:'DELETE' });
      if (res.ok) window.location.href = '/login';
    } catch { setToast('Failed to delete'); setTimeout(()=>setToast(''),2000); }
    setSaving(null);
  };

  if (tenant.slug === 'stellar') {
    if (loading || !d) return <StellarAppPage current="settings"><section className="sl-section">{loading ? <p className="sl-p sl-muted" aria-live="polite">One moment…</p> : <p className="sl-lead">We could not load your settings just now. Please try again in a minute.</p>}</section></StellarAppPage>;
    const rows: Array<[string, string, boolean]> = [
      ['auto_post_enabled', 'Write a short post each week', autoPost],
      ['auto_reply_enabled', 'Reply to good reviews', autoReply],
    ];
    return (
      <StellarAppPage current="settings">
        <section className="sl-section">
          <h1 className="sl-h1">Settings</h1>
          <p className="sl-lead" style={{ marginTop: 12 }}>{d.profile?.business_name}</p>
        </section>

        <section className="sl-section"><AutomationChoice variant="settings" cardStyle={{}} onChanged={() => window.location.reload()} /></section>

        <section className="sl-section" aria-labelledby="what-h">
          <h2 id="what-h" className="sl-h2">What we do for you</h2>
          <div style={{ marginTop: 16 }}>
            {rows.map(([field, label, on]) => (
              <div key={field} className="sl-toggle">
                <p className="sl-p sl-strong">{label}</p>
                <button type="button" role="switch" aria-checked={on} aria-label={`${label}: ${on ? 'on' : 'off'}`} disabled={saving === field}
                  className={`sl-btn sl-btn--small sl-toggle-btn${on ? '' : ' sl-btn--quiet'}`}
                  onClick={() => { const v = !on; if (field === 'auto_post_enabled') setAutoPost(v); else setAutoReply(v); save(field, v); }}>{on ? 'On' : 'Off'}</button>
              </div>
            ))}
          </div>
          {toast && <p role="status" className={toast === 'Failed' ? 'sl-error' : 'sl-p sl-strong'}>{toast === 'Failed' ? 'Problem: that did not save. Please try again.' : 'Saved.'}</p>}
        </section>

        {d.campaignPosts && (
          <section className="sl-section sl-stack" aria-labelledby="cp-h">
            <h2 id="cp-h" className="sl-h2">Tarkett campaign posts</h2>
            <p className="sl-p sl-muted">Now and then Tarkett writes a post for its shops, about a range or a promotion. Each one waits for you to approve or skip it on your Home page, even if you chose Hands-off. You can let them go up without asking instead.</p>
            <div className="sl-toggle">
              <p className="sl-p sl-strong">Put Tarkett&apos;s campaign posts up without asking me</p>
              <button type="button" role="switch" aria-checked={d.campaignPosts.optIn} aria-label={`Put Tarkett's campaign posts up without asking me: ${d.campaignPosts.optIn ? 'on' : 'off'}`} disabled={saving === 'campaign_posts_opt_in'}
                className={`sl-btn sl-btn--small sl-toggle-btn${d.campaignPosts.optIn ? '' : ' sl-btn--quiet'}`}
                onClick={() => { const v = !d.campaignPosts.optIn; setD({ ...d, campaignPosts: { optIn: v } }); save('campaign_posts_opt_in', v); }}>{d.campaignPosts.optIn ? 'On' : 'Off'}</button>
            </div>
          </section>
        )}
        {d.reviewRequests && (
          <section className="sl-section sl-stack" aria-labelledby="rr-h">
            <h2 id="rr-h" className="sl-h2">Ask your customers for a review</h2>
            <p className="sl-p sl-muted">Send your own customers one email asking how their experience was, with a button to your Google listing.</p>
            <div><a className="sl-btn sl-btn--small sl-btn--quiet" href="/review-requests">Ask for reviews</a></div>
          </section>
        )}
        <section className="sl-section"><ListingSettings cardStyle={{}} labelStyle={{}} /></section>
        <VoiceSettingsSection />
        <section className="sl-section"><ChangesList cardStyle={{}} labelStyle={{}} supportEmail={tenant.supportEmail} /></section>

        <section className="sl-section sl-stack" aria-labelledby="google-h">
          <h2 id="google-h" className="sl-h2">Google connection</h2>
          <p className="sl-status">{d.lostAccess ? <RoundIcon>!</RoundIcon> : <RoundIcon star />}{d.lostAccess ? 'Connection lost: press Reconnect' : 'Connected'}</p>
          <p className="sl-p sl-muted">Listing: {d.profile?.business_name || 'none chosen'}</p>
          <div className="sl-row">
            <a className="sl-btn sl-btn--small sl-btn--quiet" href="/api/auth/callback/google?action=reconnect">Reconnect</a>
            <a className="sl-link" href="/onboarding?select=1&return=settings">Change listing</a>
          </div>
        </section>

        <section className="sl-section sl-stack" aria-labelledby="account-h">
          <h2 id="account-h" className="sl-h2">Your account</h2>
          <dl className="sl-list" style={{ margin: 0 }}>
            <div style={{ padding: '12px 0', borderBottom: '1px solid #D1D3D4' }}><dt className="sl-strong">Business</dt><dd style={{ margin: 0 }}>{d.profile?.business_name || 'Not set'}</dd></div>
            <div style={{ padding: '12px 0', borderBottom: '1px solid #D1D3D4' }}><dt className="sl-strong">Email</dt><dd style={{ margin: 0, overflowWrap: 'anywhere' }}>{d.user.email || 'Not set'}</dd></div>
          </dl>
          <MobileRow initial={d.user.phone || ''} stellar />
        </section>

        <section className="sl-section sl-stack" aria-labelledby="delete-h">
          <h2 id="delete-h" className="sl-h3">Delete your account</h2>
          {!showDelete ? (
            <div><button type="button" className="sl-link" onClick={() => setShowDelete(true)}>Delete my account</button></div>
          ) : (
            <>
              <p className="sl-p">This permanently deletes your account and disconnects your Google listing. Type <strong>DELETE</strong> to confirm.</p>
              <label className="sl-field" style={{ marginBottom: 0 }}><span className="sl-label">Type DELETE</span>
                <input className="sl-input" value={deleteText} onChange={(e) => setDeleteText(e.target.value)} style={{ maxWidth: 320 }} />
              </label>
              <div className="sl-row">
                <button type="button" className="sl-btn sl-btn--small" style={{ background: '#B4372B', borderColor: '#B4372B' }} onClick={handleDelete} disabled={deleteText !== 'DELETE' || saving === 'delete'}>{saving === 'delete' ? 'Deleting…' : 'Delete everything'}</button>
                <button type="button" className="sl-link" onClick={() => { setShowDelete(false); setDeleteText(''); }}>Cancel</button>
              </div>
            </>
          )}
          <EndMark />
        </section>
      </StellarAppPage>
    );
  }

  if (loading) return <div style={{display:'flex',justifyContent:'center',padding:'5rem 0'}}><div style={{width:24,height:24,border:`3px solid ${V.card2}`,borderTopColor:V.orange,borderRadius:'50%',animation:'spin .8s linear infinite'}}/></div>;
  if (!d) return null;

  return (
    <>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}@keyframes fadeUp{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:translateY(0)}}`}</style>

      <div style={{fontSize:20,fontWeight:600,fontFamily:sans,marginBottom:20,animation:'fadeUp .5s ease both'}}>Settings</div>

      {/* Account info */}
      <div style={{...card,animation:'fadeUp .5s .05s ease both'}}>
        <div style={lbl}>Account</div>
        <InfoRow label="Business" value={d.profile?.business_name || '—'} />
        <InfoRow label="Email" value={d.user.email || '—'} />
        <MobileRow initial={d.user.phone || ''} />
        {/* "No active plan" is accurate for Chocka and alarming nonsense for a
            free retailer, whose subscription_status is 'none' permanently and by
            design — they were told the service is free, then told they have no
            plan. A zero-price tenant states the arrangement instead. */}
        <InfoRow
          label="Plan"
          value={
            tenant.priceMonthlyGbp === 0
              ? (tenant.fundedBy ? `Free · funded by ${tenant.fundedBy}` : 'Free')
              : d.user.subscription_status === 'active' ? `£${tenant.priceMonthlyGbp}/month` : 'No active plan'
          }
        />
        <InfoRow label="Member since" value={d.profile?.streak_weeks ? `${d.profile.streak_weeks} weeks` : 'New'} />
      </div>

      {/* Opening hours, holiday hours and website: changed here, checked on Google. */}
      <ListingSettings cardStyle={card} labelStyle={lbl} />

      {/* How posts and replies sound. Only for a shop with a retailers row (Stellar); renders nothing otherwise. */}
      <VoiceSettings cardStyle={card} labelStyle={lbl} />

      {/* Everything we have changed, with an Undo for each. */}
      <ChangesList cardStyle={card} labelStyle={lbl} supportEmail={tenant.supportEmail} />

      {/* Hands-off or Ask me first, and Pause. Shows nothing while HANDS_OFF_MODE is off. */}
      <AutomationChoice variant="settings" cardStyle={card} onChanged={() => window.location.reload()} />

      {/* Google connection */}
      <div style={{...card,animation:'fadeUp .5s .1s ease both'}}>
        <div style={lbl}>Google Connection</div>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between'}}>
          <div style={{display:'flex',alignItems:'center',gap:8}}>
            <span style={{width:8,height:8,borderRadius:'50%',background:d.lostAccess?'#D93025':V.green}}/>
            <span style={{fontSize:13,fontFamily:sans,color:V.text}}>{d.lostAccess?'Connection lost: press Reconnect':'Connected'}</span>
          </div>
          <button onClick={()=>window.location.href='/api/auth/callback/google?action=reconnect'} style={{background:V.card2,border:'none',borderRadius:10,padding:'7px 14px',fontSize:12,fontWeight:500,cursor:'pointer',fontFamily:sans,color:V.textMid}}>Reconnect</button>
        </div>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginTop:10}}>
          <div style={{fontSize:11,color:V.textSoft,fontFamily:sans}}>Profile: {d.profile?.business_name || '—'}</div>
          <button onClick={()=>window.location.href='/onboarding?select=1&return=settings'} style={{background:'none',border:'none',padding:0,fontSize:12,fontWeight:500,cursor:'pointer',fontFamily:sans,color:V.orange}}>Change listing</button>
        </div>
      </div>

      {/* Automation */}
      <div style={{...card,animation:'fadeUp .5s .15s ease both'}}>
        <div style={lbl}>Automation</div>
        <Toggle label="Auto-posting" desc="We write and publish a post to your Google profile every week" enabled={autoPost} loading={saving==='auto_post_enabled'} onChange={v=>{setAutoPost(v);save('auto_post_enabled',v)}} />
        <div style={{height:1,background:V.border,margin:'8px 0'}}/>
        <Toggle label="Auto-reply to reviews" desc="We reply to 4-5 star reviews automatically. Bad reviews need your approval." enabled={autoReply} loading={saving==='auto_reply_enabled'} onChange={v=>{setAutoReply(v);save('auto_reply_enabled',v)}} />
        <div style={{height:1,background:V.border,margin:'8px 0'}}/>
        <Toggle label="SMS notifications" desc="Monday stats, review alerts, and post confirmations" enabled={smsEnabled} loading={saving==='sms_enabled'} onChange={v=>{setSmsEnabled(v);save('sms_enabled',v)}} />
      </div>

      {/* Billing. On a free tenant there is no subscription to manage: the
          retailer has no Stripe customer, so "Manage Billing" opened a portal
          that could only fail. The section stays — silently dropping it would
          leave a retailer wondering whether they are being charged — but it
          states the arrangement instead of offering a control that does nothing. */}
      <div style={{...card,animation:'fadeUp .5s .2s ease both'}}>
        <div style={lbl}>{tenant.priceMonthlyGbp>0?'Subscription':'Cost'}</div>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:8}}>
          <div>
            <div style={{fontSize:14,fontWeight:600,fontFamily:sans}}>
              {tenant.priceMonthlyGbp>0 ? `${tenant.brandName} · £${tenant.priceMonthlyGbp}/month` : `${tenant.brandName} · Free`}
            </div>
            <div style={{fontSize:11,color:V.textSoft,marginTop:2,fontFamily:sans}}>
              {tenant.priceMonthlyGbp>0
                ? 'Cancel anytime · No contract'
                : `${tenant.fundedBy?`Paid for by ${tenant.fundedBy}`:'No cost to you'} · No card, no contract`}
            </div>
          </div>
        </div>
        {tenant.priceMonthlyGbp>0 && (
          <button onClick={handleBilling} disabled={saving==='billing'} style={{background:V.text,color:'white',border:'none',borderRadius:10,padding:'9px 16px',fontSize:13,fontWeight:500,cursor:'pointer',fontFamily:sans,width:'100%',opacity:saving==='billing'?.5:1}}>
            {saving==='billing'?'Opening...':'Manage Billing'}
          </button>
        )}
      </div>

      {/* Danger zone */}
      <div style={{...card,animation:'fadeUp .5s .25s ease both'}}>
        <div style={{...lbl,color:V.red}}>Danger Zone</div>
        {!showDelete ? (
          <button onClick={()=>setShowDelete(true)} style={{background:'none',border:'none',fontSize:13,color:V.textSoft,cursor:'pointer',padding:0,fontFamily:sans}}>Delete My Account</button>
        ) : (
          <div>
            <p style={{fontSize:13,color:V.textMid,lineHeight:1.5,margin:'0 0 10px',fontFamily:sans}}>This will permanently delete all your data, cancel your subscription, and disconnect your Google profile. Type <strong>DELETE</strong> to confirm.</p>
            <input value={deleteText} onChange={e=>setDeleteText(e.target.value)} placeholder="Type DELETE" style={{width:'100%',padding:'9px 12px',borderRadius:10,border:`2px solid rgba(217,48,37,0.2)`,fontSize:13,fontFamily:sans,color:V.text,outline:'none',background:'transparent',marginBottom:8}}/>
            <div style={{display:'flex',gap:8}}>
              <button onClick={handleDelete} disabled={deleteText!=='DELETE'||saving==='delete'} style={{background:V.red,color:'white',border:'none',borderRadius:10,padding:'9px 16px',fontSize:13,fontWeight:500,cursor:'pointer',fontFamily:sans,opacity:deleteText!=='DELETE'?.4:1}}>{saving==='delete'?'Deleting...':'Delete Everything'}</button>
              <button onClick={()=>{setShowDelete(false);setDeleteText('')}} style={{background:'none',border:'none',fontSize:13,color:V.textSoft,cursor:'pointer',fontFamily:sans}}>Cancel</button>
            </div>
          </div>
        )}
      </div>

      {/* Toast */}
      {toast&&<div style={{position:'fixed',bottom:24,left:'50%',transform:'translateX(-50%)',background:toast==='Failed'?V.red:V.green,color:'#fff',fontFamily:sans,fontSize:13,fontWeight:500,padding:'8px 20px',borderRadius:20,boxShadow:'0 4px 16px rgba(0,0,0,.15)',zIndex:1000}}>{toast}</div>}

      <div style={{height:40}}/>
    </>
  );
}

function InfoRow({label,value}:{label:string;value:string}) {
  return (
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'6px 0'}}>
      <span style={{fontSize:13,color:'#999',fontFamily:"'DM Sans',sans-serif"}}>{label}</span>
      <span style={{fontSize:13,fontWeight:500,color:'#1A1A1A',fontFamily:"'DM Sans',sans-serif"}}>{value}</span>
    </div>
  );
}

function Toggle({label,desc,enabled,loading,onChange}:{label:string;desc:string;enabled:boolean;loading:boolean;onChange:(v:boolean)=>void}) {
  return (
    <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',gap:16,padding:'6px 0'}}>
      <div style={{flex:1}}>
        <div style={{fontFamily:"'DM Sans',sans-serif",fontWeight:500,fontSize:14,color:'#1A1A1A',marginBottom:2}}>{label}</div>
        <div style={{fontFamily:"'DM Sans',sans-serif",fontSize:12,color:'#999',lineHeight:1.4}}>{desc}</div>
      </div>
      <button onClick={()=>onChange(!enabled)} style={{width:44,height:24,borderRadius:12,border:'none',cursor:'pointer',flexShrink:0,marginTop:2,background:enabled?'#2D7A4F':'#E0DDD8',position:'relative',opacity:loading?.5:1}}>
        <span style={{position:'absolute',top:2,left:enabled?22:2,width:20,height:20,borderRadius:10,background:'#fff',boxShadow:'0 1px 3px rgba(0,0,0,.15)',transition:'left .2s'}}/>
      </button>
    </div>
  );
}

/**
 * The shop's mobile number: optional, changeable, removable. It is only used
 * for texts, which are off unless the shop turns them on.
 */
/** Voice settings in Stellar's page rhythm; renders nothing when the voice questions are not on offer. */
function VoiceSettingsSection() {
  return <section className="sl-section sl-section--voice"><VoiceSettings cardStyle={{}} labelStyle={{}} /></section>;
}

function MobileRow({ initial, stellar }: { initial: string; stellar?: boolean }) {
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const sansF = "'DM Sans',sans-serif";
  const save = async (next: string) => {
    setBusy(true); setNote('');
    try {
      const res = await fetch('/api/account/delete', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone_number: next }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setNote(d.error === 'Not a valid UK mobile number' ? 'That does not look like a UK mobile number (07…).' : 'We could not save that. Please try again.'); }
      else { setSaved(next.replace(/\s/g, '')); setValue(next.replace(/\s/g, '')); setNote(next ? 'Saved.' : 'Removed. We will not text you.'); }
    } catch { setNote('We could not save that. Please try again.'); }
    setBusy(false);
  };
  if (stellar) {
    const same = value.replace(/\s/g, '') === saved;
    return (
      <div className="sl-stack">
        <label className="sl-label" htmlFor="sl-mobile" style={{ marginBottom: 0 }}>Mobile number (optional)</label>
        <div className="sl-row">
          <input id="sl-mobile" type="tel" className="sl-input" value={value} onChange={(e) => { setValue(e.target.value); setNote(''); }} placeholder="None" style={{ flex: '1 1 200px', maxWidth: 320 }} />
          <button type="button" className="sl-btn sl-btn--small" disabled={busy || same} onClick={() => save(value.trim())}>Save</button>
          {saved && <button type="button" className="sl-link" disabled={busy} onClick={() => save('')}>Remove</button>}
        </div>
        {note && <p role="status" className="sl-p">{note}</p>}
      </div>
    );
  }
  return (
    <div style={{ padding: '8px 0' }}>
      <label style={{ display: 'block', fontSize: 13, color: '#999', fontFamily: sansF, marginBottom: 4 }}>Mobile number (optional)</label>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input type="tel" value={value} onChange={(e) => { setValue(e.target.value); setNote(''); }} placeholder="None" aria-label="Mobile number"
          style={{ flex: '1 1 150px', minWidth: 0, fontFamily: sansF, fontSize: 16, padding: '9px 10px', borderRadius: 8, border: '1px solid rgba(0,0,0,0.12)', background: '#fff', color: '#1A1A1A', boxSizing: 'border-box' }} />
        <button disabled={busy || value.replace(/\s/g, '') === saved} onClick={() => save(value.trim())} style={{ fontFamily: sansF, fontSize: 14, fontWeight: 600, border: 'none', borderRadius: 8, padding: '9px 14px', background: '#1A1A1A', color: '#fff', cursor: 'pointer', opacity: busy || value.replace(/\s/g, '') === saved ? 0.4 : 1 }}>Save</button>
        {saved && <button disabled={busy} onClick={() => save('')} style={{ fontFamily: sansF, fontSize: 14, border: 'none', background: 'none', color: '#555', textDecoration: 'underline', cursor: 'pointer' }}>Remove</button>}
      </div>
      {note && <div role="status" style={{ fontSize: 13, color: '#555', fontFamily: sansF, marginTop: 4 }}>{note}</div>}
    </div>
  );
}
