import { Link } from "react-router-dom";

// Soft, one-time-per-trigger reminder shown to Free-plan students who have
// used up this month's word allowance — once right after a generation
// completes (Review.jsx), and again if they go ahead and start a new
// project anyway (Generate.jsx). Deliberately not a hard paywall: Free
// users can dismiss and keep using the account, this just makes sure they
// know why generating more won't work this month, and that upgrading is an
// option whenever they're ready — no countdowns, no "act now" pressure.
export default function FreeLimitModal({ onDismiss }) {
  return (
    <div className="writing-sample-overlay">
      <div className="writing-sample-modal">
        <h2>You've used this month's free words</h2>
        <p className="writing-sample-lede">
          The Free plan includes a 100-word preview each month, and you've used it up. No rush,
          your account and past projects aren't going anywhere. Whenever you're ready for
          full-length drafts, our plans start at $20/month.
        </p>
        <div className="writing-sample-actions">
          <button type="button" className="btn btn-secondary" onClick={onDismiss}>
            Maybe Later
          </button>
          <Link to="/plans" className="btn btn-primary" onClick={onDismiss}>
            See Plans
          </Link>
        </div>
      </div>
    </div>
  );
}
