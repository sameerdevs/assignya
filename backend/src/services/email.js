import { Resend } from "resend";
import { env } from "../config/env.js";

let client = null;

// Lazily built and cached — env.resendApiKey being unset (e.g. local dev
// without mail configured) means this stays null and callers just skip
// sending, rather than crashing on a missing config at import time.
function getClient() {
  if (client) return client;
  if (!env.resendApiKey) return null;
  client = new Resend(env.resendApiKey);
  return client;
}

// Best-effort — a failed send should never take down the caller (e.g. the
// contact form still saves to the DB either way, see routes/contact.js).
// Returns whether it actually sent, so callers can log/surface accordingly.
// `to` defaults to the contact inbox (the only recipient this was originally
// built for); callers emailing an actual user (e.g. password reset) pass it.
export async function sendMail({ subject, text, replyTo, to }) {
  const c = getClient();
  if (!c) {
    console.warn("sendMail: Resend not configured (RESEND_API_KEY unset) — skipping send.");
    return false;
  }
  try {
    const { error } = await c.emails.send({
      from: env.resendFrom,
      to: to || env.contactEmailTo,
      replyTo,
      subject,
      text,
    });
    if (error) {
      console.error("sendMail failed:", error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error("sendMail failed:", err.message);
    return false;
  }
}
