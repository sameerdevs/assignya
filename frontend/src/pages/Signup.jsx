import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { useTheme } from "../context/ThemeContext.jsx";
import ThemeToggle from "../components/ThemeToggle.jsx";
import Seo from "../components/Seo.jsx";
import { api } from "../api/client.js";
import { EyeIcon, EyeOffIcon } from "../components/icons.jsx";

const ACADEMIC_LEVELS = ["High school", "Undergraduate", "Graduate", "Doctoral", "Other"];
const PAID_PLAN_IDS = ["starter", "pro", "max"];

export default function Signup() {
  const { signup } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { theme } = useTheme();
  const wordmarkSrc = theme === "dark" ? "/assignya-wordmark-dark.png" : "/assignya-wordmark.png";
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    academicLevel: "",
    aboutYou: "",
    newsletterOptIn: true,
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const charCount = form.aboutYou.trim().length;
  const charCountValid = charCount >= 150 && charCount <= 2000;

  const update = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    if (!charCountValid) {
      setError(`Your "about you" paragraph must be 150-2000 characters (currently ${charCount}).`);
      return;
    }
    setSubmitting(true);
    try {
      await signup(form);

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
      navigate("/dashboard");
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

          <div className="field">
            <label>
              Tell Us About Your Writing (150-2000 characters) <span className="required-asterisk">*</span>
            </label>
            <textarea
              className="textarea"
              required
              rows={8}
              placeholder="Describe your field of study, how you usually write, words or phrases you tend to use, and anything else that captures your voice..."
              value={form.aboutYou}
              onChange={update("aboutYou")}
            />
            <span className="hint" style={{ color: charCountValid ? undefined : "var(--color-status-failed-text)" }}>
              {charCount} / 150-2000 characters. We'll analyze this once to build your editable style
              profile, which you can review and change anytime in Account settings.
            </span>
            <div
              style={{
                marginTop: 10,
                padding: "10px 14px",
                borderRadius: "var(--radius-md)",
                background: "var(--color-surface-secondary)",
                fontSize: "0.85rem",
                color: "var(--color-ink-muted)",
              }}
            >
              <strong>Example:</strong> "I'm a second-year Business Management student. I write in
              fairly short sentences and try to get to the point quickly. I tend to use formal
              language but not overly academic, more like a professional email than a journal
              article. I usually build arguments step by step rather than opening with a
              conclusion."
            </div>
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
        </form>

        <p style={{ textAlign: "center", marginTop: 18, fontSize: "0.85rem" }}>
          Already have an account? <Link to="/login">Sign In</Link>
        </p>
      </div>
    </div>
  );
}
