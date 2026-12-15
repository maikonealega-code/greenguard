/**
 * Gmail Authentication Code (6-digit OTP) helper powered by EmailJS.
 *
 * Requires `EXPO_PUBLIC_EMAILJS_OTP_TEMPLATE_ID` in `.env.local` (and optionally
 * `EXPO_PUBLIC_EMAILJS_OTP_SERVICE_ID` / `EXPO_PUBLIC_EMAILJS_PUBLIC_KEY`,
 * defaulting to the existing GreenGuard EmailJS service & public key).
 */

const DEFAULT_EMAILJS_SERVICE_ID = 'service_xp5qtbj';
const DEFAULT_EMAILJS_PUBLIC_KEY = 'Ejdj-UYJuNzV5ztPk';
const EMAILJS_SEND_ENDPOINT = 'https://api.emailjs.com/api/v1.0/email/send';

function getEmailJsConfig() {
  const serviceId =
    process.env.EXPO_PUBLIC_EMAILJS_OTP_SERVICE_ID?.trim() || DEFAULT_EMAILJS_SERVICE_ID;
  const templateId = process.env.EXPO_PUBLIC_EMAILJS_OTP_TEMPLATE_ID?.trim() || '';
  const publicKey =
    process.env.EXPO_PUBLIC_EMAILJS_PUBLIC_KEY?.trim() || DEFAULT_EMAILJS_PUBLIC_KEY;

  return { serviceId, templateId, publicKey };
}

/**
 * Returns true when an EmailJS OTP template ID has been configured so a real
 * 6-digit authentication code can be delivered to the resident's Gmail.
 */
export function isGmailOtpConfigured(): boolean {
  const { serviceId, templateId, publicKey } = getEmailJsConfig();
  return Boolean(serviceId && templateId && publicKey);
}

/** Generates a 6-digit numeric verification code as a string. */
export function generateOtpCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export interface SendGmailOtpResult {
  sent: boolean;
  notConfigured?: boolean;
  error?: string;
}

/** Sends the 6-digit OTP code via EmailJS when configured. */
export async function sendGmailOtpCode(params: {
  toEmail: string;
  toName: string;
  code: string;
}): Promise<SendGmailOtpResult> {
  const { serviceId, templateId, publicKey } = getEmailJsConfig();

  if (!templateId) {
    return {
      sent: false,
      notConfigured: true,
      error:
        'EmailJS OTP template ID (EXPO_PUBLIC_EMAILJS_OTP_TEMPLATE_ID) is not configured yet.',
    };
  }

  try {
    const response = await fetch(EMAILJS_SEND_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://greenguard.local',
      },
      body: JSON.stringify({
        service_id: serviceId,
        template_id: templateId,
        user_id: publicKey,
        template_params: {
          to_email: params.toEmail,
          email: params.toEmail,
          to_name: params.toName || 'Buug Resident',
          otp_code: params.code,
          passcode: params.code,
          app_name: 'GreenGuard Buug',
        },
      }),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      return {
        sent: false,
        error: text || `EmailJS returned status ${response.status}`,
      };
    }

    return { sent: true };
  } catch (err) {
    return {
      sent: false,
      error: err instanceof Error ? err.message : 'Unable to send verification code.',
    };
  }
}
