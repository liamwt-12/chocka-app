/**
 * Simple Stellar pages: a message with one action (connect help, no listing found,
 * not found, something went wrong), and the wrapper for the legal pages.
 * Server-safe: no hooks.
 */
import type { ReactNode } from 'react';
import { Page, Header, Footer, Btn, Eyebrow, EndMark } from './ui';

const footer = <Footer links={[{ label: 'Privacy', href: '/privacy' }, { label: 'Terms', href: '/terms' }]} />;

export function StellarMessage({ eyebrow, title, lines, action, quietAction, help }: {
  eyebrow?: string; title: string; lines: ReactNode[]; action?: { label: string; href: string }; quietAction?: { label: string; href: string }; help?: ReactNode;
}) {
  return (
    <Page header={<Header centre logoVariant="endorsed" logoHref="/" />} footer={footer} narrow>
      <section className="sl-section sl-stack-lg" style={{ paddingTop: 56 }}>
        {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
        <h1 className="sl-h1">{title}</h1>
        {lines.map((l, i) => <p key={i} className={i === 0 ? 'sl-lead' : 'sl-p'}>{l}</p>)}
        {(action || quietAction) && (
          <div className="sl-row">
            {action && <Btn href={action.href} blockPhone>{action.label}</Btn>}
            {quietAction && <a className="sl-link" href={quietAction.href}>{quietAction.label}</a>}
          </div>
        )}
        {help ? <p className="sl-p sl-muted">{help}</p> : null}
        <EndMark />
      </section>
    </Page>
  );
}

/** The privacy and terms pages: the same words, in Stellar's type. */
export function StellarLegal({ children }: { children: ReactNode }) {
  return <Page header={<Header centre logoVariant="endorsed" logoHref="/" />} footer={footer}><div className="sl-legal">{children}</div></Page>;
}
