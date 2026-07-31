import { useState } from "react";
import { api } from "../api/client.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Explicit opt-in only — no pre-filled or pre-checked state anywhere here,
// subscribing requires the visitor to type an email and click Subscribe.
export default function NewsletterForm() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState("idle"); // idle | submitting | done | error
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!EMAIL_PATTERN.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    setError(null);
    setStatus("submitting");
    try {
      await api.subscribeNewsletter(email.trim());
      setStatus("done");
    } catch (err) {
      setError(err.message);
      setStatus("error");
    }
  };

  if (status === "done") {
    return <p style={{ fontSize: "0.9rem" }}>You&rsquo;re subscribed — thanks for joining.</p>;
  }

  return (
    <form onSubmit={handleSubmit} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-start" }}>
      <input
        className="input"
        type="email"
        placeholder="you@example.com"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        style={{ maxWidth: 260 }}
        aria-label="Email address"
      />
      <button className="btn btn-primary" type="submit" disabled={status === "submitting"}>
        {status === "submitting" ? "Subscribing..." : "Subscribe"}
      </button>
      {error && <span style={{ fontSize: "0.8rem", color: "var(--color-status-failed-text)", width: "100%" }}>{error}</span>}
    </form>
  );
}
