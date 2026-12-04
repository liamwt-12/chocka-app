'use client';

import { useTenant } from '@/lib/tenant-context';
import { SHOP_MESSAGES } from '@/lib/ownership';
import { StellarMessage } from '@/components/stellar/Message';

const V = { bg:'#F0EDE8',card:'#FAFAF8',orange:'var(--brand-strong)',orangeLight:'var(--brand-strong-light)',text:'#1A1A1A',textSoft:'#999',border:'rgba(0,0,0,0.07)',shadow:'0 2px 12px rgba(0,0,0,0.06)' };
const sans = "'DM Sans',sans-serif";
const mono = "'DM Mono',monospace";
const barlow = "'Barlow Condensed',sans-serif";

export default function NoProfileClient() {
  const tenant = useTenant();
  if (tenant.slug === 'stellar') {
    return (
      <StellarMessage
        title={SHOP_MESSAGES.no_access.title}
        lines={[SHOP_MESSAGES.no_access.message, SHOP_MESSAGES.no_access.nextStep]}
        action={{ label: 'Try a different Google account', href: '/api/auth/callback/google?action=login' }}
        help={<>Stuck? Write to <a className="sl-inline-link" href={`mailto:${tenant.supportEmail}`}>{tenant.supportEmail}</a> or ask your Tarkett rep.</>}
      />
    );
  }
  return (
    <div style={{ minHeight:'100vh', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', padding:'1.5rem', background:V.bg, fontFamily:sans }}>
      <div style={{ width:'100%', maxWidth:380 }}>

        <div style={{ marginBottom:24 }}>
          <div style={{ fontFamily:mono, fontWeight:500, fontSize:14, letterSpacing:'0.12em', color:V.orange }}>{tenant.wordmark}</div>
        </div>

        <div style={{ background:V.card, borderRadius:16, padding:'28px 24px', boxShadow:V.shadow, marginBottom:16 }}>
          <div style={{ fontSize:32, marginBottom:12 }}>🔍</div>
          <h1 style={{ fontFamily:barlow, fontSize:28, fontWeight:800, textTransform:'uppercase', lineHeight:1.1, margin:'0 0 10px', color:V.text }}>
            No Google Business<br/>Profile found
          </h1>
          {/* Invited shops (the Stellar tenant, which has a data source) already have
              a listing; telling them to create one is wrong advice. They get the
              ownership-detection message instead (lib/ownership.ts). */}
          {tenant.dataSource ? (
            <>
              <p style={{ fontSize:14, color:V.text, lineHeight:1.6, margin:'0 0 8px', fontWeight:600 }}>{SHOP_MESSAGES.no_access.title}</p>
              <p style={{ fontSize:14, color:V.textSoft, lineHeight:1.6, margin:'0 0 8px' }}>{SHOP_MESSAGES.no_access.message}</p>
              <p style={{ fontSize:14, color:V.textSoft, lineHeight:1.6, margin:'0 0 20px' }}>{SHOP_MESSAGES.no_access.nextStep}</p>
              <a href="/api/auth/callback/google?action=login" style={{ display:'block', textAlign:'center', background:'var(--brand-strong)', color:'#fff', borderRadius:8, padding:'13px 20px', fontSize:14, fontWeight:600, textDecoration:'none', marginBottom:10 }}>
                Try a different Google account
              </a>
              <p style={{ fontSize:12, color:V.textSoft, lineHeight:1.6, margin:0 }}>Stuck? Email {tenant.supportEmail} or ask your Tarkett rep.</p>
            </>
          ) : (<>
          <p style={{ fontSize:14, color:V.textSoft, lineHeight:1.6, margin:'0 0 20px' }}>
            We couldn&apos;t find a Google Business Profile linked to that account. {tenant.brandName} needs a live GBP to work its magic.
          </p>

          <div style={{ background:V.bg, borderRadius:12, padding:'16px', marginBottom:20 }}>
            <p style={{ fontSize:13, fontWeight:600, color:V.text, margin:'0 0 10px' }}>Two ways to fix this:</p>
            <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
              <Step num="1" text="Try a different Google account — one that has a Business Profile attached." />
              <Step num="2" text="Create a free Google Business Profile at business.google.com, then come back and connect." />
            </div>
          </div>

          <a
            href="https://business.google.com/create"
            target="_blank"
            rel="noopener noreferrer"
            style={{ display:'block', textAlign:'center', background:'var(--brand-strong)', color:'#fff', borderRadius:8, padding:'13px 20px', fontSize:14, fontWeight:600, textDecoration:'none', marginBottom:10 }}
          >
            Create a Google Business Profile →
          </a>

          <a
            href="/api/auth/callback/google?action=login"
            style={{ display:'block', textAlign:'center', background:'#fff', color:'#1A1A1A', border:'1px solid rgba(0,0,0,0.07)', borderRadius:8, padding:'13px 20px', fontSize:14, fontWeight:500, textDecoration:'none' }}
          >
            Try a different Google account
          </a>
          </>)}
        </div>

        <p style={{ fontSize:11, color:'#999', textAlign:'center', lineHeight:1.6 }}>
          Takes about 5 minutes to set up a GBP on Google.<br/>Come straight back here once it&apos;s live.
        </p>
      </div>
    </div>
  );
}

function Step({ num, text }: { num: string; text: string }) {
  return (
    <div style={{ display:'flex', gap:12, alignItems:'flex-start' }}>
      <div style={{ width:22, height:22, borderRadius:'50%', background:'var(--brand-strong)', color:'white', fontSize:11, fontWeight:700, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0, marginTop:1 }}>{num}</div>
      <p style={{ fontSize:13, color:'#555', lineHeight:1.5, margin:0 }}>{text}</p>
    </div>
  );
}
