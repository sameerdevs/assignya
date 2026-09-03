import { useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";

// The clean, shareable /r/CODE link shown in ReferralPanel. Internally the
// signup flow only understands ?ref=CODE (see Signup.jsx, mirroring the
// existing ?plan= pattern) — this route exists purely so a link dropped in
// a text/DM/bio reads short and clean rather than exposing that querystring.
export default function ReferralRedirect() {
  const { code } = useParams();
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (loading) return;
    if (!user) navigate(`/signup?ref=${encodeURIComponent(code)}`, { replace: true });
  }, [loading, user, code, navigate]);

  if (!loading && user) {
    return (
      <div style={{ display: "flex", justifyContent: "center", padding: "4rem", textAlign: "center" }}>
        <p>You're already signed in. Referral links are for new accounts.</p>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", justifyContent: "center", padding: "4rem" }}>
      <div className="spinner" role="status" aria-label="Loading" />
    </div>
  );
}
