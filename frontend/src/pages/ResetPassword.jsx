import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useTheme } from "../context/ThemeContext.jsx";
import ThemeToggle from "../components/ThemeToggle.jsx";
import { api } from "../api/client.js";
import { EyeIcon, EyeOffIcon } from "../components/icons.jsx";

export default function ResetPassword() {
  const { theme } = useTheme();
  const wordmarkSrc = theme === "dark" ? "/assignya-wordmark-dark.png" : "/assignya-wordmark.png";
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get("token") || "";
  const email = searchParams.get("email") || "";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    if (password !== confirmPassword) {
      setError("Passwords don't match.");
      return;
    }
    setSubmitting(true);
    try {
      await api.resetPassword({ email, token, password });
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (!token || !email) {
    return (
      <div className="auth-shell">
        <ThemeToggle className="auth-theme-toggle" />
        <div className="card auth-card">
          <Link to="/" className="auth-logo-link">
            <img src={wordmarkSrc} alt="Assignya" className="auth-logo-img" />
          </Link>
          <div className="auth-header">
            <h1>Invalid reset link</h1>
            <p>This password reset link is missing required information.</p>
          </div>
          <p style={{ textAlign: "center", marginTop: 18, fontSize: "0.85rem" }}>
            <Link to="/forgot-password">Request a new link</Link>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-shell">
      <ThemeToggle className="auth-theme-toggle" />
      <div className="card auth-card">
        <Link to="/" className="auth-logo-link">
          <img src={wordmarkSrc} alt="Assignya" className="auth-logo-img" />
        </Link>
        <div className="auth-header">
          <h1>Choose a new password</h1>
          <p>Resetting the password for {email}.</p>
        </div>

        {error && <div className="error-banner">{error}</div>}

        {done ? (
          <>
            <div className="success-banner">Your password has been updated.</div>
            <button className="btn btn-primary btn-block" onClick={() => navigate("/login")}>
              Go to sign in
            </button>
          </>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="field">
              <label>New password</label>
              <div className="password-field-wrapper">
                <input
                  className="input"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                </button>
              </div>
              <span className="hint">At least 8 characters.</span>
            </div>
            <div className="field">
              <label>Confirm new password</label>
              <input
                className="input"
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>
            <button className="btn btn-primary btn-block" disabled={submitting} type="submit">
              {submitting ? "Updating..." : "Update password"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
