import { Router } from "express";
import { pool } from "../db/pool.js";
import { sendMail } from "../services/email.js";
import { contactLimiter } from "../middleware/rateLimit.js";

export const contactRouter = Router();

const NAME_MAX = 120;
const EMAIL_MAX = 200;
const PHONE_MAX = 30;
const MESSAGE_MIN = 10;
const MESSAGE_MAX = 4000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[+\d][\d\s()-]{5,29}$/;

// Mirrors the grouped options in frontend/src/components/ContactForm.jsx —
// kept as a flat list here since validation only needs membership, not the
// group labels.
export const CONTACT_TOPICS = [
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
  "Other: describe below",
];

// Public — no auth. This is the landing page's contact form, reachable
// before anyone has an account. Messages always land in the DB first (the
// source of truth even if email is unconfigured or the send fails), then
// best-effort forwarded to contactEmailTo via Resend — see services/email.js.
contactRouter.post("/", contactLimiter, async (req, res, next) => {
  try {
    const { name, email, phone, topic, message } = req.body;
    // typeof guards, not `|| ""` — an array or object would otherwise reach
    // .trim() and throw a 500 instead of returning a clean 400.
    const trimmedName = typeof name === "string" ? name.trim() : "";
    const trimmedEmail = typeof email === "string" ? email.trim() : "";
    const trimmedPhone = typeof phone === "string" ? phone.trim() : "";
    const trimmedTopic = typeof topic === "string" ? topic.trim() : "";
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
    if (trimmedMessage.length < MESSAGE_MIN || trimmedMessage.length > MESSAGE_MAX) {
      return res.status(400).json({
        error: `Message must be between ${MESSAGE_MIN} and ${MESSAGE_MAX} characters.`,
      });
    }

    await pool.query(
      "INSERT INTO contact_messages (name, email, phone, topic, message) VALUES ($1, $2, $3, $4, $5)",
      [trimmedName, trimmedEmail, trimmedPhone || null, trimmedTopic, trimmedMessage]
    );

    await sendMail({
      subject: `[Assignya contact] ${trimmedTopic}`,
      replyTo: trimmedEmail,
      text: `From: ${trimmedName} <${trimmedEmail}>${trimmedPhone ? `\nPhone: ${trimmedPhone}` : ""}\nTopic: ${trimmedTopic}\n\n${trimmedMessage}`,
    });

    res.status(201).json({ ok: true });
  } catch (err) {
    next(err);
  }
});
