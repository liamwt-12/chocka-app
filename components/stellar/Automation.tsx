'use client';
/**
 * "How would you like us to work?", Stellar's presentation. The state, the wording
 * (with its version) and every request stay in components/AutomationChoice.tsx;
 * this only draws them. The words a shop agrees to are shown exactly as the server
 * sends them. Nothing is selected in advance: two buttons, Hands-off the large one.
 */
import type { ReactNode } from 'react';
import { Btn } from './ui';

type Mode = 'hands_off' | 'ask_first';
export interface StellarAutomationProps {
  variant: 'onboarding' | 'settings';
  s: {
    enabled: boolean; mode: Mode; label: string; chosen: boolean; paused: boolean; held: boolean; permissionOn: string | null; offeredFirst: Mode;
    handsOff: { title: string; summary: string; points: string[]; permission: string; button: string; holdingReply: string };
    askFirst: { title: string; summary: string; points: string[]; button: string };
  };
  busy: boolean;
  changing: boolean;
  note: { ok: boolean; text: string } | null;
  choose: (m: Mode) => void;
  pause: (p: boolean) => void;
  setChanging: (c: boolean) => void;
  children?: ReactNode;
}

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });

function Status({ note }: { note: StellarAutomationProps['note'] }) {
  if (!note) return null;
  return <p role="status" className={note.ok ? 'sl-p sl-strong' : 'sl-error'} style={{ marginTop: 12 }}>{note.ok ? note.text : <>Problem: {note.text}</>}</p>;
}

export function StellarPausedOnly({ busy, pause, note, children }: { busy: boolean; pause: (p: boolean) => void; note: StellarAutomationProps['note']; children?: ReactNode }) {
  return (
    <>
      <div className="sl-box sl-stack">
        <h2 className="sl-h3">Paused</h2>
        <p className="sl-p sl-muted">Nothing is being posted or replied to. Press Resume when you are ready.</p>
        <Btn small disabled={busy} onClick={() => pause(false)}>Resume</Btn>
        <Status note={note} />
      </div>
      {children}
    </>
  );
}

export function StellarAutomation({ variant, s, busy, changing, note, choose, pause, setChanging, children }: StellarAutomationProps) {
  const chooser = (
    <div className="sl-stack-lg">
      <div className="sl-box sl-stack" style={{ borderWidth: 2 }}>
        <div className="sl-row" style={{ justifyContent: 'space-between' }}>
          <h3 className="sl-h2">{s.handsOff.title}</h3>
          {s.offeredFirst === 'hands_off' && <span className="sl-eyebrow" style={{ background: '#000', color: '#fff', padding: '4px 10px' }}>Recommended</span>}
        </div>
        <p className="sl-lead">{s.handsOff.summary}</p>
        <ul className="sl-list">{s.handsOff.points.map((p) => <li key={p}>{p}</li>)}</ul>
        <p className="sl-p sl-muted">The reply to a 1, 2 or 3 star review reads:</p>
        <blockquote className="sl-quote" style={{ borderLeft: '2px solid #000', paddingLeft: 16, margin: 0 }}>&ldquo;{s.handsOff.holdingReply}&rdquo;</blockquote>
        <p className="sl-p sl-strong">{s.handsOff.permission}</p>
        <Btn block disabled={busy} onClick={() => choose('hands_off')}>{s.handsOff.button}</Btn>
      </div>
      <div className="sl-stack">
        <h3 className="sl-h3">{s.askFirst.title}</h3>
        <p className="sl-p">{s.askFirst.summary}</p>
        <ul className="sl-list">{s.askFirst.points.map((p) => <li key={p} className="sl-muted">{p}</li>)}</ul>
        <Btn quiet small disabled={busy} onClick={() => choose('ask_first')}>{s.askFirst.button}</Btn>
      </div>
      <p className="sl-p sl-muted">You can change this, or pause everything, at any time in Settings.</p>
    </div>
  );

  if (changing || (variant === 'onboarding' && !s.chosen)) {
    return (
      <section className="sl-section" aria-labelledby="how-we-work">
        <h2 id="how-we-work" className="sl-h2">How would you like us to work?</h2>
        <p className="sl-p sl-muted" style={{ margin: '8px 0 24px' }}>Choose one. Nothing has been posted or changed yet.</p>
        {chooser}
        {changing && <p style={{ marginTop: 16 }}><button type="button" className="sl-link" disabled={busy} onClick={() => setChanging(false)}>Leave it as it is</button></p>}
        <Status note={note} />
      </section>
    );
  }

  return (
    <>
      <div className="sl-stack">
        <p className="sl-eyebrow">How we work for you</p>
        <h2 className="sl-h2">{s.paused ? 'Paused' : s.label}</h2>
        <p className="sl-p sl-muted">
          {s.paused ? 'Nothing is being posted or replied to. Press Resume when you are ready.'
            : s.mode === 'hands_off' ? `${s.handsOff.summary}${s.permissionOn ? ` You chose this on ${day(s.permissionOn)}.` : ''}`
            : s.askFirst.summary}
        </p>
        {!s.paused && s.mode === 'hands_off' && <p className="sl-p sl-muted">To undo something we have posted or replied, use the list of changes{variant === 'settings' ? ' on this page' : ' in Settings'}.</p>}
        {s.held && s.mode === 'hands_off' && <div className="sl-notice"><p className="sl-p">We will start once your listing has been checked. Until then nothing is posted or replied to.</p></div>}
        <div className="sl-row">
          {s.paused
            ? <Btn small disabled={busy} onClick={() => pause(false)}>Resume</Btn>
            : <Btn small quiet disabled={busy} onClick={() => pause(true)}>Pause everything</Btn>}
          {!changing && <button type="button" className="sl-link" disabled={busy} onClick={() => setChanging(true)}>Change how we work</button>}
        </div>
        <Status note={note} />
      </div>
      {s.mode === 'ask_first' && variant === 'onboarding' ? children : null}
    </>
  );
}
