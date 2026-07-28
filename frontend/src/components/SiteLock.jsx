import { useState } from "react";

const STORAGE_KEY = "assignya_site_unlocked";

// Blanket pre-launch gate for the whole frontend — a single shared
// password, not a real account system, since the point is keeping casual
// visitors out entirely while the site isn't ready, not authenticating
// anyone specific. Mirrors the backend's PRE_LAUNCH_GATE_PASSWORD (see
// backend/src/middleware/preLaunchGate.js): unset VITE_SITE_LOCK_PASSWORD
// and this is a no-op, so local dev is never blocked by it.
export default function SiteLock({ children }) {
  const lockPassword = import.meta.env.VITE_SITE_LOCK_PASSWORD;
  const [unlocked, setUnlocked] = useState(
    !lockPassword || localStorage.getItem(STORAGE_KEY) === "true"
  );
  const [attempt, setAttempt] = useState("");
  const [error, setError] = useState(false);

  if (unlocked) return children;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (attempt === lockPassword) {
      localStorage.setItem(STORAGE_KEY, "true");
      setUnlocked(true);
    } else {
      setError(true);
    }
  };

  return (
    <div className="auth-shell">
      <div className="card auth-card">
        <div className="auth-header">
          <h1>Assignya</h1>
          <p>This site isn't public yet. Enter the access password to continue.</p>
        </div>
        {error && <div className="error-banner">Incorrect password.</div>}
        <form onSubmit={handleSubmit}>
          <div className="field">
            <label>Password</label>
            <input
              className="input"
              type="password"
              autoFocus
              value={attempt}
              onChange={(e) => {
                setAttempt(e.target.value);
                setError(false);
              }}
            />
          </div>
          <button className="btn btn-primary btn-block" type="submit">
            Continue
          </button>
        </form>
      </div>
    </div>
  );
}
