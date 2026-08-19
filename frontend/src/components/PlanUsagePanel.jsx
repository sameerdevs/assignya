import { useEffect, useState } from "react";
import { api } from "../api/client.js";
import SectionHeader from "./SectionHeader.jsx";

// Self-contained plan/usage/billing UI — owns its own data fetching and
// checkout/portal calls so it can be dropped into both Account Settings and
// the dedicated /plans page without either page having to wire it up.
// `returnTo` tells the backend which page Stripe should redirect back to
// after Checkout (see routes/account.js's CHECKOUT_RETURN_PATHS).
export default function PlanUsagePanel({ returnTo = "/account" }) {
  const [usage, setUsage] = useState(null);
  const [plans, setPlans] = useState(null);
  const [switchingPlan, setSwitchingPlan] = useState(null);
  const [wordQuantity, setWordQuantity] = useState(1000);
  const [buyingWords, setBuyingWords] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  const load = async () => {
    try {
      const { usage } = await api.getUsage();
      setUsage(usage);
    } catch {
      // Non-critical — the rest of the panel still renders without it.
    }
    try {
      const { plans } = await api.getPlans();
      setPlans(plans);
    } catch {
      // Plan picker just won't render if this fails.
    }
  };

  useEffect(() => {
    load();

    // Stripe redirects back here with ?checkout=success|cancel (see
    // routes/account.js's success_url/cancel_url) — surface that, then
    // strip the query param so a page refresh doesn't re-show it.
    const params = new URLSearchParams(window.location.search);
    const checkoutResult = params.get("checkout");
    if (checkoutResult === "success") {
      setSuccess("Payment complete — this may take a few seconds to reflect below.");
    } else if (checkoutResult === "cancel") {
      setError("Checkout was cancelled — no changes were made.");
    }
    if (checkoutResult) {
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  const handleSwitchPlan = async (planId, planName) => {
    if (planId === usage?.planId) return;

    // Only the brand-new-subscriber path goes through Checkout (which has
    // its own Stripe-hosted confirmation screen). Downgrading to Free
    // cancels billing immediately, and switching between paid tiers while
    // already subscribed applies + rebills (prorated) immediately with no
    // Stripe screen in between — both need a confirmation here, or a
    // misclick silently changes what a user is being charged.
    const isAlreadySubscribed = usage?.planId && usage.planId !== "free";
    if (planId === "free" || isAlreadySubscribed) {
      const message =
        planId === "free"
          ? "Switch to the Free plan? This cancels your subscription immediately."
          : `Switch to ${planName}? This changes your subscription immediately and Stripe will prorate the charge on your next invoice.`;
      if (!window.confirm(message)) return;
    }

    setSwitchingPlan(planId);
    setError(null);
    setSuccess(null);
    try {
      if (planId === "free") {
        const { usage: updated } = await api.setFreePlan();
        setUsage(updated);
        setSuccess("Switched to the Free plan.");
        return;
      }
      const result = await api.checkoutPlan(planId, returnTo);
      if (result.checkoutUrl) {
        window.location.href = result.checkoutUrl;
        return; // navigating away
      }
      // Already subscribed — Stripe applied the change in place. The
      // webhook that writes it to the DB fires almost immediately, but
      // usage may lag by a beat, so re-fetch once after a short delay.
      setSuccess("Plan updated.");
      setTimeout(async () => {
        const { usage: updated } = await api.getUsage();
        setUsage(updated);
      }, 1500);
    } catch (err) {
      setError(err.message);
    } finally {
      setSwitchingPlan(null);
    }
  };

  const handleBuyWords = async () => {
    setBuyingWords(true);
    setError(null);
    setSuccess(null);
    try {
      const { checkoutUrl } = await api.checkoutWords(wordQuantity, returnTo);
      window.location.href = checkoutUrl;
    } catch (err) {
      setError(err.message);
      setBuyingWords(false);
    }
  };

  const handleManageBilling = async () => {
    setError(null);
    try {
      const { portalUrl } = await api.openBillingPortal();
      window.location.href = portalUrl;
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <>
      {error && <div className="error-banner">{error}</div>}
      {success && (
        <div
          className="warning-banner"
          style={{
            background: "var(--color-status-done-bg)",
            color: "var(--color-status-done-text)",
            border: "1px solid #b7e4cd",
          }}
        >
          {success}
        </div>
      )}

      <div className="card card-padded" style={{ marginBottom: 20 }}>
        <SectionHeader
          title="Usage"
          description="Your current plan, monthly word usage, and any purchased extra words."
        />

        <div className="two-col">
          <div className="field">
            <label>Current Plan</label>
            <p style={{ margin: 0, fontWeight: 600 }}>{usage ? usage.planName : "..."}</p>
          </div>
          <div className="field">
            <label>Words Used This Month</label>
            <p style={{ margin: 0, fontWeight: 600 }}>
              {usage
                ? `${usage.wordsThisMonth.toLocaleString()} / ${
                    usage.wordLimit == null ? "—" : usage.wordLimit.toLocaleString()
                  }`
                : "..."}
            </p>
          </div>
        </div>

        {usage && usage.planId !== "free" && (
          <button className="btn btn-secondary" onClick={handleManageBilling} style={{ marginBottom: 16 }}>
            Manage Billing
          </button>
        )}

        {usage && usage.extraWordsBalance > 0 && (
          <p style={{ fontSize: "0.85rem", color: "var(--color-ink-muted)" }}>
            Plus <strong>{usage.extraWordsBalance.toLocaleString()}</strong> purchased extra words available.
          </p>
        )}

        {usage && (
          <div className="buy-words">
            {usage.extraWordPrice == null ? (
              <p className="hint">Upgrade to Starter or above to buy extra words.</p>
            ) : (
              <div className="field">
                <label>Buy Extra Words — {wordQuantity.toLocaleString()} words</label>
                <input
                  type="range"
                  className="slider"
                  min={1000}
                  max={usage.wordLimit}
                  step={1000}
                  value={Math.min(wordQuantity, usage.wordLimit)}
                  onChange={(e) => setWordQuantity(Number(e.target.value))}
                  style={{ width: "100%" }}
                />
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "0.72rem",
                    color: "var(--color-ink-muted)",
                  }}
                >
                  <span>1,000</span>
                  <span>{usage.wordLimit.toLocaleString()} (your plan's monthly limit)</span>
                </div>
                <button className="btn btn-secondary" onClick={handleBuyWords} disabled={buyingWords} style={{ marginTop: 10 }}>
                  {buyingWords
                    ? "Redirecting..."
                    : `Buy for $${((wordQuantity / 1000) * usage.extraWordPrice).toFixed(2)}`}
                </button>
                <span className="hint" style={{ display: "block", marginTop: 6 }}>
                  ${usage.extraWordPrice.toFixed(2)} / 1,000 words on your plan. Redirects to Stripe
                  Checkout to complete the purchase.
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="card card-padded">
        <SectionHeader
          title="Plans"
          description="Upgrading a paid plan redirects to Stripe Checkout. Downgrading to Free takes effect immediately."
        />
        <a href="/#pricing" className="hint" style={{ display: "inline-block", marginBottom: 16 }}>
          More info about what each plan includes →
        </a>

        {plans && (
          <div className="plan-picker">
            {plans.map((plan) => {
              const isCurrent = usage?.planId === plan.id;
              return (
                <div key={plan.id} className={`plan-picker-card ${isCurrent ? "current" : ""}`}>
                  <div className="plan-picker-name">{plan.name}</div>
                  <div className="plan-picker-price">{plan.priceLabel}</div>
                  <div className="plan-picker-words">
                    {plan.id === "free" ? plan.wordLimitLabel : `${plan.wordLimitLabel} words/mo`}
                  </div>
                  <button
                    className={`btn btn-block ${isCurrent ? "btn-secondary" : "btn-primary"}`}
                    onClick={() => handleSwitchPlan(plan.id, plan.name)}
                    disabled={isCurrent || switchingPlan !== null}
                  >
                    {isCurrent ? "Current Plan" : switchingPlan === plan.id ? "Switching..." : "Switch"}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
