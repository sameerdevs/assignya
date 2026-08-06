import { useState } from "react";
import { CheckIcon } from "./icons.jsx";

const MESSAGE_MIN = 10;
// Vercel's serverless functions cap the whole request body at 4.5MB, and
// base64 adds ~37% overhead on top of the raw file — 3MB raw becomes ~4.1MB
// encoded, leaving headroom for the rest of the JSON payload.
const ATTACHMENT_MAX_BYTES = 3 * 1024 * 1024;

// Reads a File into a base64 data URL for sending as JSON — avoids needing a
// multipart parser in the Vercel function (see api/contact.js).
function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Failed to read the attached file."));
    reader.readAsDataURL(file);
  });
}

// Runs as a Vercel Serverless Function alongside the frontend — independent
// of the Render backend, so the contact form keeps working even if Render is down.
const CONTACT_FUNCTION_ENDPOINT = "/api/contact";

export const TOPIC_GROUPS = [
  {
    label: "Account & Billing",
    options: [
      "Can't log in to my account",
      "Billing, subscription, or refund issue",
      "Word balance incorrect",
      "Data privacy or account deletion request",
      "Security or suspicious activity",
    ],
  },
  {
    label: "Generation",
    options: [
      "Project stuck, failed, or won't generate",
      "Draft doesn't match my brief, style, or citations",
      "Outline options don't fit what I need",
    ],
  },
  {
    label: "Export",
    options: ["Can't export or download my document", "Formatting incorrect in exported file"],
  },
  {
    label: "Feedback",
    options: ["Need a feature you don't see", "Request a formatting option we don't yet offer"],
  },
  {
    label: "Other",
    options: ["Other: describe below"],
  },
];

export default function ContactForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [topic, setTopic] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [attachment, setAttachment] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [sent, setSent] = useState(false);

  const handleAttachmentChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-selecting the same file after removing it
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Attachment must be an image.");
      return;
    }
    if (file.size > ATTACHMENT_MAX_BYTES) {
      setError("Attachment must be under 3MB.");
      return;
    }
    setError(null);
    setAttachment(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    if (!topic) {
      setError("Please select an issue.");
      return;
    }
    if (!subject.trim()) {
      setError("Please enter a subject.");
      return;
    }
    if (message.trim().length < MESSAGE_MIN) {
      setError(`Message must be at least ${MESSAGE_MIN} characters.`);
      return;
    }
    setSubmitting(true);
    try {
      const attachmentPayload = attachment
        ? { name: attachment.name, type: attachment.type, dataUrl: await fileToDataUrl(attachment) }
        : null;
      const res = await fetch(CONTACT_FUNCTION_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          topic,
          subject: subject.trim(),
          message: message.trim(),
          attachment: attachmentPayload,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || "Failed to send message. Please try again.");
      }
      setSent(true);
    } catch (err) {
      setError(err.message || "Failed to send message. Please try again, or email us directly at contact@assignya.com.");
    } finally {
      setSubmitting(false);
    }
  };

  if (sent) {
    return (
      <div className="landing-contact-card landing-contact-sent">
        <span className="landing-contact-sent-icon">
          <CheckIcon />
        </span>
        <h3>Message Sent</h3>
        <p>Thanks, we&rsquo;ll get back to you at {email || "the email you provided"} soon.</p>
      </div>
    );
  }

  return (
    <form className="landing-contact-card" onSubmit={handleSubmit}>
      {error && <div className="error-banner">{error}</div>}

      <p className="hint" style={{ marginBottom: 16 }}>
        Fields marked <span className="required-asterisk">*</span> are required.
      </p>

      <div className="landing-contact-row">
        <div className="field">
          <label htmlFor="contact-name">
            Name <span className="required-asterisk">*</span>
          </label>
          <input id="contact-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required />
        </div>

        <div className="field">
          <label htmlFor="contact-email">
            Email <span className="required-asterisk">*</span>
          </label>
          <input
            id="contact-email"
            className="input"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
      </div>

      <div className="field">
        <label htmlFor="contact-topic">
          What&rsquo;s the Issue? <span className="required-asterisk">*</span>
        </label>
        <select id="contact-topic" className="select" value={topic} onChange={(e) => setTopic(e.target.value)} required>
          <option value="" disabled>
            Select an issue
          </option>
          {TOPIC_GROUPS.map((group) => (
            <optgroup label={group.label} key={group.label}>
              {group.options.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      <div className="field">
        <label htmlFor="contact-phone">Phone</label>
        <input
          id="contact-phone"
          className="input"
          type="tel"
          placeholder="+1 555 000 0000"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
      </div>

      <div className="field">
        <label htmlFor="contact-subject">
          Subject <span className="required-asterisk">*</span>
        </label>
        <input
          id="contact-subject"
          className="input"
          placeholder="A short summary of your issue"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          required
        />
      </div>

      <div className="field">
        <label htmlFor="contact-message">
          Message <span className="required-asterisk">*</span>
        </label>
        <textarea
          id="contact-message"
          className="textarea"
          placeholder="Describe your issue in as much detail as possible: what you were doing, what you expected, and what happened instead."
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          required
        />
        <span className="hint">
          {message.trim().length} characters (minimum {MESSAGE_MIN})
        </span>
      </div>

      <div className="field">
        <label htmlFor="contact-attachment">Attachment</label>
        {attachment ? (
          <div className="contact-attachment-chip">
            <span>{attachment.name}</span>
            <button type="button" onClick={() => setAttachment(null)} aria-label="Remove attachment">
              &times;
            </button>
          </div>
        ) : (
          <input id="contact-attachment" className="input" type="file" accept="image/*" onChange={handleAttachmentChange} />
        )}
        <span className="hint">Screenshot of the issue, if you have one. Images only, up to 3MB.</span>
      </div>

      <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={submitting}>
        {submitting ? "Sending..." : "Send Message"}
      </button>
    </form>
  );
}
