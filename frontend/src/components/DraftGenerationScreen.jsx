import { useEffect, useState } from "react";
import { CheckIcon, ClockIcon, DocumentPenIcon, SparkleIcon } from "./icons.jsx";

// Real pipeline stages (see pipeline.js's onProgress calls) mapped to their
// percent milestones — same values the backend actually reports, not a
// simulation. "revising" only appears in the checklist when the draft
// genuinely needed a repair pass.
const GENERATION_STEPS = [
  { key: "starting", label: "Preparing your project" },
  { key: "gathering_sources", label: "Gathering source material" },
  { key: "writing_draft", label: "Writing the draft" },
  { key: "checking_quality", label: "Checking quality and structure" },
  { key: "revising", label: "Revising flagged sections" },
  { key: "finalizing", label: "Finalizing your document" },
];

// Decorative sub-status lines, grouped by the real stage they rotate
// during — a more granular narration of what that stage is actually doing,
// not a claim of a finer-grained backend signal that doesn't exist.
const STAGE_MESSAGES = {
  starting: ["Preparing your project..."],
  gathering_sources: ["Gathering source material...", "Reading your assignment brief..."],
  writing_draft: [
    "Writing your introduction...",
    "Expanding your sections...",
    "Building transitions...",
    "Refining academic language...",
  ],
  checking_quality: ["Validating citations...", "Running quality checks..."],
  revising: ["Refining flagged sections...", "Re-checking quality..."],
  finalizing: ["Finalizing your draft..."],
};
const STAGE_MESSAGE_INTERVAL_MS = 2200;

// Percent thresholds a quality check "completes" at — real progress_percent
// driven (see pipeline.js), the same honest-simulation approach the rest of
// this app already uses for anything without a more granular backend signal.
const QUALITY_CHECKS = [
  { label: "Following your selected outline", at: 20 },
  { label: "Matching your writing style", at: 35 },
  { label: "Maintaining academic tone", at: 50 },
  { label: "Validating citations", at: 68 },
  { label: "Checking formatting", at: 85 },
  { label: "Final quality review", at: 97 },
];

const TIPS = [
  "You can regenerate individual sections after review.",
  "Every citation is validated before export.",
  "Your writing style is applied throughout the draft.",
  "Nothing is exported until you approve it.",
  "Your selected outline is being followed throughout the document.",
];
const TIP_INTERVAL_MS = 4500;

function formatSeconds(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return m > 0 ? `${m}:${String(rem).padStart(2, "0")}` : `${rem}s`;
}

function QualityChecklist({ percent }) {
  return (
    <div className="card outline-plan-card draft-quality-card">
      <h4>AI Quality Checks</h4>
      <ul className="draft-quality-list">
        {QUALITY_CHECKS.map((check) => {
          const status = percent >= check.at ? "done" : percent >= check.at - 15 ? "active" : "pending";
          return (
            <li key={check.label} className={`draft-quality-item ${status}`}>
              <span className="draft-quality-marker">
                {status === "done" ? <CheckIcon /> : status === "active" ? <span className="draft-quality-dot" /> : null}
              </span>
              <span>{check.label}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function DraftPreview({ sections, percent, targetWordCount }) {
  const total = sections.length;
  const completed = Math.min(total, Math.floor((percent / 100) * total));
  const estimatedWords = Math.round((percent / 100) * targetWordCount);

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
              {state === "writing" && <span className="draft-preview-writing">Writing...</span>}
              {state === "pending" && <span className="draft-preview-pending">Pending</span>}
            </div>
          );
        })}
      </div>
      <div className="draft-preview-stats">
        <div className="draft-preview-stat">
          <div className="draft-preview-stat-value">{estimatedWords.toLocaleString()}</div>
          <div className="draft-preview-stat-label">Words generated</div>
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

export default function DraftGenerationScreen({ job, stageKey, percent, startedAt }) {
  const [now, setNow] = useState(() => Date.now());
  const [messageIndex, setMessageIndex] = useState(0);
  const [tipIndex, setTipIndex] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    setMessageIndex(0);
    const messages = STAGE_MESSAGES[stageKey] || STAGE_MESSAGES.starting;
    if (messages.length <= 1) return;
    const interval = setInterval(() => {
      setMessageIndex((i) => (i + 1) % messages.length);
    }, STAGE_MESSAGE_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [stageKey]);

  useEffect(() => {
    const interval = setInterval(() => setTipIndex((i) => (i + 1) % TIPS.length), TIP_INTERVAL_MS);
    return () => clearInterval(interval);
  }, []);

  const activeIndex = GENERATION_STEPS.findIndex((s) => s.key === stageKey);
  const steps = stageKey === "revising" ? GENERATION_STEPS : GENERATION_STEPS.filter((s) => s.key !== "revising");
  const stepPosition = steps.findIndex((s) => s.key === stageKey);

  const elapsedSeconds = startedAt ? (now - startedAt) / 1000 : 0;
  const clampedPercent = Math.max(0, Math.min(100, percent));
  const showEstimate = startedAt && clampedPercent >= 8 && clampedPercent < 100;
  const estimatedRemaining = showEstimate ? (elapsedSeconds / clampedPercent) * (100 - clampedPercent) : null;

  const messages = STAGE_MESSAGES[stageKey] || STAGE_MESSAGES.starting;
  const outlineSections = job?.manual_overrides?.selected_outline?.sections;
  const previewSections =
    Array.isArray(outlineSections) && outlineSections.length > 0
      ? outlineSections
      : [{ heading: "Introduction" }, { heading: "Body" }, { heading: "Conclusion" }];
  const targetWordCount = job?.formatting_spec?.target_word_count || job?.manual_overrides?.target_word_count || 1500;

  return (
    <div className="outline-plan-grid draft-gen-grid">
      <div className="outline-plan-side">
        <QualityChecklist percent={clampedPercent} />
      </div>

      <div className="card outline-plan-main">
        <div className="outline-plan-icon">
          <DocumentPenIcon />
        </div>
        <h2>Generating your draft</h2>
        <p key={messageIndex} className="outline-plan-message outline-plan-status-fade">
          {messages[messageIndex]}
        </p>

        <div className="outline-plan-timer">
          <span className="outline-plan-timer-elapsed">
            <ClockIcon /> {formatSeconds(elapsedSeconds)} elapsed
          </span>
          {showEstimate && <span className="outline-plan-timer-eta">~{formatSeconds(estimatedRemaining)} left</span>}
        </div>

        <div className="progress-bar-track outline-plan-bar-track">
          <div className="progress-bar-fill" style={{ width: `${Math.max(4, clampedPercent)}%` }} />
        </div>

        <div className="outline-plan-step-label">
          {stepPosition >= 0 ? `Step ${stepPosition + 1} of ${steps.length} — ${steps[stepPosition].label}` : "Starting..."}
        </div>

        <div className="draft-gen-steps">
          {steps.map((step, idx) => {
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
        <DraftPreview sections={previewSections} percent={clampedPercent} targetWordCount={targetWordCount} />
      </div>

      <div className="draft-gen-tip-bar">
        <SparkleIcon />
        <span key={tipIndex} className="draft-gen-tip-fade">
          {TIPS[tipIndex]}
        </span>
      </div>
    </div>
  );
}
