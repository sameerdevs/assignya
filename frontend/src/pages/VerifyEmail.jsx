import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useTheme } from "../context/ThemeContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import ThemeToggle from "../components/ThemeToggle.jsx";
import { api } from "../api/client.js";

export default function VerifyEmail() {
  const { theme } = useTheme();
  const wordmarkSrc = theme === "dark" ? "/assignya-wordmark-dark.png" : "/assignya-wordmark.png";
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { refreshUser } = useAuth();
  const token = searchParams.get("token") || "";
  const email = searchParams.get("email") || "";

  const [status, setStatus] = useState("verifying");
  const [error, setError] = useState(null);
  // React 18 StrictMode mounts effects twice in development. Without this
  // the token would be redeemed, wiped, and then redeemed again — the second
  // call failing and showing an error on a verification that actually worked.
  const attempted = useRef(false);

  useEffect(() => {
    if (!token || !email || attempted.current) return;
    attempted.current = true;
    (async () => {
      try {
        await api.verifyEmail({ email, token });
        // Refresh the cached user so a signed-in session picks up the new
        // verified state immediately and drops the banner.
        await refreshUser?.();
        setStatus("done");
      } catch (err) {
        setError(err.message);
        setStatus("failed");
      }
    })();
  }, [token, email, refreshUser]);

  const shell = (children) => (
    <div className="auth-shell">
      <ThemeToggle className="auth-theme-toggle" />
      <div className="card auth-card">
        <Link to="/" className="auth-logo-link">
          <img src={wordmarkSrc} alt="Assignya" className="auth-logo-img" />
        </Link>
        {children}
      </div>
    </div>
  );

  if (!token || !email) {
    return shell(
      <>
        <div className="auth-header">
          <h1>Invalid Confirmation Link</h1>
          <p>This confirmation link is missing required information.</p>
        </div>
        <p style={{ textAlign: "center", marginTop: 18, fontSize: "0.85rem" }}>
          <Link to="/login">Go to Sign In</Link>
        </p>
      </>
    );
  }

  if (status === "verifying") {
    return shell(
      <div className="auth-header">
        <h1>Confirming Your Email</h1>
        <p>One moment while we confirm {email}.</p>
      </div>
    );
  }

  if (status === "failed") {
    return shell(
      <>
        <div className="auth-header">
          <h1>Confirmation Failed</h1>
          <p>We couldn't confirm {email}.</p>
        </div>
        <div className="error-banner">{error}</div>
        <p style={{ textAlign: "center", marginTop: 18, fontSize: "0.85rem" }}>
          Sign in and use the banner at the top of the page to send a new confirmation link.
        </p>
        <button className="btn btn-primary btn-block" onClick={() => navigate("/login")}>
          Go to Sign In
        </button>
      </>
    );
  }

  return shell(
    <>
      <div className="auth-header">
        <h1>Email Confirmed</h1>
        <p>{email} is confirmed. You can start generating drafts.</p>
      </div>
      <div className="success-banner">Your email address has been confirmed.</div>
      <button className="btn btn-primary btn-block" onClick={() => navigate("/dashboard")}>
        Go to Dashboard
      </button>
    </>
  );
}
