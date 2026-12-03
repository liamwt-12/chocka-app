/**
 * Stellar's terms and privacy pages, rendered from lib/stellar-legal.ts (the one
 * source shared with the static site). Server-safe.
 */
import { Page, Header, Footer, EndMark } from './ui';
import type { ReactNode } from 'react';
import { LEGAL_UPDATED, type LegalDoc } from '@/lib/stellar-legal';

/** The same links as the static pages (scripts/build-stellar-legal.ts): email addresses, Google's permissions page and the ICO. */
const LINKS: Array<[RegExp, (m: string) => string]> = [
  [/(?:hello|privacy)@stellarlocal\.co\.uk/, (m) => `mailto:${m}`],
  [/myaccount\.google\.com\/permissions/, () => 'https://myaccount.google.com/permissions'],
  [/ico\.org\.uk\/make-a-complaint/, () => 'https://ico.org.uk/make-a-complaint/'],
];
const ANY = new RegExp(LINKS.map(([r]) => r.source).join('|'), 'g');

export function linkify(text: string): ReactNode[] {
  const out: ReactNode[] = []; let last = 0;
  for (const m of Array.from(text.matchAll(ANY))) {
    const href = LINKS.find(([r]) => new RegExp(`^(?:${r.source})$`).test(m[0]))![1](m[0]);
    out.push(text.slice(last, m.index), <a key={m.index} className="sl-inline-link" href={href}>{m[0]}</a>);
    last = m.index! + m[0].length;
  }
  out.push(text.slice(last));
  return out.filter((x) => x !== '');
}

export function StellarLegalDoc({ doc }: { doc: LegalDoc }) {
  return (
    <Page header={<Header centre logoVariant="endorsed" logoHref="/" />} footer={<Footer links={[{ label: 'Privacy', href: '/privacy' }, { label: 'Terms', href: '/terms' }]} />} narrow>
      <article className="sl-section sl-legal-doc">
        <p className="sl-eyebrow">Stellar Local</p>
        <h1 className="sl-h1" style={{ marginTop: 12 }}>{doc.title}</h1>
        <p className="sl-p sl-muted" style={{ marginTop: 12 }}>Last updated {LEGAL_UPDATED}</p>
        <p className="sl-lead" style={{ marginTop: 24 }}>{linkify(doc.intro)}</p>
        {doc.sections.map((s) => (
          <section key={s.id} id={s.id} style={{ marginTop: 40 }}>
            <h2 className="sl-h3">{s.heading}</h2>
            {(s.paragraphs || []).map((p, i) => <p key={i} className="sl-p" style={{ marginTop: 10 }}>{linkify(p)}</p>)}
            {s.list && <ul className="sl-legal-list">{s.list.map((l) => <li key={l}>{linkify(l)}</li>)}</ul>}
            {(s.after || []).map((p, i) => <p key={`a${i}`} className="sl-p" style={{ marginTop: 10 }}>{linkify(p)}</p>)}
          </section>
        ))}
        <EndMark />
      </article>
    </Page>
  );
}
