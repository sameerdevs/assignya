import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import AppLayout from "../components/AppLayout.jsx";
import Seo from "../components/Seo.jsx";
import DevSkipButton from "../components/DevSkipButton.jsx";
import FreeLimitModal from "../components/FreeLimitModal.jsx";
import { api } from "../api/client.js";
import { CheckIcon, LayersIcon, StarIcon } from "../components/icons.jsx";

// A clean, scannable outline preview — top-level sections numbered and
// bold, subsections indented and muted, a divider between top-level
// sections. Deliberately drops each section's one-sentence description
// here (kept in the Compare modal instead) so the card reads as a quick
// structural skim, not another wall of text.
function OutlinePreview({ sections }) {
  return (
    <ol className="outline-preview">
      {sections.map((section, idx) => (
        <li key={section.number} className="outline-preview-section">
          <div className="outline-preview-heading">
            <span className="outline-preview-number">{section.number}</span>
            {section.heading}
          </div>
          {section.subsections?.length > 0 && (
            <ul className="outline-preview-subsections">
              {section.subsections.map((sub) => (
                <li key={sub.number}>
                  <span className="outline-preview-number">{sub.number}</span>
                  {sub.heading}
                </li>
              ))}
            </ul>
          )}
          {idx < sections.length - 1 && <div className="outline-preview-divider" />}
        </li>
      ))}
    </ol>
  );
}

function OutlineCard({ outline, index, selected, isRecommended, recommendedReason, onChoose, submitting }) {
  const dimmed = submitting && !selected;
  return (
    <div
      className={`outline-card ${isRecommended ? "recommended" : ""} ${selected ? "selected" : ""} ${dimmed ? "dimmed" : ""}`}
    >
      {isRecommended && (
        <div className="outline-recommended-badge">
          <StarIcon />
          Recommended
        </div>
      )}

      <h3 className="outline-card-title">Outline {index + 1}</h3>
      <p className={`outline-card-description ${isRecommended && recommendedReason ? "is-reason" : ""}`}>
        {isRecommended && recommendedReason ? recommendedReason : outline.summary}
      </p>

      <div className="outline-preview-frame">
        <OutlinePreview sections={outline.sections} />
      </div>

      <button
        className={`btn ${selected ? "btn-secondary" : "btn-primary"} btn-block outline-card-btn`}
        onClick={onChoose}
        disabled={submitting}
      >
        {selected && submitting ? (
          <>
            <CheckIcon /> Selected
          </>
        ) : (
          "Use This Outline"
        )}
      </button>
    </div>
  );
}

function CompareModal({ outlines, recommendedIndex, onClose }) {
  return (
    <div className="outline-compare-overlay" onClick={onClose}>
      <div className="outline-compare-modal" onClick={(e) => e.stopPropagation()}>
        <div className="outline-compare-header">
          <h3>Compare All Outlines</h3>
          <button className="outline-compare-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <div className="outline-compare-columns">
          {outlines.map((outline, idx) => (
            <div key={idx} className="outline-compare-col">
              <div className="outline-compare-col-title">
                Outline {idx + 1}
                {recommendedIndex === idx + 1 && <span className="outline-compare-rec-tag">Recommended</span>}
              </div>
              <p className="outline-compare-why">{outline.summary}</p>
              <ol className="outline-compare-headings">
                {outline.sections.map((section) => (
                  <li key={section.number}>
                    <span className="outline-preview-number">{section.number}</span>
                    {section.heading}
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function OutlineSelect() {
  const navigate = useNavigate();
  const location = useLocation();
  const { outlines, recommendedIndex, recommendedReason, jobPayload } = location.state || {};

  const [submitting, setSubmitting] = useState(false);
  const [chosenIndex, setChosenIndex] = useState(null);
  const [error, setError] = useState(null);
  const [showCompare, setShowCompare] = useState(false);
  const gridRef = useRef(null);

  // Free stops here by design (see backend/src/config/plans.js's
  // draftGeneration flag) — outline options are as far as it goes.
  // Fetched once on mount rather than gated by a route-level prop so this
  // page doesn't need a different wrapper for Free vs paid students; the
  // paywall only ever shows once they actually try to proceed.
  const [isFreePlan, setIsFreePlan] = useState(false);
  const [showPaywall, setShowPaywall] = useState(false);
  useEffect(() => {
    let cancelled = false;
    api
      .getUsage()
      .then(({ usage }) => {
        if (!cancelled) setIsFreePlan(usage?.planId === "free");
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // The full summary/reason text must always show in full (never truncated),
  // but its length varies per outline — so the preview box below it would
  // otherwise start at a different height on every card. Measures each
  // description's natural height and sets them all to the tallest one,
  // rather than clamping/truncating text to force a fixed height.
  useLayoutEffect(() => {
    const equalizeDescriptionHeights = () => {
      const grid = gridRef.current;
      if (!grid) return;
      const descriptions = [...grid.querySelectorAll(".outline-card-description")];
      if (descriptions.length === 0) return;
      descriptions.forEach((el) => {
        el.style.height = "auto";
      });
      const maxHeight = Math.max(...descriptions.map((el) => el.scrollHeight));
      descriptions.forEach((el) => {
        el.style.height = `${maxHeight}px`;
      });
    };
    equalizeDescriptionHeights();
    window.addEventListener("resize", equalizeDescriptionHeights);
    return () => window.removeEventListener("resize", equalizeDescriptionHeights);
  }, [outlines]);

  if (!outlines || !jobPayload) {
    return (
      <AppLayout>
        <div className="page">
          <div className="card card-padded">
            <p>No outline options to show. Start a new project first.</p>
            <button className="btn btn-primary" style={{ marginTop: 12 }} onClick={() => navigate("/generate")}>
              Back to New Project
            </button>
          </div>
        </div>
      </AppLayout>
    );
  }

  const handleChoose = async (index) => {
    if (isFreePlan) {
      setChosenIndex(index);
      setShowPaywall(true);
      return;
    }
    setError(null);
    setChosenIndex(index);
    setSubmitting(true);
    try {
      const { job } = await api.createJob({ ...jobPayload, selectedOutline: outlines[index] });
      navigate(`/jobs/${job.id}`);
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
    }
  };

  const handleSkip = async () => {
    if (isFreePlan) {
      setShowPaywall(true);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const { job } = await api.createJob(jobPayload);
      navigate(`/jobs/${job.id}`);
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
    }
  };

  // Dev-only: never calls api.createJob, so no real job is enqueued and the
  // worker never spends an LLM call on it — navigates straight to the mock
  // job-status screen with fake data carried via router state.
  const handleDevSkip = () => {
    navigate("/jobs/dev-mock", {
      state: { devMock: true, jobPayload, outline: outlines[chosenIndex ?? 0] },
    });
  };

  return (
    <AppLayout>
      <Seo noindex path="/generate/outline" />
      {showPaywall && (
        <FreeLimitModal
          onDismiss={() => setShowPaywall(false)}
          title="You've reached the Free plan's limit"
          body="The Free plan lets you preview outline options, but writing the full draft is a paid feature. Pick a plan whenever you're ready, your outlines and project details are saved either way."
          primaryLabel="Choose a Plan"
        />
      )}
      <div className="page">
        <div className="outline-select-header">
          <h1>Choose Your Draft Structure</h1>
          <p>
            We created three unique outline approaches based on your assignment. Select the
            structure that best matches how you want your paper to be organized before
            generating the full draft.
          </p>
          <button type="button" className="outline-compare-trigger" onClick={() => setShowCompare(true)}>
            <LayersIcon width={16} height={16} />
            Compare All Outlines
          </button>
        </div>

        {error && <div className="error-banner">{error}</div>}

        <div
          ref={gridRef}
          className="outline-card-grid"
          style={{ gridTemplateColumns: `repeat(${outlines.length}, 1fr)` }}
        >
          {outlines.map((outline, idx) => (
            <OutlineCard
              key={idx}
              outline={outline}
              index={idx}
              selected={chosenIndex === idx}
              isRecommended={recommendedIndex === idx + 1}
              recommendedReason={recommendedReason}
              submitting={submitting}
              onChoose={() => handleChoose(idx)}
            />
          ))}
        </div>

        <div className="outline-skip-wrap">
          <button type="button" className="outline-skip-link" onClick={handleSkip} disabled={submitting}>
            Skip Outline Selection
            <span>Generate a draft automatically →</span>
          </button>
        </div>

        <div className="dev-skip-bar">
          <DevSkipButton label="Dev skip to document processing" onClick={handleDevSkip} />
        </div>

        {showCompare && (
          <CompareModal outlines={outlines} recommendedIndex={recommendedIndex} onClose={() => setShowCompare(false)} />
        )}
      </div>
    </AppLayout>
  );
}
