import { Link } from "react-router-dom";

// Soft, non-pushy plan-upgrade nudge for Free-plan students, reused at two
// different moments with different copy:
//  - OutlineSelect.jsx: right as they'd otherwise start real draft
//    generation, since Free stops at outline previews by design (see
//    config/plans.js's draftGeneration flag).
//  - Generate.jsx: if they've used up this month's outline-preview
//    attempts and start yet another project anyway.
// Deliberately not a hard dead-end: Free users can dismiss and keep using
// the account, this just makes sure they know why the next step won't work
// and that upgrading is an option whenever they're ready — no countdowns,
// no "act now" pressure.
export default function FreeLimitModal({
  onDismiss,
  title = "You've used this month's outline previews",
  body = "The Free plan lets you preview a few outline options each month, and you've used them up. No rush, your account and past projects aren't going anywhere. Whenever you're ready for full drafts, our plans start at $20/month.",
  primaryLabel = "See Plans",
}) {
  return (
    <div className="writing-sample-overlay">
      <div className="writing-sample-modal">
        <h2>{title}</h2>
        <p className="writing-sample-lede">{body}</p>
        <div className="writing-sample-actions">
          <button type="button" className="btn btn-secondary" onClick={onDismiss}>
            Maybe Later
          </button>
          <Link to="/plans" className="btn btn-primary" onClick={onDismiss}>
            {primaryLabel}
          </Link>
        </div>
      </div>
    </div>
  );
}
