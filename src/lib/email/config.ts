// Central email settings. Every form notification goes to ADMIN_EMAIL.
import { Resend } from "resend";

/** Inbox that receives every contact, manuscript and newsletter request. */
export const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "layoobidikepublications@gmail.com";

/**
 * Sender shown to recipients. Must be on a domain verified in Resend
 * (e.g. "LO Publications <hello@lopublications.com>"). The resend.dev fallback
 * only delivers to the Resend account owner's own address — fine for testing.
 */
export const EMAIL_FROM = process.env.EMAIL_FROM || "LO Publications <onboarding@resend.dev>";

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://lopublications.com").replace(/\/$/, "");

let client: Resend | null = null;

export function getResend(): Resend | null {
  if (!process.env.RESEND_API_KEY) {
    console.warn("RESEND_API_KEY is not set — emails will not be sent.");
    return null;
  }
  client ??= new Resend(process.env.RESEND_API_KEY);
  return client;
}

export function unsubscribeUrl(token: string) {
  return `${SITE_URL}/api/unsubscribe?token=${encodeURIComponent(token)}`;
}
