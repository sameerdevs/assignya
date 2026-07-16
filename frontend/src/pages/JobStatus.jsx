import { useEffect, useState } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import AppLayout from "../components/AppLayout.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import { api } from "../api/client.js";

const POLL_INTERVAL_MS = 3000;

export default function JobStatus() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [job, setJob] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let interval;
    const poll = async () => {
      try {
        const { job } = await api.getJob(id);
        setJob(job);
        if (job.status === "awaiting_review") {
          navigate(`/review/${id}`, { replace: true });
        } else if (job.status === "done") {
          navigate(`/`, { replace: true });
        }
      } catch (err) {
        setError(err.message);
      }
    };
    poll();
    interval = setInterval(poll, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [id, navigate]);

  return (
    <AppLayout>
      <div className="page">
        <div className="page-header">
          <div>
            <h1>Generating your draft</h1>
            <p>This usually takes under a minute. You'll land on the review screen automatically.</p>
          </div>
        </div>

        {error && <div className="error-banner">{error}</div>}

        <div className="card card-padded" style={{ display: "flex", alignItems: "center", gap: 16 }}>
          {job?.status !== "failed" && <div className="spinner spinner-dark" />}
          <div style={{ flex: 1 }}>
            {job ? (
              <>
                <StatusBadge status={job.status} />
                {job.status === "failed" && (
                  <div className="error-banner" style={{ marginTop: 12 }}>
                    {job.error_message || "Generation failed. Please try again."}
                  </div>
                )}
              </>
            ) : (
              "Loading..."
            )}
          </div>
        </div>

        {job?.status === "failed" && (
          <Link to="/generate" className="btn btn-primary" style={{ marginTop: 16 }}>
            Start a new project
          </Link>
        )}
      </div>
    </AppLayout>
  );
}
