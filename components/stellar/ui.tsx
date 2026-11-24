/**
 * Stellar Local building blocks. Stellar only; styled by app/stellar.css.
 * No hooks here, so every piece works in server and client components alike.
 */
import type { ReactNode, MouseEventHandler } from 'react';
import { STELLAR_LOGO, STELLAR_STAR, floorTiles, floorCaption } from '@/lib/stellar-brand';

type Tone = 'black' | 'white';

/** The logo, with the brand book's clear space applied as padding so nothing can sit inside it. */
export function Logo({ variant = 'app', tone = 'black', width = 150, href = null }: { variant?: 'endorsed' | 'app'; tone?: Tone; width?: number; href?: string | null }) {
  const w = Math.max(62, width);
  const pad = Math.round(w * STELLAR_LOGO.clearSpace);
  const img = <img src={STELLAR_LOGO[variant][tone]} alt={STELLAR_LOGO.alt} width={w} height={Math.round(w / STELLAR_LOGO.ratio)} />;
  const style = { padding: pad };
  return href ? <a className="sl-logo" href={href} style={style}>{img}</a> : <span className="sl-logo" style={style}>{img}</span>;
}

export interface NavItem { label: string; href: string; current?: boolean }

export function Header({ centre = false, nav, logoVariant = 'app', logoHref = null }: { centre?: boolean; nav?: NavItem[]; logoVariant?: 'endorsed' | 'app'; logoHref?: string | null }) {
  return (
    <header className={`sl-header${centre ? ' sl-header--centre' : ''}`}>
      <div className="sl-wrap sl-header-in">
        <Logo variant={logoVariant} href={logoHref} width={centre ? 160 : 140} />
        {nav && nav.length > 0 && (
          <nav className="sl-nav" aria-label="Main">
            <ul>{nav.map((n) => <li key={n.href}><a href={n.href} aria-current={n.current ? 'page' : undefined}>{n.label}</a></li>)}</ul>
          </nav>
        )}
      </div>
    </header>
  );
}

export function Footer({ links, note }: { links: { label: string; href: string }[]; note?: string }) {
  return (
    <footer className="sl-footer">
      <div className="sl-wrap sl-footer-in">
        {links.map((l) => <a key={l.href} className="sl-link" href={l.href}>{l.label}</a>)}
        {note ? <small>{note}</small> : null}
      </div>
    </footer>
  );
}

/** A whole page: skip link, header, main, footer. */
export function Page({ header, footer, children, narrow = false }: { header: ReactNode; footer?: ReactNode; children: ReactNode; narrow?: boolean }) {
  return (
    <div className="sl-page">
      <a className="sl-skip" href="#main">Skip to the content</a>
      {header}
      <main id="main" className={`sl-main sl-wrap${narrow ? ' sl-narrow' : ''}`} tabIndex={-1}>{children}</main>
      {footer}
    </div>
  );
}

interface BtnProps {
  children: ReactNode;
  href?: string;
  type?: 'button' | 'submit';
  quiet?: boolean;
  small?: boolean;
  block?: boolean;
  /** Full width on a phone, natural width from 640px. */
  blockPhone?: boolean;
  disabled?: boolean;
  onClick?: MouseEventHandler<HTMLButtonElement | HTMLAnchorElement>;
  className?: string;
  target?: string;
  rel?: string;
  pressed?: boolean;
  ariaLabel?: string;
  name?: string;
  value?: string;
}

export function Btn({ children, href, type = 'button', quiet, small, block, blockPhone, disabled, onClick, className = '', target, rel, pressed, ariaLabel, name, value }: BtnProps) {
  const cls = ['sl-btn', quiet && 'sl-btn--quiet', small && 'sl-btn--small', block && 'sl-btn--block', blockPhone && 'sl-btn--block-phone', className].filter(Boolean).join(' ');
  if (href && !disabled) return <a className={cls} href={href} onClick={onClick as any} target={target} rel={rel} aria-label={ariaLabel}>{children}</a>;
  return (
    <button className={cls} type={type} onClick={onClick as any} disabled={disabled} aria-pressed={pressed} aria-label={ariaLabel} name={name} value={value}>
      {children}
    </button>
  );
}

export function Eyebrow({ children, as: As = 'p' }: { children: ReactNode; as?: 'p' | 'h2' | 'h3' }) {
  return <As className="sl-eyebrow">{children}</As>;
}

export function Notice({ title, children, tone = 'plain', role }: { title?: ReactNode; children?: ReactNode; tone?: 'plain' | 'error'; role?: 'alert' | 'status' }) {
  return (
    <div className={`sl-notice${tone === 'error' ? ' sl-notice--error' : ''}`} role={role}>
      {title ? <p className="sl-notice-title">{tone === 'error' ? <span className="sr-only">Problem: </span> : null}{title}</p> : null}
      {children}
    </div>
  );
}

/** A round 1pt icon. Holds a star, or a short glyph such as a numeral. */
export function RoundIcon({ star = false, tone = 'black', children, small = false, label }: { star?: boolean; tone?: Tone; children?: ReactNode; small?: boolean; label?: string }) {
  return (
    <span className={`sl-ricon${small ? ' sl-ricon--sm' : ''}`} aria-hidden={label ? undefined : true} role={label ? 'img' : undefined} aria-label={label}>
      {star ? <img src={STELLAR_STAR[tone]} alt="" /> : children}
    </span>
  );
}

/** The one moment of delight: the brand's star closing a page, the way a feature article ends. */
export function EndMark({ tone = 'black' }: { tone?: Tone }) {
  return <div className="sl-end" aria-hidden="true"><img className="sl-endmark" src={STELLAR_STAR[tone]} alt="" /></div>;
}

export function BigScore({ n, size = 'lg' }: { n: number; size?: 'lg' | 'md' }) {
  return (
    <p className={`sl-big${size === 'md' ? ' sl-big--md' : ''}`}>
      <span className="sl-big-n">{n}</span>
      <span className="sl-big-of">out of 100</span>
    </p>
  );
}

/**
 * The floor of tiles for the CONNECTED score. One tile per point, in rows of ten.
 * Grey: the score when the shop connected. Black: points gained since. Dashed:
 * points there at the start and not now. Never fed the June public-data score.
 */
export function Floor({ now, start }: { now: number; start: number | null | undefined }) {
  const t = floorTiles(now, start);
  const tiles: string[] = [
    ...Array(t.base).fill('t-base'),
    ...Array(t.gained).fill('t-gain'),
    ...Array(t.lost).fill('t-lost'),
    ...Array(t.empty).fill(''),
  ];
  const caption = floorCaption(t);
  return (
    <figure style={{ margin: 0 }}>
      <div className="sl-floor" role="img" aria-label={`A floor of 100 tiles, ${t.now} laid. ${caption}`}>
        {tiles.map((c, i) => <i key={i} className={c || undefined} />)}
      </div>
      <figcaption>
        <ul className="sl-floor-key">
          {t.start === null
            ? <li><span className="sl-key t-base" aria-hidden="true" />{t.now} laid</li>
            : <>
                <li><span className="sl-key t-base" aria-hidden="true" />{Math.min(t.start, t.now)} when you connected</li>
                {t.gained > 0 && <li><span className="sl-key t-gain" aria-hidden="true" />{t.gained} since</li>}
                {t.lost > 0 && <li><span className="sl-key t-lost" aria-hidden="true" />{t.lost} fewer now</li>}
              </>}
        </ul>
        <p className="sl-p sl-muted" style={{ marginTop: 12 }}>{caption}</p>
      </figcaption>
    </figure>
  );
}
