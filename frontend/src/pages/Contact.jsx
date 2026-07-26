import { useState } from "react";
import PublicLayout from "../components/PublicLayout.jsx";
import { api } from "../api/client.js";

const MESSAGE_MIN = 10;

export default function Contact() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    if (message.trim().length < MESSAGE_MIN) {
      setError(`Message must be at least ${MESSAGE_MIN} characters.`);
      return;
    }
    setSubmitting(true);
    try {
      await api.submitContact({ name: name.trim(), email: email.trim(), message: message.trim() });
      setSent(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicLayout>
      <div className="page" style={{ maxWidth: 640 }}>
        <div className="page-header">
          <div>
            <h1>Contact us</h1>
            <p>Questions, feedback, or something broken? Send us a message and we'll get back to you.</p>
          </div>
        </div>

        {sent ? (
          <div className="card card-padded" style={{ textAlign: "center" }}>
            <h2>Message sent</h2>
            <p>Thanks &mdash; we'll get back to you at {email || "the email you provided"} soon.</p>
          </div>
        ) : (
          <form className="card card-padded" onSubmit={handleSubmit}>
            {error && <div className="error-banner">{error}</div>}

            <div className="field">
              <label>Name</label>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>

            <div className="field">
              <label>Email</label>
              <input
                className="input"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label>Message</label>
              <textarea
                className="textarea"
                placeholder="What's on your mind?"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                required
              />
              <span className="hint">{message.trim().length} characters (minimum {MESSAGE_MIN})</span>
            </div>

            <button className="btn btn-primary btn-block" type="submit" disabled={submitting}>
              {submitting ? "Sending..." : "Send message"}
            </button>
          </form>
        )}

        <p className="hint" style={{ marginTop: 16, textAlign: "center" }}>
          You can also reach us directly at <a href="mailto:info@assignya.com">info@assignya.com</a>.
        </p>
      </div>
    </PublicLayout>
  );
}
