import { createHmac, timingSafeEqual } from 'crypto';
/**
 * What to tell a shop whose sign-in with Google did not finish, and what to
 * tell whoever is helping it. One place, so the shop's screen, /admin/pilot and
 * support all use the same words for the same thing.
 *
 * Every reason has: what happened (no blame), what to do next, and whether
 * trying again with the same invite will work.
 */
export type HelpReason = 'cancelled' | 'unticked' | 'no_listing' | 'wrong_account' | 'google_error' | 'unknown';

export const HELP_REASONS: HelpReason[] = ['cancelled', 'unticked', 'no_listing', 'wrong_account', 'google_error', 'unknown'];

export interface HelpText {
  /** Heading on the shop's screen. */
  title: string;
  /** One or two plain sentences: what happened. */
  what: string;
  /** What the shop should do now. */
  next: string[];
  /** The button. */
  button: string;
  /** For whoever is helping: the short label and what to suggest. */
  supportLabel: string;
  supportAction: string;
}

export const HELP: Record<HelpReason, HelpText> = {
  cancelled: {
    title: 'You stopped at Google\'s screen',
    what: 'Nothing has been connected and nothing has changed on your listing.',
    next: [
      'Google asks permission for us to "see, edit, create and delete your Google business listings". That is the one permission that lets us keep your listing up to date. It does not let us read your emails, your photos or your files.',
      'You stay the owner, and you can remove us at any time in Google.',
    ],
    button: 'Try again',
    supportLabel: 'Said no at Google',
    supportAction: 'Ring them. Explain that the permission only covers the shop\'s Google listing and can be removed at any time. Ask them to open the same link again and press Continue.',
  },
  unticked: {
    title: 'One box was left unticked',
    what: 'You signed in, but Google\'s screen had a box that needs ticking and it was left empty, so Google did not let us see your listing. Nothing has been connected.',
    next: [
      'Press the button below. On Google\'s screen, look for the line about "Google business listings" and tick the box beside it. On some phones you need to scroll down to see it.',
      'Then press Continue.',
    ],
    button: 'Try again and tick the box',
    supportLabel: 'Box not ticked',
    supportAction: 'Ask them to open the same link, and on Google\'s screen tick the box that mentions business listings before pressing Continue.',
  },
  no_listing: {
    title: 'That Google account does not look after your shop\'s listing',
    what: 'You signed in, but the Google account you used does not manage any shop on Google Maps. Nothing has been connected, and your link still works.',
    next: [
      'Most people have more than one Google account. Use the one you would use to reply to a review or change your opening times.',
      'If somebody else set up your listing (a relative, a web designer, a previous owner), forward your invitation to them and ask them to open it, or ask them to add you as a manager in Google.',
    ],
    button: 'Try a different Google account',
    supportLabel: 'Wrong Google account',
    supportAction: 'Ask who set the shop up on Google Maps. That person should open the same link and sign in. If nobody has access, the shop needs to claim its listing with Google first.',
  },
  wrong_account: {
    title: 'Not your shop?',
    what: 'The Google account you used looks after other listings, but not the one this invitation is for.',
    next: [
      'Sign in with the Google account that looks after this shop. Your link still works.',
      'If somebody else looks after the listing, forward your invitation to them.',
    ],
    button: 'Try a different Google account',
    supportLabel: 'Wrong Google account',
    supportAction: 'Ask them to open the same link and sign in with the Google account that manages this shop.',
  },
  google_error: {
    title: 'Google did not answer',
    what: 'We asked Google for your listing and it did not reply. Nothing is wrong with your account, and nothing has been connected yet.',
    next: ['This is nearly always temporary. Wait a minute and try again.'],
    button: 'Try again',
    supportLabel: 'Google error',
    supportAction: 'Ask them to open the same link and try again in a few minutes. If several shops report this at once, tell Stellar.',
  },
  unknown: {
    title: 'That did not work',
    what: 'Something went wrong while connecting. Nothing has changed on your listing.',
    next: ['Please try again. If it happens twice, tell us and we will sort it out.'],
    button: 'Try again',
    supportLabel: 'Did not finish',
    supportAction: 'Ask them to open the same link and try again.',
  },
};

/**
 * Stellar's words for the same six cases: plain, no blame, and always where the
 * listing is looked after (business.google.com, the account that owns or manages it).
 * The support labels and actions (for /admin/pilot) are shared with HELP.
 * For "no listing" we say plainly that we cannot tell why: Google does not say.
 */
export const STELLAR_HELP: Record<HelpReason, Pick<HelpText, 'title' | 'what' | 'next' | 'button'>> = {
  cancelled: {
    title: 'Nothing was connected',
    what: 'You stopped at Google\'s permission screen, so nothing has been connected and nothing on your listing has changed.',
    next: [
      'Google asks whether Stellar Local may look after your business listing. That is all it covers: we cannot see your emails, photos or files, and you can remove us at any time in your Google account.',
      'When you are ready, press the button and choose Continue on Google\'s screen.',
    ],
    button: 'Try again',
  },
  unticked: {
    title: 'One box on Google\'s screen was left empty',
    what: 'You signed in, but the box that lets us see your business listing was not ticked, so Google did not let us in. Nothing has been connected.',
    next: ['Press the button below. On Google\'s screen, tick the box next to the line about your business listings (on some phones it is further down), then press Continue.'],
    button: 'Try again and tick the box',
  },
  no_listing: {
    title: 'We could not find your shop on that Google account',
    what: 'The Google account you signed in with does not look after any business listing. Nothing has been connected, and your link still works.',
    next: [
      'Your listing is looked after at business.google.com, by whichever Google account owns or manages it. It is usually the one you use to reply to reviews or change your opening times.',
      'Not sure which account that is? Open business.google.com. If it shows your shop, that is the right account. If it asks you to add a business, try another of your Google accounts.',
      'If somebody else set up your listing, ask them to add you as an owner or manager there, or forward your invitation to them.',
    ],
    button: 'Try a different Google account',
  },
  wrong_account: {
    title: 'That Google account looks after a different listing',
    what: 'The account you signed in with manages other listings on Google, but not this shop\'s. Nothing has been connected, and your link still works.',
    next: [
      'Open business.google.com and see which of your Google accounts shows this shop. Sign in with that one.',
      'If somebody else looks after your listing, forward your invitation to them.',
    ],
    button: 'Try a different Google account',
  },
  google_error: {
    title: 'Google did not answer',
    what: 'We asked Google about your listing and it did not reply. Nothing is wrong with your account, and nothing has been connected yet.',
    next: ['This nearly always clears by itself. Wait a minute or two, then press the button.'],
    button: 'Try again',
  },
  unknown: {
    title: 'We could not tell what happened',
    what: 'Something stopped the connection part way, and this page was not told what. Nothing on your listing has changed.',
    next: ['Open the link in your invitation again and press Connect. If it stops again, write to us and say what you saw on Google\'s screen.'],
    button: 'Try again',
  },
};

/** The shop's words for a reason, by brand. Chocka keeps HELP. */
export function helpFor(why: HelpReason, tenantSlug: string): Pick<HelpText, 'title' | 'what' | 'next' | 'button'> {
  return tenantSlug === 'stellar' ? STELLAR_HELP[why] : HELP[why];
}

/** "jo@example.com" as "j…@example.com": enough to recognise, not enough to read out. */
export function maskEmail(email: string | null | undefined): string | null {
  const m = String(email || '').trim().match(/^([^@\s])[^@\s]*@([^@\s]+\.[^@\s]+)$/);
  return m ? `${m[1]}\u2026@${m[2]}` : null;
}

/**
 * Which Google account a shop just signed in with, for the "no listing" help pages
 * (Stellar only): masked, signed, and kept for ten minutes in a cookie, never in the
 * address. A cookie that fails its signature is ignored.
 */
export const HELP_ACCOUNT_COOKIE = 'stellar_help_account';
export const HELP_ACCOUNT_MAX_AGE = 600;
function helpSecret(): string | null { return process.env.SESSION_SECRET || process.env.CANCEL_HASH_SECRET || null; }
export function helpAccountValue(email: string | null | undefined, secret: string | null = helpSecret()): string | null {
  const masked = maskEmail(email);
  if (!masked || !secret) return null;
  const sig = createHmac('sha256', secret).update(`help-account:${masked}`).digest('hex').slice(0, 32);
  return `${Buffer.from(masked).toString('base64url')}.${sig}`;
}
export function readHelpAccount(value: string | null | undefined, secret: string | null = helpSecret()): string | null {
  const [b64, sig] = String(value || '').split('.');
  if (!b64 || !sig || !secret) return null;
  const masked = Buffer.from(b64, 'base64url').toString('utf8');
  const want = createHmac('sha256', secret).update(`help-account:${masked}`).digest('hex').slice(0, 32);
  return sig.length === want.length && timingSafeEqual(Buffer.from(sig), Buffer.from(want)) ? masked : null;
}

/** The help lines with business.google.com as a link (Stellar pages). */
export const BUSINESS_SITE = 'business.google.com';
export function splitForLink(line: string): Array<{ text: string; link?: string }> {
  const i = line.indexOf(BUSINESS_SITE);
  if (i < 0) return [{ text: line }];
  return [{ text: line.slice(0, i) }, { text: BUSINESS_SITE, link: 'https://business.google.com' }, ...splitForLink(line.slice(i + BUSINESS_SITE.length))].filter((x) => x.text);
}

export function isHelpReason(x: unknown): x is HelpReason {
  return typeof x === 'string' && (HELP_REASONS as string[]).includes(x);
}

/** The address of the help page for this reason, carrying the shop's signed invite reference when there is one. */
export function helpPath(why: HelpReason, inviteRef?: string | null): string {
  return `/connect-help?why=${why}${inviteRef ? `&invite=${encodeURIComponent(inviteRef)}` : ''}`;
}
