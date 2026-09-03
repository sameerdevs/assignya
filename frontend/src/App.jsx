import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./context/AuthContext.jsx";
import SiteLock from "./components/SiteLock.jsx";
import Landing from "./pages/Landing.jsx";
import Privacy from "./pages/Privacy.jsx";
import Terms from "./pages/Terms.jsx";
import Faq from "./pages/Faq.jsx";
import Contact from "./pages/Contact.jsx";
import Login from "./pages/Login.jsx";
import Signup from "./pages/Signup.jsx";
import ForgotPassword from "./pages/ForgotPassword.jsx";
import ResetPassword from "./pages/ResetPassword.jsx";
import VerifyEmail from "./pages/VerifyEmail.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Generate from "./pages/Generate.jsx";
import OutlineSelect from "./pages/OutlineSelect.jsx";
import JobStatus from "./pages/JobStatus.jsx";
import HumanizeStatus from "./pages/HumanizeStatus.jsx";
import Review from "./pages/Review.jsx";
import Account from "./pages/Account.jsx";
import Plans from "./pages/Plans.jsx";
import ReferralRedirect from "./pages/ReferralRedirect.jsx";
import AdminUsage from "./pages/AdminUsage.jsx";
import AppLayout from "./components/AppLayout.jsx";
import { ShieldIcon } from "./components/icons.jsx";

// Unlike PublicOnlyRoute below, this genuinely has to wait — it can't know
// whether to show private content until the session check resolves. It shows
// a spinner rather than returning null, because the API it's waiting on can
// cold-start for 30s+ and a blank screen for that long is indistinguishable
// from the site being broken.
function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div style={{ display: "flex", justifyContent: "center", padding: "4rem" }}>
        <div className="spinner" role="status" aria-label="Loading" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

// Login/signup/forgot-password redirect an already-signed-in user straight
// to their dashboard instead of showing a form they don't need — except
// #pricing, which a logged-in user can land on deliberately (see
// PlanUsagePanel's "More info" link) to compare plans in full without
// leaving the pricing table's own layout/detail behind. The landing page
// itself is intentionally NOT gated this way — the sidebar's "Visit
// Website" link needs a signed-in user to actually be able to stay on "/"
// instead of bouncing straight back to the dashboard.
function PublicOnlyRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  // Render the form immediately instead of blocking on the session check.
  // That check is only a convenience — bouncing an already-signed-in user to
  // their dashboard — not a security boundary, and nothing behind it is
  // private. Blocking on it meant that whenever the API cold-started (Render
  // spins the service down; /me has been measured at 22s+), /signup and
  // /login rendered as a blank white page, and refreshing only restarted the
  // same wait. A signed-in user now sees the form for a moment before the
  // redirect, which is a far better failure than a blank screen.
  if (loading) return children;
  if (user && location.hash !== "#pricing") return <Navigate to="/dashboard" replace />;
  return children;
}

// The backend enforces this for real (middleware/auth.js's
// requireVerifiedEmail on the generation router). This exists so an
// unconfirmed user isn't walked through an entire project brief before the
// API refuses it — the dashboard banner said to confirm, then "New Project"
// opened the full form anyway, which reads as the warning being cosmetic.
//
// `undefined` is treated as verified: a /me response cached from before this
// feature shipped has no email_verified field, and a stale session should not
// be locked out of the product.
function VerifiedOnlyRoute({ children }) {
  const { user } = useAuth();
  if (user && user.email_verified === false) {
    return (
      <AppLayout>
        <div className="empty-state">
          <div className="empty-state-icon">
            <ShieldIcon width={24} height={24} />
          </div>
          <h3>Confirm Your Email to Start a Project</h3>
          <p>
            We sent a confirmation link to <strong>{user.email}</strong>. Open it and
            you'll be able to create projects and generate drafts right away.
          </p>
          <p style={{ fontSize: "0.85rem" }}>
            Can't find it? Check your spam folder, or use “Resend the email” in the
            banner at the top of the page.
          </p>
          <Link to="/dashboard" className="btn btn-secondary">
            Back to Dashboard
          </Link>
        </div>
      </AppLayout>
    );
  }
  return children;
}

export default function App() {
  return (
    <SiteLock>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/faq" element={<Faq />} />
        <Route path="/contact" element={<Contact />} />
        <Route
          path="/login"
          element={
            <PublicOnlyRoute>
              <Login />
            </PublicOnlyRoute>
          }
        />
        <Route
          path="/signup"
          element={
            <PublicOnlyRoute>
              <Signup />
            </PublicOnlyRoute>
          }
        />
        <Route
          path="/forgot-password"
          element={
            <PublicOnlyRoute>
              <ForgotPassword />
            </PublicOnlyRoute>
          }
        />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/generate"
          element={
            <ProtectedRoute>
              <VerifiedOnlyRoute>
                <Generate />
              </VerifiedOnlyRoute>
            </ProtectedRoute>
          }
        />
        <Route
          path="/generate/outline"
          element={
            <ProtectedRoute>
              <VerifiedOnlyRoute>
                <OutlineSelect />
              </VerifiedOnlyRoute>
            </ProtectedRoute>
          }
        />
        <Route
          path="/jobs/:id"
          element={
            <ProtectedRoute>
              <JobStatus />
            </ProtectedRoute>
          }
        />
        <Route
          path="/humanize/:id"
          element={
            <ProtectedRoute>
              <HumanizeStatus />
            </ProtectedRoute>
          }
        />
        <Route
          path="/review/:id"
          element={
            <ProtectedRoute>
              <Review />
            </ProtectedRoute>
          }
        />
        <Route
          path="/account"
          element={
            <ProtectedRoute>
              <Account />
            </ProtectedRoute>
          }
        />
        <Route
          path="/plans"
          element={
            <ProtectedRoute>
              <Plans />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/usage"
          element={
            <ProtectedRoute>
              <AdminUsage />
            </ProtectedRoute>
          }
        />
        <Route path="/r/:code" element={<ReferralRedirect />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </SiteLock>
  );
}
