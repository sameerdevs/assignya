import { useEffect, useState } from "react";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import AppLayout from "../components/AppLayout.jsx";
import Seo from "../components/Seo.jsx";
import { GraduationCapFilledIcon, CheckIcon } from "../components/icons.jsx";
import { api } from "../api/client.js";

const POLL_INTERVAL_MS = 3000;
const MOCK_TICK_MS = 400;
const MOCK_TICK_PERCENT = 8;

// Distinct stage keys from the ones the original draft-generation pipeline
// uses ("humanizing" is already taken there — see pipeline.js/
// DraftGenerationScreen.jsx) so the two progress screens never collide.
const STEPS = [
  { key: "queued", label: "Queued" },
  { key: "submitting", label: "Submitting to Assignya Humanizer™" },
  { key: "processing", label: "Rewriting your draft, section by section" },
  { key: "finalizing", label: "Finalizing your document" },
];

// Mirrors the real percent bands humanizeWorker.js emits (submitting=10,
// processing 15-85, finalizing=95) so the dev-only fake progress looks the
// same as the real thing.
function mockStageForPercent(percent) {
  if (percent < 10) return "queued";
  if (percent < 15) return "submitting";
  if (percent < 90) return "processing";
  return "finalizing";
}

function countWords(text) {
  return text?.trim() ? text.trim().split(/\s+/).length : 0;
}

// Mirrors DraftGenerationScreen.jsx's DraftPreview — same section-by-section
// live preview card, but "humanizing" rather than "writing" a fresh section,
// since the sections here already have their original draft text.
function HumanizePreview({ job, percent }) {
  const outlineSections = job?.manual_overrides?.selected_outline?.sections;
  const sections =
    Array.isArray(outlineSections) && outlineSections.length > 0
      ? outlineSections
      : [{ heading: "Introduction" }, { heading: "Body" }, { heading: "Conclusion" }];
  const totalWords = countWords(job?.draft_content) || job?.formatting_spec?.target_word_count || 1500;

  const total = sections.length;
  const completed = Math.min(total, Math.floor((percent / 100) * total));
  const humanizedWords = Math.round((percent / 100) * totalWords);

  return (
    <div className="card outline-plan-card draft-preview-card">
      <h4>Live Draft Preview</h4>
      <div className="draft-preview-sections">
        {sections.map((section, idx) => {
          const state = idx < completed ? "done" : idx === completed ? "writing" : "pending";
          return (
            <div key={section.number || idx} className={`draft-preview-section ${state}`}>
              <div className="draft-preview-heading">{section.heading}</div>
              {state === "done" && (
                <>
                  <span className="draft-preview-line" style={{ width: "92%" }} />
                  <span className="draft-preview-line" style={{ width: "76%" }} />
                </>
              )}
              {state === "writing" && <span className="draft-preview-writing">Humanizing...</span>}
              {state === "pending" && <span className="draft-preview-pending">Pending</span>}
            </div>
          );
        })}
      </div>
      <div className="draft-preview-stats">
        <div className="draft-preview-stat">
          <div className="draft-preview-stat-value">{humanizedWords.toLocaleString()}</div>
          <div className="draft-preview-stat-label">Words humanized</div>
        </div>
        <div className="draft-preview-stat">
          <div className="draft-preview-stat-value">
            {completed} / {total}
          </div>
          <div className="draft-preview-stat-label">Sections completed</div>
        </div>
      </div>
    </div>
  );
}

export default function HumanizeStatus() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const devMock = location.state?.devMock;
  const [job, setJob] = useState(null);
  const [error, setError] = useState(null);
  const [mockPercent, setMockPercent] = useState(0);

  // Dev-only: simulate progress locally instead of calling the real
  // humanizer — no draft was ever sent anywhere, nothing is billed.
  useEffect(() => {
    if (!devMock) return;
    const interval = setInterval(() => {
      setMockPercent((p) => Math.min(100, p + MOCK_TICK_PERCENT));
    }, MOCK_TICK_MS);
    return () => clearInterval(interval);
  }, [devMock]);

  useEffect(() => {
    if (!devMock) return;
    setJob({ progress_percent: mockPercent, progress_stage: mockStageForPercent(mockPercent) });
    if (mockPercent >= 100) {
      navigate(`/review/${id}`, {
        replace: true,
        state: { devMock: true, job: { ...location.state.job, humanized: true } },
      });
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
  }, [id, navigate, devMock]);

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
      <div className="page" style={{ maxWidth: 1080 }}>
        {error && <div className="error-banner">{error}</div>}
        <div className="humanize-gen-grid">
          <div className="card outline-plan-main">
            <div className="outline-plan-icon">
              <GraduationCapFilledIcon />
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

          <div className="outline-plan-side">
            <HumanizePreview job={job} percent={percent} />
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
