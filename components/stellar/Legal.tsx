/**
 * Stellar's terms and privacy pages, rendered from lib/stellar-legal.ts (the one
 * source shared with the static site). Server-safe.
 */
import { Page, Header, Footer, EndMark } from './ui';
import { LEGAL_UPDATED, type LegalDoc } from '@/lib/stellar-legal';

export function StellarLegalDoc({ doc }: { doc: LegalDoc }) {
  return (
    <Page header={<Header centre logoVariant="endorsed" logoHref="/" />} footer={<Footer links={[{ label: 'Privacy', href: '/privacy' }, { label: 'Terms', href: '/terms' }]} />} narrow>
      <article className="sl-section sl-legal-doc">
        <p className="sl-eyebrow">Stellar Local</p>
        <h1 className="sl-h1" style={{ marginTop: 12 }}>{doc.title}</h1>
        <p className="sl-p sl-muted" style={{ marginTop: 12 }}>Last updated {LEGAL_UPDATED}</p>
        <p className="sl-lead" style={{ marginTop: 24 }}>{doc.intro}</p>
        {doc.sections.map((s) => (
          <section key={s.id} id={s.id} style={{ marginTop: 40 }}>
            <h2 className="sl-h3">{s.heading}</h2>
            {(s.paragraphs || []).map((p, i) => <p key={i} className="sl-p" style={{ marginTop: 10 }}>{p}</p>)}
            {s.list && <ul className="sl-legal-list">{s.list.map((l) => <li key={l}>{l}</li>)}</ul>}
            {(s.after || []).map((p, i) => <p key={`a${i}`} className="sl-p" style={{ marginTop: 10 }}>{p}</p>)}
          </section>
        ))}
        <EndMark />
      </article>
    </Page>
  );
}
