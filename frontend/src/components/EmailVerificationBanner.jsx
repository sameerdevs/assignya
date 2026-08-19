import { useState } from "react";
import { useAuth } from "../context/AuthContext.jsx";
import { api } from "../api/client.js";

// Shown app-wide while an account's address is unconfirmed. The user can
// still browse — only generation is actually blocked (see backend
// middleware/auth.js requireVerifiedEmail) — so this is the one place that
// explains why drafting will refuse, and the only way back from a
// confirmation email that never arrived.
export default function EmailVerificationBanner() {
  const { user } = useAuth();
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);

  // `email_verified` is absent on responses from before this feature shipped;
  // treating undefined as verified keeps a stale cached user from showing a
  // false warning.
  if (!user || user.email_verified !== false) return null;

  const handleResend = async () => {
    setSending(true);
    setResult(null);
    try {
      const data = await api.resendVerification();
      setResult({ ok: true, message: data.message });
    } catch (err) {
      setResult({ ok: false, message: err.message });
    } finally {
      setSending(false);
    }
  };

  // The resend control is styled inline rather than with a class: there's no
  // link-style button in components.css and this is the only place needing one.
  return (
    <div className="warning-banner" role="status">
      <strong>Confirm your email address.</strong> We sent a confirmation link to{" "}
      {user.email}. You'll need to confirm it before you can generate drafts.{" "}
      {result ? (
        <span>{result.message}</span>
      ) : (
        <button
          type="button"
          onClick={handleResend}
          disabled={sending}
          style={{
            background: "none",
            border: "none",
            padding: 0,
            font: "inherit",
            color: "inherit",
            textDecoration: "underline",
            cursor: sending ? "default" : "pointer",
          }}
        >
          {sending ? "Sending..." : "Resend the email"}
        </button>
      )}
    </div>
  );
}
