/**
 * Reassurance shown while a sign-in or signup is taking unusually long —
 * see hooks/useSlowRequestNotice.js for why that happens.
 *
 * Kept to one short line on purpose. The job is only to signal "this is
 * still going, it hasn't rejected you" — a longer explanation of why the
 * server is slow reads as an apology and draws more attention to the wait
 * than the wait itself does.
 *
 * role="status" rather than an alert: this is a progress update, so a screen
 * reader should announce it without interrupting what the user is doing.
 */
export default function SlowRequestNotice({ children }) {
  return (
    <div className="auth-slow-notice" role="status" aria-live="polite">
      <span className="auth-slow-notice-spinner" aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}
