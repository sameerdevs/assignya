import nodemailer from "nodemailer";

const NAME_MAX = 120;
const EMAIL_MAX = 200;
const PHONE_MAX = 30;
const SUBJECT_MAX = 150;
const MESSAGE_MIN = 10;
const MESSAGE_MAX = 4000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[+\d][\d\s()-]{5,29}$/;
const ATTACHMENT_MAX_BYTES = 3 * 1024 * 1024;
const DATA_URL_PATTERN = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/;
// Raster formats only. image/svg+xml would pass the pattern above but is an
// executable document, not a picture.
const ALLOWED_ATTACHMENT_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

// Filenames land in a MIME part header and, eventually, on whoever opens the
// mail's disk. Keep them to a flat, boring basename: no CR/LF (header
// injection), no quotes (breaking out of the quoted-string), no path
// separators, no leading dots.
function sanitizeFilename(raw) {
  const base = (typeof raw === "string" ? raw : "")
    .replace(/[\r\n"\\/]/g, "")
    .replace(/\.{2,}/g, ".")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 100);
  return base || "attachment";
}

// Best-effort throttle. Serverless instances don't share memory, so this
// only slows an attacker down rather than stopping them — it is NOT
// equivalent to the Redis-backed limiter the API uses
// (backend/src/middleware/rateLimit.js). If contact-form abuse becomes real,
// the durable fix is Vercel's own rate limiting / WAF in front of this
// route, or moving the form to the backend endpoint.
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const RATE_LIMIT_MAX = 5;
const recentByIp = new Map();

function isRateLimited(ip) {
  const now = Date.now();
  const hits = (recentByIp.get(ip) || []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  hits.push(now);
  recentByIp.set(ip, hits);
  // Bound the map so a warm instance can't accumulate unbounded keys.
  if (recentByIp.size > 5000) recentByIp.clear();
  return hits.length > RATE_LIMIT_MAX;
}

// Mirrors the grouped options in src/components/ContactForm.jsx — kept as a
// flat list here since validation only needs membership, not group labels.
const CONTACT_TOPICS = [
  "Can't log in to my account",
  "Billing, subscription, or refund issue",
  "Word balance incorrect",
  "Data privacy or account deletion request",
  "Security or suspicious activity",
  "Project stuck, failed, or won't generate",
  "Draft doesn't match my brief, style, or citations",
  "Outline options don't fit what I need",
  "Can't export or download my document",
  "Formatting incorrect in exported file",
  "Need a feature you don't see",
  "Request a formatting option we don't yet offer",
  "Other: describe below",
];

let transporter = null;

// Lazily built and cached across warm invocations of this function.
function getTransporter() {
  if (transporter) return transporter;
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) return null;
  const port = Number(SMTP_PORT) || 465;
  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });
  return transporter;
}

// Runs directly on Vercel, independent of the Render backend — the contact
// form keeps working even if Render is down.
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed." });
  }

  const ip =
    (req.headers["x-forwarded-for"] || "").split(",")[0].trim() ||
    req.socket?.remoteAddress ||
    "unknown";
  if (isRateLimited(ip)) {
    return res.status(429).json({ error: "Too many messages sent. Please try again later." });
  }

  const { name, email, phone, topic, subject, message, attachment } = req.body || {};
  // typeof guards rather than `|| ""`: an array or object reaching .trim()
  // would throw and return an unhandled 500 instead of a clean 400.
  const trimmedName = typeof name === "string" ? name.trim() : "";
  const trimmedEmail = typeof email === "string" ? email.trim() : "";
  const trimmedPhone = typeof phone === "string" ? phone.trim() : "";
  const trimmedTopic = typeof topic === "string" ? topic.trim() : "";
  const trimmedSubject = typeof subject === "string" ? subject.trim() : "";
  const trimmedMessage = typeof message === "string" ? message.trim() : "";

  if (!trimmedName || trimmedName.length > NAME_MAX) {
    return res.status(400).json({ error: `Name is required and must be under ${NAME_MAX} characters.` });
  }
  if (!EMAIL_PATTERN.test(trimmedEmail) || trimmedEmail.length > EMAIL_MAX) {
    return res.status(400).json({ error: "A valid email address is required." });
  }
  if (trimmedPhone && (!PHONE_PATTERN.test(trimmedPhone) || trimmedPhone.length > PHONE_MAX)) {
    return res.status(400).json({ error: "Phone number looks invalid." });
  }
  if (!CONTACT_TOPICS.includes(trimmedTopic)) {
    return res.status(400).json({ error: "Please select a topic." });
  }
  if (!trimmedSubject || trimmedSubject.length > SUBJECT_MAX) {
    return res.status(400).json({ error: `Subject is required and must be under ${SUBJECT_MAX} characters.` });
  }
  if (trimmedMessage.length < MESSAGE_MIN || trimmedMessage.length > MESSAGE_MAX) {
    return res
      .status(400)
      .json({ error: `Message must be between ${MESSAGE_MIN} and ${MESSAGE_MAX} characters.` });
  }

  let attachmentPart = null;
  if (attachment) {
    if (typeof attachment !== "object" || Array.isArray(attachment)) {
      return res.status(400).json({ error: "Attachment must be a valid image." });
    }
    const match = DATA_URL_PATTERN.exec(typeof attachment.dataUrl === "string" ? attachment.dataUrl : "");
    if (!match) {
      return res.status(400).json({ error: "Attachment must be a valid image." });
    }
    const [, mimeType, base64Data] = match;
    // Allowlist rather than any image/* the regex happens to match — that
    // pattern accepts image/svg+xml, which is a scriptable document, not a
    // picture.
    if (!ALLOWED_ATTACHMENT_TYPES.has(mimeType)) {
      return res.status(400).json({ error: "Attachment must be a PNG, JPEG, GIF, or WebP image." });
    }
    // Base64 payload size ≈ 3/4 of its string length — reject before ever
    // buffering the full decoded bytes.
    if (base64Data.length * 0.75 > ATTACHMENT_MAX_BYTES) {
      return res.status(400).json({ error: "Attachment must be under 3MB." });
    }
    attachmentPart = {
      // The raw client-supplied name went straight into a MIME part header.
      // Strip anything that could break out of it (CR/LF, quotes) or be read
      // as a path when someone saves the file.
      filename: sanitizeFilename(attachment.name),
      content: base64Data,
      encoding: "base64",
      contentType: mimeType,
    };
  }

  const t = getTransporter();
  if (!t) {
    console.error("contact function: SMTP not configured (SMTP_HOST/SMTP_USER/SMTP_PASS unset).");
    return res.status(500).json({ error: "Email is not configured. Please try again later." });
  }

  try {
    await t.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: process.env.CONTACT_EMAIL_TO || "contact@assignya.com",
      replyTo: trimmedEmail,
      subject: `[Assignya contact] ${trimmedSubject}`,
      text: `From: ${trimmedName} <${trimmedEmail}>${trimmedPhone ? `\nPhone: ${trimmedPhone}` : ""}\nTopic: ${trimmedTopic}\nSubject: ${trimmedSubject}\n\n${trimmedMessage}`,
      attachments: attachmentPart ? [attachmentPart] : undefined,
    });
  } catch (err) {
    console.error("contact function: sendMail failed:", err.message);
    return res.status(502).json({ error: "Failed to send message. Please try again." });
  }

  return res.status(201).json({ ok: true });
}
