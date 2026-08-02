import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import AppLayout from "../components/AppLayout.jsx";
import Seo from "../components/Seo.jsx";
import { SparkleIcon, CheckIcon } from "../components/icons.jsx";
import { api } from "../api/client.js";

const POLL_INTERVAL_MS = 3000;

// Distinct stage keys from the ones the original draft-generation pipeline
// uses ("humanizing" is already taken there — see pipeline.js/
// DraftGenerationScreen.jsx) so the two progress screens never collide.
const STEPS = [
  { key: "queued", label: "Queued" },
  { key: "submitting", label: "Submitting to Assignya Humanizer™" },
  { key: "processing", label: "Rewriting your draft, section by section" },
  { key: "finalizing", label: "Finalizing your document" },
];

export default function HumanizeStatus() {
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
        if (job.status === "awaiting_review" && job.progress_stage !== "failed") {
          navigate(`/review/${id}`, { replace: true });
        }
      } catch (err) {
        setError(err.message);
      }
    };
    poll();
    interval = setInterval(poll, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, navigate]);

  const failed = job?.status === "awaiting_review" && job?.progress_stage === "failed";

  if (failed) {
    return (
      <AppLayout>
        <Seo noindex path="/humanize" />
        <div className="page" style={{ maxWidth: 640 }}>
          <div className="page-header">
            <h1>Humanizing didn't go through</h1>
          </div>
          <div className="error-banner">
            <div style={{ fontWeight: 600, marginBottom: 6 }}>
              Assignya Humanizer™ couldn't process this draft.
            </div>
            <div>{job.error_message || "An unknown error occurred."}</div>
          </div>
          <div style={{ marginTop: 16 }}>
            <button className="btn btn-primary" onClick={() => navigate(`/review/${id}`)}>
              Back to Review
            </button>
          </div>
        </div>
      </AppLayout>
    );
  }

  const percent = Math.max(4, Math.min(100, job?.progress_percent ?? 5));
  const stageKey = job?.progress_stage || "queued";
  const activeIndex = STEPS.findIndex((s) => s.key === stageKey);
  const stepPosition = activeIndex === -1 ? 0 : activeIndex;

  return (
    <AppLayout>
      <Seo noindex path="/humanize" />
      <div className="page" style={{ maxWidth: 720 }}>
        {error && <div className="error-banner">{error}</div>}
        <div className="card outline-plan-main">
          <div className="outline-plan-icon">
            <SparkleIcon />
          </div>
          <h2>Humanizing Your Draft</h2>
          <p className="outline-plan-message">
            Running your draft through Assignya Humanizer™ to smooth flow and vocabulary before export.
          </p>

          <div className="progress-bar-track outline-plan-bar-track">
            <div className="progress-bar-fill" style={{ width: `${percent}%` }} />
          </div>

          <div className="outline-plan-step-label">
            Step {stepPosition + 1} of {STEPS.length}: {STEPS[stepPosition].label}
          </div>

          <div className="draft-gen-steps">
            {STEPS.map((step, idx) => {
              const isDone = activeIndex === -1 ? false : idx < activeIndex;
              const isActive = idx === activeIndex;
              return (
                <div key={step.key} className={`progress-step ${isDone ? "done" : ""} ${isActive ? "active" : ""}`}>
                  <span className="progress-step-marker">{isDone ? <CheckIcon /> : idx + 1}</span>
                  <span>{step.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
