import { getRequestTenant } from '@/lib/tenant-request';
import { StellarLegalDoc } from '@/components/stellar/Legal';
import { STELLAR_TERMS } from '@/lib/stellar-legal';

// Resolved per request, not per process — see the note in app/privacy/page.tsx.
export default function TermsPage() {
  const t = getRequestTenant();
  // Stellar has its own terms and privacy notice, one source shared with the static site (lib/stellar-legal.ts).
  if (t.slug === 'stellar') return <StellarLegalDoc doc={STELLAR_TERMS} />;
  // Written for a paid subscription. On a free tenant the payment terms describe
  // a transaction that does not exist — see the note in app/privacy/page.tsx.
  const paid = t.priceMonthlyGbp > 0;
  const page = (
    <div className="max-w-2xl mx-auto px-6 py-16">
      <a href="/" className="text-brand font-extrabold text-xl">{t.brandName}</a>
      <h1 className="text-3xl font-extrabold text-charcoal mt-8 mb-8">Terms of Service</h1>

      <div className="prose prose-gray text-sm leading-relaxed text-gray-500 space-y-6">
        <p>Last updated: March 2026</p>

        <h2 className="text-lg font-bold text-charcoal mt-8">The service</h2>
        <p>
          {t.brandName} manages your Google Business Profile on your behalf. This includes writing and
          publishing posts, replying to reviews, and sending you performance updates via SMS and email.
          {paid
            ? 'By subscribing, you authorise us to take these actions using your Google account.'
            : 'By connecting your Google account, you authorise us to take these actions using it.'}
        </p>

        {!paid && t.fundedBy && (
          <>
            <h2 className="text-lg font-bold text-charcoal mt-8">Who provides this, and who pays for it</h2>
            {/*
              NEEDS YOUR CONFIRMATION BEFORE GOING LIVE — this describes a
              commercial arrangement, and the second sentence is a factual claim
              about what the funder does and does not receive. Drafted from what
              the codebase shows (invoicing is against active user counts,
              reconciled by hand) but that is an inference about billing, not a
              statement of an agreed data-sharing position. It is included rather
              than omitted because "my supplier is paying for this — can they see
              my reviews?" is the first question a retailer will ask, and silence
              is a worse answer than a checked one.
            */}
            <p>
              {t.brandName} is operated by {t.legalEntity}. {t.fundedBy} pays for it on your behalf
              and is not otherwise involved: {t.fundedBy} is not a party to these terms, does not
              operate the service, and does not decide what happens to your data.
            </p>
            {/* Rewritten 2026-11-14 to match /privacy: invoices name each live
                retailer and the agreed console shows each participating
                retailer's health, so "only a head count" was no longer true.
                DRAFT wording, needs solicitor review before deployment. */}
            <p>
              {t.fundedBy} is told that you use the service, because it is invoiced for each retailer
              taking part, and it can see a summary of how your Google listing is doing, such as your
              presence score and whether posts and review replies are going out. It is not given your
              contact details, your phone number, the text of your reviews or anything about your
              customers. Your relationship with {t.fundedBy} is unaffected by whether you use this
              service, or stop using it.
            </p>
          </>
        )}

        <h2 className="text-lg font-bold text-charcoal mt-8">Your responsibilities</h2>
        <p>
          You must have a verified Google Business Profile. You must provide a valid UK mobile number.
          You are responsible for reviewing and approving content we flag for your attention (e.g.
          negative review replies). You must not use the service for any unlawful purpose.
        </p>

        <h2 className="text-lg font-bold text-charcoal mt-8">{paid ? 'Payments' : 'Cost'}</h2>
        {paid ? (
          <p>
            Subscriptions are billed monthly or annually via Stripe. You can cancel anytime from your
            settings or the Stripe billing portal. Refunds are not provided for partial billing periods.
            We may change our pricing with 30 days notice.
          </p>
        ) : (
          <p>
            {t.brandName} is free to you{t.fundedBy ? `. ${t.fundedBy} funds the service` : ''}. There is
            no subscription, no payment details are collected, and you will not be charged. If that
            ever changes we will tell you at least 30 days beforehand, and it would take your
            agreement — we cannot start charging an account that has never given us a payment method.
          </p>
        )}

        <h2 className="text-lg font-bold text-charcoal mt-8">AI-generated content</h2>
        <p>
          Posts and review replies are generated by AI and published on your behalf. While we take
          care to produce appropriate content, you are ultimately responsible for content published
          to your Google profile. You can preview and cancel any post before it goes live.
        </p>

        <h2 className="text-lg font-bold text-charcoal mt-8">Liability</h2>
        <p>
          {t.brandName} is provided &quot;as is&quot;. We do not guarantee specific results (e.g. ranking improvements,
          call volume increases). Our liability is limited to the fees you have paid in the 12 months
          prior to any claim.
        </p>

        <h2 className="text-lg font-bold text-charcoal mt-8">{paid ? 'Cancellation' : 'Stopping'}</h2>
        <p>
          {paid ? 'You can cancel at any time.' : 'You can stop at any time, and remove our access from your Google account directly.'}
          {' '}On {paid ? 'cancellation' : 'stopping'}, we stop all automated actions on your Google
          profile. Your data is retained for 30 days in case you return, then permanently deleted.
        </p>

        <h2 className="text-lg font-bold text-charcoal mt-8">Contact</h2>
        <p>
          {t.legalEntity} · {t.supportEmail}
        </p>
      </div>
    </div>
  );
  return page;
}
