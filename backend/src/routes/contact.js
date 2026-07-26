import { Router } from "express";
import { pool } from "../db/pool.js";

export const contactRouter = Router();

const NAME_MAX = 120;
const EMAIL_MAX = 200;
const MESSAGE_MIN = 10;
const MESSAGE_MAX = 4000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Public — no auth. This is the landing page's contact form, reachable
// before anyone has an account. Messages land in the DB for now (no email
// service wired up yet); revisit if/when outbound email is added.
contactRouter.post("/", async (req, res, next) => {
  try {
    const { name, email, message } = req.body;
    const trimmedName = (name || "").trim();
    const trimmedEmail = (email || "").trim();
    const trimmedMessage = (message || "").trim();

    if (!trimmedName || trimmedName.length > NAME_MAX) {
      return res.status(400).json({ error: `Name is required and must be under ${NAME_MAX} characters.` });
    }
    if (!EMAIL_PATTERN.test(trimmedEmail) || trimmedEmail.length > EMAIL_MAX) {
      return res.status(400).json({ error: "A valid email address is required." });
    }
    if (trimmedMessage.length < MESSAGE_MIN || trimmedMessage.length > MESSAGE_MAX) {
      return res.status(400).json({
        error: `Message must be between ${MESSAGE_MIN} and ${MESSAGE_MAX} characters.`,
      });
    }

    await pool.query("INSERT INTO contact_messages (name, email, message) VALUES ($1, $2, $3)", [
      trimmedName,
      trimmedEmail,
      trimmedMessage,
    ]);

    res.status(201).json({ ok: true });
  } catch (err) {
    next(err);
  }
});
