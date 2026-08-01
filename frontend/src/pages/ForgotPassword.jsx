import { useState } from "react";
import { Link } from "react-router-dom";
import { useTheme } from "../context/ThemeContext.jsx";
import ThemeToggle from "../components/ThemeToggle.jsx";
import { api } from "../api/client.js";

export default function ForgotPassword() {
  const { theme } = useTheme();
  const wordmarkSrc = theme === "dark" ? "/assignya-wordmark-dark.png" : "/assignya-wordmark.png";
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await api.requestPasswordReset(email);
      setSent(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-shell">
      <ThemeToggle className="auth-theme-toggle" />
      <div className="card auth-card">
        <Link to="/" className="auth-logo-link">
          <img src={wordmarkSrc} alt="Assignya" className="auth-logo-img" />
        </Link>
        <div className="auth-header">
          <h1>Reset your password</h1>
          <p>Enter your email and we'll send you a reset link.</p>
        </div>

        {error && <div className="error-banner">{error}</div>}

        {sent ? (
          <div className="success-banner">
            If an account exists for <strong>{email}</strong>, we've sent a password reset link — check your
            inbox (and spam folder). The link expires in 1 hour.
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="field">
              <label>Email</label>
              <input
                className="input"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <button className="btn btn-primary btn-block" disabled={submitting} type="submit">
              {submitting ? "Sending..." : "Send reset link"}
            </button>
          </form>
        )}

        <p style={{ textAlign: "center", marginTop: 18, fontSize: "0.85rem" }}>
          <Link to="/login">Back to sign in</Link>
        </p>
      </div>
    </div>
  );
}
