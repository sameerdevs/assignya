import AppLayout from "../components/AppLayout.jsx";
import Seo from "../components/Seo.jsx";
import PlanUsagePanel from "../components/PlanUsagePanel.jsx";
import ReferralPanel from "../components/ReferralPanel.jsx";

// A dedicated home for plan-switching and buying extra words — the same
// PlanUsagePanel also lives at the bottom of Account Settings, but users
// upgrading mid-session shouldn't have to find it buried under profile and
// writing-style sections first.
export default function Plans() {
  return (
    <AppLayout>
      <Seo noindex path="/plans" />
      <div className="page">
        <div className="page-header" style={{ marginBottom: 12 }}>
          <div>
            <h1>Subscriptions &amp; Plans</h1>
            <p>Switch plans, manage billing, or buy extra words.</p>
          </div>
        </div>
        <PlanUsagePanel returnTo="/plans" />
        <div style={{ marginTop: 20 }}>
          <ReferralPanel />
        </div>
      </div>
    </AppLayout>
  );
}
