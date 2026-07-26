import { useEffect, useState } from "react";
import { CheckIcon, ClockIcon } from "./icons.jsx";

function formatSeconds(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return m > 0 ? `${m}:${String(rem).padStart(2, "0")}` : `${rem}s`;
}

/**
 * Reusable attractive progress screen used both for outline planning
 * (Generate.jsx, simulated progress — a single blocking request with no
 * granular server signal) and draft generation (JobStatus.jsx, real
 * progress driven by the backend's progress_stage/progress_percent).
 *
 * The countdown is a genuine extrapolation from observed progress (elapsed
 * time / percent so far * remaining percent), recomputed every tick as
 * percent moves — not a hardcoded guess — so it tightens up as more of the
 * real signal comes in, the same technique build tools use for ETAs. It's
 * still an estimate (labeled "~"), never presented as exact.
 *
 * `sideLeft` / `sideRight` / `bottomContent` are optional slots the caller
 * can fill with supporting content (tips, jokes, an interactive widget) so
 * the screen doesn't read as a mostly-empty centered card on wide viewports.
 */
export default function ProgressScreen({
  icon,
  title,
  message,
  percent,
  steps,
  activeKey,
  startedAt,
  sideLeft,
  sideRight,
  bottomContent,
}) {
  const activeIndex = steps.findIndex((s) => s.key === activeKey);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  const elapsedSeconds = startedAt ? (now - startedAt) / 1000 : 0;
  const clampedPercent = Math.max(0, Math.min(100, percent));
  // Extrapolating off less than ~8% complete swings wildly (a 1-second head
  // start can imply a 2-minute total), so the estimate only shows once
  // there's enough signal to be worth showing at all.
  const showEstimate = startedAt && clampedPercent >= 8 && clampedPercent < 100;
  const estimatedRemaining = showEstimate
    ? (elapsedSeconds / clampedPercent) * (100 - clampedPercent)
    : null;

  return (
    <div className="progress-page-grid">
      {sideLeft && <div className="progress-side progress-side-left">{sideLeft}</div>}

      <div className="card card-padded progress-screen">
        {icon && <div className="progress-screen-icon">{icon}</div>}
        <h2>{title}</h2>
        <p className="progress-screen-message">{message}</p>

        {startedAt && (
          <div className="progress-timer">
            <span className="progress-timer-elapsed">
              <ClockIcon /> {formatSeconds(elapsedSeconds)} elapsed
            </span>
            {showEstimate && (
              <span className="progress-timer-eta">~{formatSeconds(estimatedRemaining)} left</span>
            )}
          </div>
        )}

        <div className="progress-bar-track">
          <div className="progress-bar-fill" style={{ width: `${Math.max(4, clampedPercent)}%` }} />
        </div>

        <div className="progress-steps">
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

      {sideRight && <div className="progress-side progress-side-right">{sideRight}</div>}

      {bottomContent && <div className="progress-bottom">{bottomContent}</div>}
    </div>
  );
}
