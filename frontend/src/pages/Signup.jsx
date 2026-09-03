import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { useTheme } from "../context/ThemeContext.jsx";
import ThemeToggle from "../components/ThemeToggle.jsx";
import Seo from "../components/Seo.jsx";
import { api, warmUpApi } from "../api/client.js";
import { EyeIcon, EyeOffIcon } from "../components/icons.jsx";
import GoogleSignInButton from "../components/GoogleSignInButton.jsx";
import SlowRequestNotice from "../components/SlowRequestNotice.jsx";
import { useSlowRequestNotice } from "../hooks/useSlowRequestNotice.js";

const ACADEMIC_LEVELS = ["High school", "Undergraduate", "Graduate", "Doctoral", "Other"];
const PAID_PLAN_IDS = ["starter", "pro", "max"];

export default function Signup() {
  const { signup, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { theme } = useTheme();
  const wordmarkSrc = theme === "dark" ? "/assignya-wordmark-dark.png" : "/assignya-wordmark.png";
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    academicLevel: "",
    newsletterOptIn: true,
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  // Covers the Google button too, since handleGoogle sets the same flag.
  const showSlowNotice = useSlowRequestNotice(submitting);

  // Wake the API while the form is being filled in, not when it's submitted.
  useEffect(() => {
    warmUpApi();
  }, []);

  const update = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  // Shared by the password form and the Google button: both land a brand-new
  // account in the same place, and the checkout hand-off below has to happen
  // either way. isNewUser is false when Google signed in an existing account,
  // which shouldn't be shown the first-run writing-sample prompt again.
  const finishSignup = async ({ isNewUser = true } = {}) => {
    // Arrived here via a pricing card CTA (?plan=starter/pro/max) — send
    // the new account straight into Stripe Checkout for that plan instead
    // of the dashboard, so picking a paid plan on the landing page doesn't
    // require a second trip to Account Settings afterward.
    const planParam = searchParams.get("plan");
    if (PAID_PLAN_IDS.includes(planParam)) {
      try {
        const { checkoutUrl } = await api.checkoutPlan(planParam);
        if (checkoutUrl) {
          window.location.href = checkoutUrl;
          return;
        }
      } catch {
        // Checkout couldn't be started — fall through to the dashboard
        // rather than stranding a successfully-created account on an error.
      }
    }
    // promptWritingSample tells Dashboard.jsx to show WritingSampleModal
    // once, right after a fresh signup — not on every visit with an empty
    // style profile, just this first landing.
    navigate("/dashboard", { state: { promptWritingSample: isNewUser } });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const referralCode = searchParams.get("ref");
      await signup(referralCode ? { ...form, referralCode } : form);
      await finishSignup({ isNewUser: true });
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
      const referralCode = searchParams.get("ref");
      const { isNewUser } = await loginWithGoogle(credential, referralCode ? { referralCode } : {});
      await finishSignup({ isNewUser });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-shell">
      <Seo
        title="Create Your Account - Assignya"
        description="Sign up for Assignya and turn your assignment brief into a structured, style-matched first draft in minutes."
        path="/signup"
      />
      <ThemeToggle className="auth-theme-toggle" />
      <div className="card auth-card">
        <Link to="/" className="auth-logo-link">
          <img src={wordmarkSrc} alt="Assignya" className="auth-logo-img" />
        </Link>
        <div className="auth-header">
          <h1>Create Your Account</h1>
        </div>

        {error && <div className="error-banner">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="two-col">
            <div className="field">
              <label>Full Name <span className="required-asterisk">*</span></label>
              <input className="input" required value={form.name} onChange={update("name")} />
            </div>
            <div className="field">
              <label>Academic Level <span className="required-asterisk">*</span></label>
              <select className="select" required value={form.academicLevel} onChange={update("academicLevel")}>
                <option value="">Select</option>
                {ACADEMIC_LEVELS.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field">
            <label>Email <span className="required-asterisk">*</span></label>
            <input
              className="input"
              type="email"
              required
              value={form.email}
              onChange={update("email")}
            />
          </div>

          <div className="field">
            <label>Password <span className="required-asterisk">*</span></label>
            <div className="password-field-wrapper">
              <input
                className="input"
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                value={form.password}
                onChange={update("password")}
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

          <label
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 8,
              marginBottom: 18,
              fontSize: "0.85rem",
              color: "var(--color-ink-muted)",
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={form.newsletterOptIn}
              onChange={(e) => setForm((f) => ({ ...f, newsletterOptIn: e.target.checked }))}
              style={{ marginTop: 2 }}
            />
            <span>Email me about new features, tips, and occasional promotions. You can unsubscribe anytime.</span>
          </label>

          <button className="btn btn-primary btn-block" disabled={submitting} type="submit">
            {submitting ? "Creating account..." : "Create Account"}
          </button>

          {showSlowNotice && (
            <SlowRequestNotice>Almost there — setting up your account.</SlowRequestNotice>
          )}
        </form>

        <GoogleSignInButton onCredential={handleGoogle} text="signup_with" />

        <p style={{ textAlign: "center", marginTop: 18, fontSize: "0.85rem" }}>
          Already have an account? <Link to="/login">Sign In</Link>
        </p>
      </div>
    </div>
  );
}
