import { redact } from './redact';
import type { Tenant } from './tenant';

/**
 * Texts are a Chocka feature. Stellar never texts: its privacy notice names no
 * SMS provider, and a Stellar shop is never asked for a mobile number to text.
 * Every text goes through sendSMS, which refuses a Stellar recipient; callers
 * check canText first so that nothing is composed or logged for a text that
 * would not go.
 */
export function textsAllowed(tenant: Pick<Tenant, 'slug'>): boolean {
  return tenant.slug !== 'stellar';
}

/** The account has texts on, a number to send to, and belongs to a brand that texts. */
export function canText(user: { sms_enabled?: boolean | null; phone_number?: string | null } | null | undefined, tenant: Pick<Tenant, 'slug'>): boolean {
  return !!user?.sms_enabled && !!user?.phone_number && textsAllowed(tenant);
}

const TWILIO_API = 'https://api.twilio.com/2010-04-01';

interface SendSMSParams {
  to: string;
  body: string;
  /** Whose text this is. Required, so no caller can forget the brand check. */
  tenant: Pick<Tenant, 'slug'>;
}

export async function sendSMS({ to, body, tenant }: SendSMSParams): Promise<string | null> {
  if (!textsAllowed(tenant)) {
    console.warn(`[sms] not sent: texts are off for ${tenant.slug}`);
    return null;
  }
  const accountSid = process.env.TWILIO_ACCOUNT_SID!;
  const authToken = process.env.TWILIO_AUTH_TOKEN!;
  const from = process.env.TWILIO_PHONE_NUMBER!;

  try {
    const res = await fetch(`${TWILIO_API}/Accounts/${accountSid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + Buffer.from(`${accountSid}:${authToken}`).toString('base64'),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ To: to, From: from, Body: body }),
    });

    if (!res.ok) {
      // Twilio's error quotes the number it refused. Keep the reason, not the number.
      console.error('Twilio SMS failed:', res.status, redact(await res.text()));
      return null;
    }

    const data = await res.json();
    return data.sid;
  } catch (err) {
    console.error('Twilio SMS error:', err);
    return null;
  }
}

// Log SMS to database
export async function logSMS(
  supabaseAdmin: any,
  userId: string,
  phoneNumber: string,
  messageType: string,
  messageBody: string,
  twilioSid: string | null
) {
  await supabaseAdmin.from('sms_log').insert({
    user_id: userId,
    phone_number: phoneNumber,
    message_type: messageType,
    message_body: messageBody,
    twilio_sid: twilioSid,
    status: twilioSid ? 'sent' : 'failed',
  });
}
