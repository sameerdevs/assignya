import nodemailer from "nodemailer";
import { env } from "../config/env.js";

let transporter = null;

// Lazily built and cached — env.smtpHost/User/Pass being unset (e.g. local
// dev without mail configured) means this stays null and callers just skip
// sending, rather than crashing on a missing config at import time.
function getTransporter() {
  if (transporter) return transporter;
  if (!env.smtpHost || !env.smtpUser || !env.smtpPass) return null;
  transporter = nodemailer.createTransport({
    host: env.smtpHost,
    port: env.smtpPort,
    secure: env.smtpPort === 465,
    auth: { user: env.smtpUser, pass: env.smtpPass },
    // Nodemailer's defaults (2 min connection/socket timeout) mean a slow or
    // unreachable SMTP host hangs the whole request that triggered the send
    // (e.g. forgot-password) for up to 2 minutes. Fail fast instead.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 10_000,
  });
  return transporter;
}

// Best-effort — a failed send should never take down the caller (e.g. the
// contact form still saves to the DB either way, see routes/contact.js).
// Returns whether it actually sent, so callers can log/surface accordingly.
// `to` defaults to the contact inbox (the only recipient this was originally
// built for); callers emailing an actual user (e.g. password reset) pass it.
export async function sendMail({ subject, text, replyTo, to }) {
  const t = getTransporter();
  if (!t) {
    console.warn("sendMail: SMTP not configured (SMTP_HOST/SMTP_USER/SMTP_PASS unset) — skipping send.");
    return false;
  }
  try {
    await t.sendMail({
      from: env.smtpFrom || env.smtpUser,
      to: to || env.contactEmailTo,
      replyTo,
      subject,
      text,
    });
    return true;
  } catch (err) {
    console.error("sendMail failed:", err.message);
    return false;
  }
}
