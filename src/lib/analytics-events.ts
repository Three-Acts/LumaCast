import { isHoneypotTripped } from "@three-acts/sdk/forms";

export const analyticsEvent = "three-acts:analytics-event";

export const formConversions = {
  contact_submitted: "Contact submitted",
  enquiry_submitted: "Enquiry submitted",
  newsletter_signup_requested: "Newsletter signup requested"
} as const;

export type FormConversion = keyof typeof formConversions;

/** Called only after the platform confirms success. This event carries no form data. */
export function recordFormConversion(name: FormConversion, websiteHoneypot: string): void {
  if (import.meta.env.SITE_ANALYTICS && typeof window !== "undefined" && !isHoneypotTripped({ website: websiteHoneypot })) {
    window.dispatchEvent(new CustomEvent(analyticsEvent, { detail: name }));
  }
}
