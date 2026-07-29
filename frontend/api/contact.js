import nodemailer from "nodemailer";

const NAME_MAX = 120;
const EMAIL_MAX = 200;
const PHONE_MAX = 30;
const MESSAGE_MIN = 10;
const MESSAGE_MAX = 4000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[+\d][\d\s()-]{5,29}$/;

// Mirrors the grouped options in src/components/ContactForm.jsx — kept as a
// flat list here since validation only needs membership, not group labels.
const CONTACT_TOPICS = [
  "Can't log in to my account",
  "Billing or subscription issue",
  "Help cancelling my subscription",
  "Word balance incorrect",
  "My project is stuck or not generating",
  "Generation failed or returned an error",
  "Draft quality doesn't match my brief",
  "Citations appear incorrect or unverified",
  "Outlines don't match what I need",
  "Writing style doesn't reflect my profile",
  "Document failed to export",
  "Formatting incorrect in exported file",
  "Can't download my file",
  "Other — describe below",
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

  const { name, email, phone, topic, message } = req.body || {};
  const trimmedName = (name || "").trim();
  const trimmedEmail = (email || "").trim();
  const trimmedPhone = (phone || "").trim();
  const trimmedTopic = (topic || "").trim();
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
  if (trimmedMessage.length < MESSAGE_MIN || trimmedMessage.length > MESSAGE_MAX) {
    return res
      .status(400)
      .json({ error: `Message must be between ${MESSAGE_MIN} and ${MESSAGE_MAX} characters.` });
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
      subject: `[Assignya contact] ${trimmedTopic}`,
      text: `From: ${trimmedName} <${trimmedEmail}>${trimmedPhone ? `\nPhone: ${trimmedPhone}` : ""}\nTopic: ${trimmedTopic}\n\n${trimmedMessage}`,
    });
  } catch (err) {
    console.error("contact function: sendMail failed:", err.message);
    return res.status(502).json({ error: "Failed to send message. Please try again." });
  }

  return res.status(201).json({ ok: true });
}
