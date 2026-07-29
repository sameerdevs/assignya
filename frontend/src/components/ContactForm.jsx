import { useState } from "react";
import { CheckIcon } from "./icons.jsx";

const MESSAGE_MIN = 10;

// Submits directly to Formspree instead of our own backend — decouples the
// contact form from Render entirely (no backend deploy, no SMTP config
// needed for this to work). Formspree forwards submissions to whatever
// email was set on the form when it was created at formspree.io.
const FORMSPREE_ENDPOINT = "https://formspree.io/f/xrenjvvk";

export const TOPIC_GROUPS = [
  {
    label: "Account",
    options: [
      "Can't log in to my account",
      "Billing or subscription issue",
      "Help cancelling my subscription",
      "Word balance incorrect",
    ],
  },
  {
    label: "Generation",
    options: [
      "My project is stuck or not generating",
      "Generation failed or returned an error",
      "Draft quality doesn't match my brief",
      "Citations appear incorrect or unverified",
      "Outlines don't match what I need",
      "Writing style doesn't reflect my profile",
    ],
  },
  {
    label: "Export",
    options: ["Document failed to export", "Formatting incorrect in exported file", "Can't download my file"],
  },
  {
    label: "Other",
    options: ["Other — describe below"],
  },
];

export default function ContactForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [topic, setTopic] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    if (!topic) {
      setError("Please select an issue.");
      return;
    }
    if (message.trim().length < MESSAGE_MIN) {
      setError(`Message must be at least ${MESSAGE_MIN} characters.`);
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(FORMSPREE_ENDPOINT, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          topic,
          message: message.trim(),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.errors?.[0]?.message || "Failed to send message. Please try again.");
      }
      setSent(true);
    } catch {
      setError("Failed to send message. Please try again, or email us directly at info@assignya.com.");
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
        <h3>Message sent</h3>
        <p>Thanks &mdash; we&rsquo;ll get back to you at {email || "the email you provided"} soon.</p>
      </div>
    );
  }

  return (
    <form className="landing-contact-card" onSubmit={handleSubmit}>
      {error && <div className="error-banner">{error}</div>}

      <div className="landing-contact-row">
        <div className="field">
          <label>
            Name <span className="required-asterisk">*</span>
          </label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} required />
        </div>

        <div className="field">
          <label>
            Email <span className="required-asterisk">*</span>
          </label>
          <input
            className="input"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
      </div>

      <div className="field">
        <label>
          What&rsquo;s the issue? <span className="required-asterisk">*</span>
        </label>
        <select className="select" value={topic} onChange={(e) => setTopic(e.target.value)} required>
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
        <label>Phone (optional)</label>
        <input
          className="input"
          type="tel"
          placeholder="+1 555 000 0000"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
      </div>

      <div className="field">
        <label>
          Message <span className="required-asterisk">*</span>
        </label>
        <textarea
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

      <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={submitting}>
        {submitting ? "Sending..." : "Send message"}
      </button>
    </form>
  );
}
