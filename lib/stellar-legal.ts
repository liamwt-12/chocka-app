/**
 * Stellar Local's terms and privacy notice: ONE SOURCE for the app pages
 * (app/terms, app/privacy on the Stellar host), the static site pages
 * (stellar-site/terms, stellar-site/privacy, written by
 * scripts/build-stellar-legal.ts) and the wording review document.
 *
 * Wording version 2026-12-24, dated (it replaced 2026-12-23, 2026-12-22, 2026-12-04, 2026-12-03 and
 * 2026-11-24-draft; no shop accepted any of them: TERMS_ACCEPTANCE has never been
 * on). TERMS_ACCEPTANCE stays off until the wording is signed off
 * (docs/wording-review.md lists the points to check).
 *
 * Rules for the words: plain English, UK spelling, no dashes, never the word
 * "free", nothing about how long the service lasts, nothing implying it is
 * permanent or temporary.
 */

export const LEGAL_VERSION = '2026-12-24';
export const LEGAL_UPDATED = '24 December 2026';
export const PROVIDER = 'Useful for Humans Ltd';

/**
 * The company behind Stellar Local, as UK company law asks a website to show it.
 * The registered office is also the LEGAL_REGISTERED_ADDRESS setting (emails read
 * that setting; these pages, and the static site, read this). Keep the two the same.
 * number: the company number exactly as on Companies House. null until supplied:
 * the line leaves it out rather than guess.
 */
export const COMPANY: { name: string; number: string | null; registeredIn: string; registeredOffice: string } = {
  name: PROVIDER,
  number: '17091076',
  registeredIn: 'England and Wales',
  registeredOffice: 'Unit 82a James Carter Road, Bury St Edmunds, IP28 7DE',
};

/** A UK postcode at the end of an address, with a no-break space inside it, so it never wraps across two lines. */
export function keepPostcodeTogether(address: string): string {
  return address.replace(/\b([A-Z]{1,2}\d[A-Z\d]?) (\d[A-Z]{2})$/, '$1\u00a0$2');
}

/** "Useful for Humans Ltd is a company registered in England and Wales (company number ...). Registered office: ..." */
export function companyLine(c: typeof COMPANY = COMPANY): string {
  return `${c.name} is a company registered in ${c.registeredIn}${c.number ? ` (company number ${c.number})` : ''}. Registered office: ${keepPostcodeTogether(c.registeredOffice)}.`;
}

export interface LegalSection { id: string; heading: string; paragraphs?: string[]; list?: string[]; after?: string[] }
export interface LegalDoc { title: string; intro: string; sections: LegalSection[] }

/** What Tarkett receives about a shop that has joined, and what it never receives. Used in both documents. */
export const TARKETT_RECEIVES = [
  'your shop\'s name and the details on your Google listing',
  'your score, how it changes over time, and which jobs on your listing are still to be done (for example, services not listed or reviews without a reply)',
  'what we do on your listing: posts, review replies and changes',
  'your review ratings',
  'your Google performance figures: calls, direction requests, website clicks and searches',
  'how your shop is doing compared with the other shops in Tarkett\'s programme, including a league of shops by score, which Tarkett sees in its own online console (other shops never see it)',
];
export const TARKETT_NEVER = [
  'your customers\' details',
  'any list of customers you give us for review requests',
  'your Google login details',
];

export const STELLAR_TERMS: LegalDoc = {
  title: 'Terms of service',
  intro: 'These terms are between your shop and us. Please read them before you connect your Google listing. If anything here is unclear, write to hello@stellarlocal.co.uk.',
  sections: [
    { id: 'who', heading: 'Who we are', paragraphs: [
      `Stellar Local is run by ${PROVIDER} ("we", "us"). Tarkett arranges for retailers in its programme to use Stellar Local. Tarkett is not a party to these terms and does not run the service.`,
    ] },
    { id: 'cost', heading: 'Who pays', paragraphs: [
      'Tarkett currently covers the cost of Stellar Local for retailers in its programme. We will never charge your shop for anything unless you have agreed to it first.',
      'Whether you use Stellar Local, or stop using it, does not affect your relationship with Tarkett.',
    ] },
    { id: 'what', heading: 'What we do', paragraphs: [
      'With your permission, we look after your shop\'s Google listing: the panel customers see when they search for you on Google or Google Maps. We:',
    ], list: [
      'suggest changes to your listing, and make only the ones you tick',
      'write short posts for your listing',
      'reply to reviews',
      'send you a report each month',
      'keep a record of every change we make, which you can undo yourself',
    ], after: [
      'How much we do without asking you first is your choice (see "How you choose to work").',
    ] },
    { id: 'how', heading: 'How you choose to work', paragraphs: [
      'You choose once, and you can change your mind at any time in Settings.',
      'Ask me first: posts and review replies are off until you turn them on. Every post then waits for your yes, and if you do nothing it does not go up. If you turn on replies, we answer 4 and 5 star reviews for you. A reply to a 1, 2 or 3 star review always waits for you.',
      'Hands-off: we post and reply without asking you first. Before each post goes up we email it to your shop\'s own address, in plain text, with a link to cancel it. We email you each review reply we post, with a link to undo it. A reply to a 1, 2 or 3 star review is always the same short, polite message asking the customer to contact you.',
      'If you leave Hands-off, posts and replies are turned off until you turn on the ones you want. Whichever you choose, a listing that is waiting for a check, by Google or by us, stays on hold until the check is done.',
    ] },
    { id: 'permission', heading: 'Your permission', paragraphs: [
      'By connecting your Google listing and accepting these terms, you allow us to act on your listing as described here, in your shop\'s name, using the details you have given us. You can withdraw that permission at any time by removing our access in your Google account, or by deleting your account in Settings.',
    ] },
    { id: 'responsible', heading: 'You remain responsible for your listing', paragraphs: [
      'Stellar Local posts and replies in your shop\'s name, using the details you gave us. Your listing is still yours, and you are responsible for it. Please check what we publish, and tell us straight away if anything is wrong. You can undo any change we make yourself, in Settings.',
      'You need a Google Business Profile for your shop that you are allowed to manage. You must not use the service for anything unlawful.',
    ] },
    { id: 'ai', heading: 'Posts and replies written with AI', paragraphs: [
      'We write posts and replies to good reviews with the help of an AI model, using the details on your listing and the answers you give us about how your shop sounds. We do not let it invent offers, prices, awards or customer stories. A reply to a 1, 2 or 3 star review is never written by AI: it is always the same fixed wording.',
    ] },
    { id: 'requests', heading: 'Review requests', paragraphs: [
      'If your shop uses review requests, you give us the first name and email address of customers you would like to ask for a review, and we send each one email from you. Before you give us anyone, you confirm that they are your own customers and have not told you they do not want to hear from you.',
      'For this, your shop decides who is asked (the data controller), and we send the emails for you (the data processor). We keep our own do-not-email list of people who have asked not to be contacted, and we never email anyone on it, for any shop.',
    ] },
    { id: 'tarkett', heading: 'What Tarkett receives', paragraphs: [
      'When your shop joins, Tarkett receives:',
    ], list: TARKETT_RECEIVES, after: [
      `Tarkett never receives ${TARKETT_NEVER.slice(0, -1).join(', ')} or ${TARKETT_NEVER[TARKETT_NEVER.length - 1]}. You accept this when you join.`,
    ] },
    { id: 'results', heading: 'No promised results', paragraphs: [
      'We work hard to keep your listing complete and up to date, but we cannot promise any result, such as more calls, visits, reviews or a higher place in Google\'s results. Google decides how it shows listings.',
    ] },
    { id: 'liability', heading: 'Our liability', paragraphs: [
      'Nothing in these terms limits any liability that the law does not allow us to limit. Otherwise, our total liability to your shop is limited to the amount, if any, your shop has paid us in the 12 months before the claim.',
    ] },
    { id: 'stopping', heading: 'Stopping', paragraphs: [
      'You can stop at any time: remove our access in your Google account, or delete your account in Settings. We then stop everything we do on your listing. Changes we have already made stay on your listing unless you undo them first.',
      'When you delete your account, we delete it and everything attached to it within 30 days. The privacy notice explains what we keep and why.',
    ] },
    { id: 'changes', heading: 'Changes to these terms', paragraphs: [
      'If we change these terms we will tell you before the change takes effect. If you do not accept the change, you can stop using the service.',
    ] },
    { id: 'contact', heading: 'Contact', paragraphs: [
      companyLine(),
      'hello@stellarlocal.co.uk',
    ] },
  ],
};

export const STELLAR_PRIVACY: LegalDoc = {
  title: 'Privacy notice',
  intro: `This notice explains what information Stellar Local holds, why, who sees it, and your rights under UK data protection law. Stellar Local is run by ${PROVIDER}, which is responsible for your information as described here.`,
  sections: [
    { id: 'hold', heading: 'What we hold', list: [
      'Your account: your name and email address from your Google sign-in.',
      'Your Google listing: its details (name, address, opening hours, description, services and categories), its reviews and our replies, and the performance figures Google provides (calls, direction requests, website clicks, views and searches).',
      'What we do: every post, reply and change we make, with what it replaced, so it can be undone.',
      'Your choices: how you chose to work (Hands-off or Ask me first) and your acceptance of the terms, each with the time and the version of the wording you saw.',
      'Your answers about how your shop sounds, if you give them.',
      'Your score: our assessment of your listing, out of 100, each time we measure it.',
    ] },
    { id: 'source', heading: 'Where your business details came from', paragraphs: [
      'We held a record about your business before you joined, and you did not give it to us. In June 2026 we took a copy of Tarkett\'s public UK store locator (home.tarkett.co.uk/en_GB/store-locator). From it we hold your business name, the town and country you trade in, your address, postcode and map position, your website address and, where Tarkett published one, a contact email address.',
      'We then looked up your Google listing and recorded your Google rating, how many reviews and photos it has, whether it links to a website and an identifier for the listing, and from those a score. That score is our own assessment. Google does not publish it and neither does Tarkett.',
      'Our lawful basis is legitimate interests: we need to know which retailers are in Tarkett\'s programme, and how their Google listings look, in order to offer them the service. You can object at any time, without giving a reason and without having an account, and we will remove your record. Write to privacy@stellarlocal.co.uk.',
      'Until your shop joins, nobody outside Stellar Local is given your score or anything we recorded about your listing.',
    ] },
    { id: 'use', heading: 'How we use it', paragraphs: [
      'Only to run Stellar Local for your shop: to read your listing, suggest changes, make the ones you allow, post and reply as you have chosen, keep the record that lets you undo anything, and send your monthly report. We do not sell your information and we do not use it for advertising.',
    ] },
    { id: 'staff-view', heading: 'When we look at your dashboard', paragraphs: [
      'People who work on Stellar Local can look at a read-only summary of your shop\'s dashboard, to help you, fix problems and check the service is working. It shows your shop\'s name and town, when it joined and whether it is connected to Google, your score, your Google figures, your posts, the changes we have made, and how you have chosen to work, including whether you have paused. They cannot change anything from it, and we keep a record of each time it is opened.',
    ] },
    { id: 'google', heading: 'Your Google account', paragraphs: [
      'When you connect, Google asks your permission for us to manage your business listing. We cannot see your emails, photos, files or calendar. We store the access Google gives us in encrypted form, and you can remove it at any time at myaccount.google.com/permissions.',
    ] },
    { id: 'tarkett', heading: 'What Tarkett receives', paragraphs: [
      'When your shop joins, Tarkett receives:',
    ], list: TARKETT_RECEIVES, after: [
      'Your Google performance figures include up to 18 months from before you joined Stellar Local.',
      'Before your shop joins, Tarkett can see how far joining has got: whether a link to join has been made for your shop, whether it has been opened and when, and, if someone tried to connect and could not, the reason (for example, that the Google account had no shop listing).',
      `Tarkett never receives ${TARKETT_NEVER.slice(0, -1).join(', ')} or ${TARKETT_NEVER[TARKETT_NEVER.length - 1]}. You accept this when you join.`,
    ] },
    { id: 'requests', heading: 'Review requests', paragraphs: [
      'If your shop uses review requests, the shop is the controller of its customers\' details and we process them for the shop. We keep the do-not-email list ourselves, as the controller of that list.',
      'We keep: a record of each email sent for 30 days; a record that a shop has already asked a customer, for 12 months, so nobody is asked twice; and the do-not-email list, with no end date. All three are kept as one-way codes made from the email address, not the address itself. Customer addresses are deleted once the emails have been sent.',
      'If someone on the do-not-email list asks us to erase their information, we keep only the one-way code, because it is the minimum we need to make sure they are never emailed again.',
      'We count how many times the review link in each send is opened, as one number for the whole send, never for any one customer, so your shop can see how its asks did.',
    ] },
    { id: 'processors', heading: 'Who helps us', paragraphs: [
      'We use: Supabase (our database), Netlify (hosting the app), Google (your listing), Anthropic (the AI model that helps write posts and replies) and Resend (sending email). Each handles information only to provide its part of the service.',
    ] },
    { id: 'decisions', heading: 'Automated decisions', paragraphs: [
      'We do not make decisions about you, by computer alone, that have legal or similarly significant effects. Your score is an assessment of a listing, not a decision about you.',
    ] },
    { id: 'retention', heading: 'How long we keep it', paragraphs: [
      'We keep your account information while your account is open. When you delete it, we delete your account and everything attached to it within 30 days, except the record of changes we made to your listing. We keep that, without your name or email address, so that any change can still be traced or put back.',
      'The record of your business described above is separate from your account and is not deleted with it, because it is a record of Tarkett\'s retailer programme. We review it by hand. If you want it erased too, write to privacy@stellarlocal.co.uk. You do not need an account to ask.',
    ] },
    { id: 'rights', heading: 'Your rights', paragraphs: [
      'You can ask to see, correct, delete or take a copy of your information, and you can object to us holding your business details at all. You can delete your account in Settings at any time. For anything else, write to privacy@stellarlocal.co.uk.',
      'You can also complain to the Information Commissioner\'s Office at ico.org.uk/make-a-complaint. We would rather you told us first, but you do not have to.',
    ] },
    { id: 'contact', heading: 'Contact', paragraphs: [
      companyLine(),
      'privacy@stellarlocal.co.uk',
    ] },
  ],
};

/** The terms tick at onboarding, and the plain disclaimer beside it. */
export const TERMS_ACCEPTANCE = {
  version: LEGAL_VERSION,
  label: 'I have read and accept the terms, including what Tarkett receives',
  disclaimer: 'Stellar Local posts and replies in your shop\'s name, using the details you gave us. You remain responsible for your listing, so please check what we publish.',
} as const;
