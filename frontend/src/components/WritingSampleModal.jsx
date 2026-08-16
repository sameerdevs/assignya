import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client.js";

// Shown once, right after signup (see Signup.jsx's navigate state and
// Dashboard.jsx's handling of it) — the writing sample itself moved off the
// signup form to cut friction there, but we still want it, so this prompts
// for it immediately after with a clear opt-out and a pointer to where it
// lives permanently (Account settings) for whenever the student is ready.
export default function WritingSampleModal({ onDone }) {
  const [text, setText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const charCount = text.trim().length;
  const isValid = charCount >= 150 && charCount <= 2000;
  const tooShort = charCount > 0 && charCount < 150;
  const tooLong = charCount > 2000;

  const handleSave = async () => {
    if (!isValid) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.reExtractStyleProfile(text.trim());
      onDone();
    } catch (err) {
      setError(err.message || "Couldn't save that just now. You can add it later from Account settings.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="writing-sample-overlay">
      <div className="writing-sample-modal">
        <span className="writing-sample-badge">Recommended · Optional</span>
        <h2>Tell us about your writing</h2>
        <p className="writing-sample-lede">
          A short paragraph about your field of study and how you usually write helps Assignya
          match your drafts to your own voice instead of a generic tone. This step is entirely
          optional. If you skip it, Assignya will simply tailor the tone of each draft to your
          assignment brief and academic level instead, so it still reads naturally. You can always
          write or edit this later from{" "}
          <Link to="/account">Account settings</Link>.
        </p>

        {error && <div className="error-banner">{error}</div>}

        <textarea
          className="textarea"
          rows={7}
          placeholder="Describe your field of study, how you usually write, words or phrases you tend to use, and anything else that captures your voice..."
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <span
          className="hint"
          style={{ color: tooShort || tooLong ? "var(--color-status-failed-text)" : undefined }}
        >
          {charCount} / 150-2000 characters
        </span>

        <div className="writing-sample-actions">
          <button type="button" className="btn btn-secondary" onClick={onDone} disabled={submitting}>
            Skip for now
          </button>
          <button type="button" className="btn btn-primary" onClick={handleSave} disabled={!isValid || submitting}>
            {submitting ? "Saving..." : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
