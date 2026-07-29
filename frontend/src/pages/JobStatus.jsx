import { useEffect, useState } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import AppLayout from "../components/AppLayout.jsx";
import DraftGenerationScreen from "../components/DraftGenerationScreen.jsx";
import { api } from "../api/client.js";
import { friendlyGenerationError } from "../utils/format.js";

const POLL_INTERVAL_MS = 3000;

export default function JobStatus() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [job, setJob] = useState(null);
  const [error, setError] = useState(null);
  const [retrying, setRetrying] = useState(false);
  // Timestamp for when this screen started watching the job — used for the
  // elapsed-time/ETA display. Set once on mount rather than from
  // job.created_at so it reflects real wall-clock time actually spent
  // watching this screen, not including any earlier queueing delay.
  const [startedAt] = useState(() => Date.now());

  useEffect(() => {
    let interval;
    const poll = async () => {
      try {
        const { job } = await api.getJob(id);
        setJob(job);
        if (job.status === "awaiting_review") {
          navigate(`/review/${id}`, { replace: true });
        } else if (job.status === "done") {
          navigate("/dashboard", { replace: true });
        }
      } catch (err) {
        setError(err.message);
      }
    };
    poll();
    interval = setInterval(poll, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [id, navigate]);

  if (job?.status === "failed") {
    const { title, suggestion } = friendlyGenerationError(job.error_message);
    const handleRetry = async () => {
      setRetrying(true);
      try {
        await api.regenerateJob(id, {});
        setJob(null);
      } catch (err) {
        setError(err.message);
        setRetrying(false);
      }
    };
    return (
      <AppLayout>
        <div className="page">
          <div className="page-header">
            <div>
              <h1>This draft didn't come together</h1>
            </div>
          </div>
          <div className="error-banner">
            <div style={{ fontWeight: 600, marginBottom: 6 }}>{title}</div>
            <div>{suggestion}</div>
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
            <button className="btn btn-primary" onClick={handleRetry} disabled={retrying}>
              {retrying ? "Retrying..." : "Retry"}
            </button>
            <Link to="/generate" className="btn btn-secondary">
              Start a new project
            </Link>
          </div>
        </div>
      </AppLayout>
    );
  }

  const percent = job?.progress_percent ?? 5;
  const stageKey = job?.progress_stage || "starting";

  return (
    <AppLayout>
      <div className="page" style={{ maxWidth: 1280 }}>
        {error && <div className="error-banner">{error}</div>}
        <DraftGenerationScreen job={job} stageKey={stageKey} percent={percent} startedAt={startedAt} />
      </div>
    </AppLayout>
  );
}
