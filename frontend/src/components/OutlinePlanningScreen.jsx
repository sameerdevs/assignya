import { useEffect, useRef, useState } from "react";
import { CompassIcon, CheckIcon, ClockIcon, SparkleIcon } from "./icons.jsx";

// Granular, frequently-rotating status line — cycles independently of the
// slower headline below so the screen always has *something* visibly
// updating, even during the stretches where the real outline-options call
// is just sitting on the network.
const STATUS_MESSAGES = [
  "Reading your assignment brief...",
  "Understanding assignment requirements...",
  "Detecting academic level...",
  "Identifying citation style...",
  "Creating outline option 1...",
  "Creating outline option 2...",
  "Creating outline option 3...",
  "Comparing outline quality...",
  "Selecting the strongest structures...",
  "Finalizing outline options...",
];
const STATUS_INTERVAL_MS = 1700;

// The big headline rotates slower — a handful of "what we're doing right
// now, in one sentence" framings rather than a single static title.
const HEADLINES = [
  "Creating your outline options...",
  "Building your academic structure...",
  "Finding the strongest outline approach...",
  "Organizing your assignment into logical sections...",
];
const HEADLINE_INTERVAL_MS = 3400;

// Conceptual stages for the "Step X of 5" framing, mapped off simulated
// percent thresholds — same easing idea as the old step checklist, just
// expressed as a single running count instead of a fixed list on screen.
const STEP_LABELS = [
  "Reading your brief",
  "Understanding requirements",
  "Drafting structures",
  "Comparing options",
  "Finalizing",
];

const PROGRESS_CAP = 92;
// How long (ms) after mount each Assignment Summary field "finishes
// detecting" and swaps from a skeleton to its real value — staggered so
// the card visibly fills in over the course of the wait instead of
// appearing all at once.
const FIELD_REVEAL_DELAYS_MS = [900, 1900, 2900, 3900, 5000];
const COMPLETE_PAUSE_MS = 850;

function formatSeconds(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return m > 0 ? `${m}:${String(rem).padStart(2, "0")}` : `${rem}s`;
}

function Skeleton({ width = "70%" }) {
  return <span className="outline-plan-skeleton" style={{ width }} />;
}

function SummaryRow({ label, value, revealed }) {
  return (
    <div className="outline-plan-summary-row">
      <span className="outline-plan-summary-label">{label}</span>
      <span className="outline-plan-summary-value">
        {revealed ? value || "Not specified" : <Skeleton />}
      </span>
    </div>
  );
}

/**
 * Dedicated, premium-feeling waiting screen for outline planning
 * (Generate.jsx). Deliberately separate from the shared ProgressScreen
 * component used by JobStatus.jsx's real draft-generation progress — that
 * screen is driven by genuine backend stage signals and is out of scope
 * here; this one simulates plausible progress for a single blocking
 * request the same way the old outline screen did, just with a richer
 * presentation.
 */
export default function OutlinePlanningScreen({ fields, completed, onCompleteNavigate }) {
  const [percent, setPercent] = useState(8);
  const [statusIndex, setStatusIndex] = useState(0);
  const [headlineIndex, setHeadlineIndex] = useState(0);
  const [revealedCount, setRevealedCount] = useState(0);
  const [startedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [showCompleteState, setShowCompleteState] = useState(false);
  const navigateTimerRef = useRef(null);

  // Simulated progress ticking, same easing as before: approaches (never
  // reaches) the cap so it never visibly "lies" by sitting at 100% while
  // still genuinely waiting on the response.
  useEffect(() => {
    if (completed) return;
    const interval = setInterval(() => {
      setPercent((prev) => Math.min(prev + (PROGRESS_CAP - prev) * 0.1, PROGRESS_CAP));
    }, 300);
    return () => clearInterval(interval);
  }, [completed]);

  useEffect(() => {
    if (completed) return;
    const interval = setInterval(() => {
      setStatusIndex((i) => (i + 1) % STATUS_MESSAGES.length);
    }, STATUS_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [completed]);

  useEffect(() => {
    if (completed) return;
    const interval = setInterval(() => {
      setHeadlineIndex((i) => (i + 1) % HEADLINES.length);
    }, HEADLINE_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [completed]);

  // Stagger the Assignment Summary fields in one at a time rather than
  // showing them all immediately (even though we already have the values
  // from the form) — makes the card feel like it's actively detecting
  // things, matching the rest of the screen's "working" feel.
  useEffect(() => {
    const timers = FIELD_REVEAL_DELAYS_MS.map((delay, idx) =>
      setTimeout(() => setRevealedCount((c) => Math.max(c, idx + 1)), delay)
    );
    return () => timers.forEach(clearTimeout);
  }, []);

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  // Completion transition: jump every field to revealed, hold at 100% with
  // a success state for a beat, then hand off to the caller to navigate —
  // instead of instantly swapping screens the moment the API resolves.
  useEffect(() => {
    if (!completed) return;
    setRevealedCount(FIELD_REVEAL_DELAYS_MS.length);
    setShowCompleteState(true);
    navigateTimerRef.current = setTimeout(() => {
      onCompleteNavigate?.();
    }, COMPLETE_PAUSE_MS);
    return () => clearTimeout(navigateTimerRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [completed]);

  const displayPercent = completed ? 100 : percent;
  const elapsedSeconds = (now - startedAt) / 1000;
  const showEstimate = !completed && displayPercent >= 8;
  const estimatedRemaining = showEstimate
    ? (elapsedSeconds / displayPercent) * (100 - displayPercent)
    : null;

  const stepIndex = Math.min(STEP_LABELS.length - 1, Math.floor(displayPercent / (100 / STEP_LABELS.length)));

  return (
    <div className="outline-plan-grid">
      <div className="outline-plan-side">
        <div className="outline-plan-card outline-plan-summary">
          <h4>Assignment summary</h4>
          <SummaryRow label="Assignment type" value={fields.assignmentType} revealed={revealedCount >= 1} />
          <SummaryRow label="Word count" value={fields.wordCount} revealed={revealedCount >= 2} />
          <SummaryRow label="Citation style" value={fields.citationStyle} revealed={revealedCount >= 3} />
          <SummaryRow label="Academic level" value={fields.academicLevel} revealed={revealedCount >= 4} />
          <SummaryRow label="Topic" value={fields.topic} revealed={revealedCount >= 5} />
        </div>
      </div>

      <div className="card outline-plan-main">
        <div className={`outline-plan-icon ${showCompleteState ? "is-complete" : ""}`}>
          {showCompleteState ? <CheckIcon width={30} height={30} /> : <CompassIcon />}
        </div>

        {showCompleteState ? (
          <>
            <h2>Outline options ready!</h2>
            <p className="outline-plan-message">Opening your outlines...</p>
          </>
        ) : (
          <>
            <h2 key={`headline-${headlineIndex}`} className="outline-plan-headline-fade">
              {HEADLINES[headlineIndex]}
            </h2>
            <p key={`status-${statusIndex}`} className="outline-plan-message outline-plan-status-fade">
              {STATUS_MESSAGES[statusIndex]}
            </p>
          </>
        )}

        <div className="outline-plan-timer">
          <span className="outline-plan-timer-elapsed">
            <ClockIcon /> {formatSeconds(elapsedSeconds)} elapsed
          </span>
          {showEstimate && <span className="outline-plan-timer-eta">~{formatSeconds(estimatedRemaining)} left</span>}
        </div>

        <div className="progress-bar-track outline-plan-bar-track">
          <div
            className={`progress-bar-fill ${showCompleteState ? "outline-plan-bar-complete" : ""}`}
            style={{ width: `${Math.max(4, displayPercent)}%` }}
          />
        </div>

        <div className="outline-plan-step-label">
          {showCompleteState ? "Done" : `Step ${stepIndex + 1} of ${STEP_LABELS.length} — ${STEP_LABELS[stepIndex]}`}
        </div>
      </div>

      <div className="outline-plan-side">
        <div className="outline-plan-card">
          <h4>What you'll receive</h4>
          <ul className="outline-plan-receive-list">
            {["Three outline options", "Recommended structure", "Fully editable sections", "Ready for draft generation"].map(
              (item, idx) => (
                <li key={item} style={{ animationDelay: `${idx * 120}ms` }}>
                  <CheckIcon />
                  <span>{item}</span>
                </li>
              )
            )}
          </ul>
        </div>
        <div className="outline-plan-card outline-plan-trust-note">
          <SparkleIcon />
          <span>No prose is written yet — these are section plans only.</span>
        </div>
      </div>
    </div>
  );
}
