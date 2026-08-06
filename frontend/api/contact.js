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

  const { name, email, phone, topic, subject, message, attachment } = req.body || {};
  const trimmedName = (name || "").trim();
  const trimmedEmail = (email || "").trim();
  const trimmedPhone = (phone || "").trim();
  const trimmedTopic = (topic || "").trim();
  const trimmedSubject = (subject || "").trim();
  const trimmedMessage = (message || "").trim();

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
    const match = DATA_URL_PATTERN.exec(attachment.dataUrl || "");
    if (!match) {
      return res.status(400).json({ error: "Attachment must be a valid image." });
    }
    const [, mimeType, base64Data] = match;
    // Base64 payload size ≈ 3/4 of its string length — reject before ever
    // buffering the full decoded bytes.
    if (base64Data.length * 0.75 > ATTACHMENT_MAX_BYTES) {
      return res.status(400).json({ error: "Attachment must be under 3MB." });
    }
    attachmentPart = {
      filename: (attachment.name || "attachment").slice(0, 200),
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
