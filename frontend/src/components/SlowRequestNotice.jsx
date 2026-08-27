/**
 * Reassurance shown while a sign-in or signup is taking unusually long —
 * see hooks/useSlowRequestNotice.js for why that happens.
 *
 * Wording is deliberately about *our* server, not about the user. The
 * failure mode being avoided is someone concluding their email or password
 * is wrong and starting to retype it, so the message says explicitly that
 * the details are fine and that waiting is the right thing to do.
 *
 * role="status" rather than an alert: this is a progress update, so a screen
 * reader should announce it without interrupting what the user is doing.
 */
export default function SlowRequestNotice({ children }) {
  return (
    <p className="auth-slow-notice" role="status" aria-live="polite">
      {children}
    </p>
  );
}
