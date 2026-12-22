export type ContactConsentStatus = "opted_in" | "opted_out" | "unknown";

export interface ConsentCheckInput {
  consent_status?: string | null;
  opted_out_at?: string | null;
  suppression_reason?: string | null;
}

const OPT_OUT_KEYWORDS = new Set([
  "stop",
  "unsubscribe",
  "cancel",
  "optout",
  "opt-out",
  "opt out",
  "quit",
]);

const OPT_IN_KEYWORDS = new Set([
  "start",
  "subscribe",
  "optin",
  "opt-in",
  "opt in",
  "unstop",
]);

/**
 * Returns true when a contact is eligible to receive bulk WhatsApp broadcasts.
 * Any explicit opt-out or suppression reason blocks delivery.
 */
export function isContactMessagingEligible(contact: ConsentCheckInput): boolean {
  if (contact.consent_status === "opted_out") return false;
  if (contact.opted_out_at) return false;
  if (typeof contact.suppression_reason === "string" && contact.suppression_reason.trim()) {
    return false;
  }
  return true;
}

/** Detects standard customer opt-out / opt-in replies on inbound WhatsApp messages. */
export function classifyConsentReply(
  text: string | null | undefined,
): "opt_out" | "opt_in" | null {
  if (!text) return null;
  const normalized = text.trim().toLowerCase().replace(/[.!?]+$/g, "");
  if (OPT_OUT_KEYWORDS.has(normalized)) return "opt_out";
  if (OPT_IN_KEYWORDS.has(normalized)) return "opt_in";
  return null;
}
