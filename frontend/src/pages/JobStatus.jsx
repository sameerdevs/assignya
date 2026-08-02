import { useEffect, useState } from "react";
import { useNavigate, useParams, useLocation, Link } from "react-router-dom";
import AppLayout from "../components/AppLayout.jsx";
import Seo from "../components/Seo.jsx";
import DraftGenerationScreen from "../components/DraftGenerationScreen.jsx";
import DevSkipButton from "../components/DevSkipButton.jsx";
import { api } from "../api/client.js";
import { friendlyGenerationError } from "../utils/format.js";
import { buildMockJobInProgress, buildMockJobCompleted, mockProgressStageForPercent } from "../utils/devMocks.js";

const POLL_INTERVAL_MS = 3000;
const MOCK_TICK_MS = 500;
const MOCK_TICK_PERCENT = 6;

export default function JobStatus() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const devMock = location.state?.devMock;
  const [job, setJob] = useState(null);
  const [error, setError] = useState(null);
  const [retrying, setRetrying] = useState(false);
  const [mockPercent, setMockPercent] = useState(0);

  // Dev-only: simulate progress locally instead of polling the real API —
  // no job was ever created on the backend, so there's nothing to poll and
  // nothing being billed to an LLM provider.
  useEffect(() => {
    if (!devMock) return;
    const interval = setInterval(() => {
      setMockPercent((p) => Math.min(100, p + MOCK_TICK_PERCENT));
    }, MOCK_TICK_MS);
    return () => clearInterval(interval);
  }, [devMock]);

  useEffect(() => {
    if (!devMock) return;
    setJob(buildMockJobInProgress({ jobPayload: location.state.jobPayload, outline: location.state.outline, percent: mockPercent }));
    if (mockPercent >= 100) {
      const completed = buildMockJobCompleted({ jobPayload: location.state.jobPayload, outline: location.state.outline });
      navigate("/review/dev-mock", { replace: true, state: { devMock: true, job: completed } });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [devMock, mockPercent]);

  useEffect(() => {
    if (devMock) return;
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, navigate, devMock]);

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
              Start a New Project
            </Link>
          </div>
        </div>
      </AppLayout>
    );
  }

  const percent = devMock ? mockPercent : job?.progress_percent ?? 5;
  const stageKey = devMock ? mockProgressStageForPercent(mockPercent) : job?.progress_stage || "starting";

  return (
    <AppLayout>
      <Seo noindex path="/jobs" />
      <div className="page" style={{ maxWidth: 1280 }}>
        {error && <div className="error-banner">{error}</div>}
        <DraftGenerationScreen job={job} stageKey={stageKey} percent={percent} />
        {devMock && (
          <div className="dev-skip-bar">
            <DevSkipButton label="Dev skip to final document" onClick={() => setMockPercent(100)} />
          </div>
        )}
      </div>
    </AppLayout>
  );
}
