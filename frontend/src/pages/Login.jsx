import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { warmUpApi } from "../api/client.js";
import { useTheme } from "../context/ThemeContext.jsx";
import ThemeToggle from "../components/ThemeToggle.jsx";
import Seo from "../components/Seo.jsx";
import { EyeIcon, EyeOffIcon } from "../components/icons.jsx";
import GoogleSignInButton from "../components/GoogleSignInButton.jsx";
import SlowRequestNotice from "../components/SlowRequestNotice.jsx";
import { useSlowRequestNotice } from "../hooks/useSlowRequestNotice.js";

export default function Login() {
  const { login, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const { theme } = useTheme();
  const wordmarkSrc = theme === "dark" ? "/assignya-wordmark-dark.png" : "/assignya-wordmark.png";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  // Covers the Google button too, since handleGoogle sets the same flag.
  const showSlowNotice = useSlowRequestNotice(submitting);

  // Wake the API while the form is being filled in, not when it's submitted.
  useEffect(() => {
    warmUpApi();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
      navigate("/dashboard");
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async (credential) => {
    setError(null);
    setSubmitting(true);
    try {
      await loginWithGoogle(credential);
      navigate("/dashboard");
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-shell">
      <Seo title="Log In - Assignya" description="Sign in to continue drafting with Assignya." path="/login" />
      <ThemeToggle className="auth-theme-toggle" />
      <div className="card auth-card">
        <Link to="/" className="auth-logo-link">
          <img src={wordmarkSrc} alt="Assignya" className="auth-logo-img" />
        </Link>
        <div className="auth-header">
          <h1>Welcome Back</h1>
          <p>Sign in to continue drafting.</p>
        </div>

        {error && <div className="error-banner">{error}</div>}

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
          <div className="field">
            <div className="field-label-row">
              <label>Password</label>
              <Link to="/forgot-password" className="forgot-password-link">
                Forgot Password?
              </Link>
            </div>
            <div className="password-field-wrapper">
              <input
                className="input"
                type={showPassword ? "text" : "password"}
                required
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
          </div>
          <button className="btn btn-primary btn-block" disabled={submitting} type="submit">
            {submitting ? "Signing in..." : "Sign In"}
          </button>

          {showSlowNotice && (
            <SlowRequestNotice>Almost there — you'll be signed in shortly.</SlowRequestNotice>
          )}
        </form>

        <GoogleSignInButton onCredential={handleGoogle} text="signin_with" />

        <p style={{ textAlign: "center", marginTop: 18, fontSize: "0.85rem" }}>
          New here? <Link to="/signup">Create an Account</Link>
        </p>
      </div>
    </div>
  );
}
