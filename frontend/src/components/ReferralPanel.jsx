import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client.js";
import SectionHeader from "./SectionHeader.jsx";
import CopyButton from "./CopyButton.jsx";

function daysLeft(deadline) {
  const ms = new Date(deadline).getTime() - Date.now();
  return Math.max(0, Math.ceil(ms / (24 * 60 * 60 * 1000)));
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function referralLabel(referral) {
  const date = formatDate(referral.signupAt);
  if (referral.status === "converted") return `Referred ${date}: Converted`;
  if (referral.status === "expired") return `Referred ${date}: Expired`;
  return `Referred ${date}: Pending (${daysLeft(referral.conversionDeadline)} days left)`;
}

// Self-contained data-fetching panel, same shape as PlanUsagePanel.jsx —
// owns its own load/error/success state so it can be dropped into both
// /plans and Account Settings without either page wiring it up.
export default function ReferralPanel() {
  const [summary, setSummary] = useState(null);
  const [ineligible, setIneligible] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    api
      .getReferrals()
      .then(setSummary)
      .catch((err) => {
        if (err.status === 402) setIneligible(true);
        else setError(err.message);
      });
  }, []);

  return (
    <div className="card card-padded">
      <SectionHeader
        title="Referrals"
        description={
          <>
            Refer a friend. When they sign up and go paid, you both get{" "}
            <strong>30% off your next billing month</strong>.
          </>
        }
      />

      {error && <div className="error-banner">{error}</div>}

      {ineligible && (
        <p className="hint">
          Upgrade to a paid plan to get your referral link.{" "}
          <Link to="/plans">See plans →</Link>
        </p>
      )}

      {summary && (
        <>
          <div className="field" style={{ marginBottom: 8 }}>
            <label>Your Referral Link</label>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input className="input" readOnly value={summary.link} style={{ flex: 1 }} />
              <CopyButton text={summary.link} />
            </div>
          </div>

          <p style={{ fontSize: "0.85rem", color: "var(--color-ink-muted)", marginBottom: 16 }}>
            The more friends you successfully invite, the more bonuses stack: 1 friend = 30% off,
            3 friends = 90% off.
          </p>

          <div style={{ display: "flex", gap: 20, marginBottom: 16 }}>
            <div className="field" style={{ flex: 1 }}>
              <label>Signups</label>
              <p style={{ margin: 0, fontWeight: 600 }}>{summary.stats.signups}</p>
            </div>
            <div className="field" style={{ flex: 1 }}>
              <label>Converted</label>
              <p style={{ margin: 0, fontWeight: 600 }}>{summary.stats.converted}</p>
            </div>
            <div className="field" style={{ flex: 1 }}>
              <label>Pending (30 days)</label>
              <p style={{ margin: 0, fontWeight: 600 }}>{summary.stats.pendingWithinWindow}</p>
            </div>
          </div>

          {summary.discountBalancePct > 0 && (
            <p style={{ fontSize: "0.85rem", color: "var(--color-ink-muted)", marginBottom: 16 }}>
              You have <strong>{summary.discountBalancePct}%</strong> off queued for upcoming invoices
              (capped at 100% per month; extra rolls into the month after).
            </p>
          )}

          {summary.referrals.length > 0 && (
            <div className="field">
              <label>Your Referrals</label>
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {summary.referrals.map((referral, i) => (
                  <li key={i} style={{ fontSize: "0.85rem" }}>
                    {referralLabel(referral)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
