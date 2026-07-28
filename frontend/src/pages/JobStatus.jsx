import { useEffect, useState } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import AppLayout from "../components/AppLayout.jsx";
import ProgressScreen from "../components/ProgressScreen.jsx";
import { CoffeeIcon, DocumentPenIcon, EditIcon, ShieldIcon, SparkleIcon } from "../components/icons.jsx";
import { api } from "../api/client.js";
import { friendlyGenerationError } from "../utils/format.js";

const POLL_INTERVAL_MS = 3000;

// Mirrors the stages generationWorker.js/pipeline.js actually report via
// progress_stage (see onProgress calls in pipeline.js) — "revising" only
// shows as its own step when the draft actually needed a repair pass, same
// as the real pipeline (most drafts pass validation on the first attempt).
const GENERATION_STEPS = [
  { key: "starting", label: "Preparing your project" },
  { key: "gathering_sources", label: "Gathering source material" },
  { key: "writing_draft", label: "Writing the draft" },
  { key: "checking_quality", label: "Checking quality and structure" },
  { key: "revising", label: "Revising flagged sections" },
  { key: "finalizing", label: "Finalizing your document" },
];

// Purely for the wait — students are the actual audience here, and a
// silent progress bar for a minute is a worse experience than one with a
// bit of personality. Nothing here claims to be a real system status.
const WAITING_ROOM_LINES = [
  "This draft won't have a single “therefore, in conclusion, in conclusion.”",
  "We don't procrastinate. We just have unusually thorough opening paragraphs.",
  "No coffee was harmed in the making of this draft. Your deadline, less certain.",
  "Citations get checked against real sources. Revolutionary, we know.",
  "Word count climbing faster than your motivation would have at 1am.",
  "This is normally where you'd stare at a blinking cursor. You're welcome.",
  "The outline you approved is actually being followed. No scope creep here.",
  "Somewhere, a professor is about to read something that wasn't written during an ad break.",
];

function JokePanel() {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const interval = setInterval(() => {
      setIndex((i) => (i + 1) % WAITING_ROOM_LINES.length);
    }, 4500);
    return () => clearInterval(interval);
  }, []);
  return (
    <div className="side-panel">
      <h4>While you wait</h4>
      <p key={index} className="joke-panel-text joke-fade-in">
        {WAITING_ROOM_LINES[index]}
      </p>
    </div>
  );
}

const COFFEE_MESSAGES = [
  "Sip #1. The classics never fail.",
  "That's two. Pace yourself.",
  "Three in. Bold choice before an essay.",
  "Four. We're not your doctor, but still.",
  "Five. At this point it's basically a personality trait.",
  "Six?! Okay, hydrate at some point too.",
];

function CoffeeClicker() {
  const [count, setCount] = useState(0);
  const [jiggling, setJiggling] = useState(false);

  const handleClick = () => {
    setCount((c) => c + 1);
    setJiggling(true);
    setTimeout(() => setJiggling(false), 400);
  };

  const message = count === 0 ? "Click for a virtual coffee." : COFFEE_MESSAGES[Math.min(count - 1, COFFEE_MESSAGES.length - 1)];

  return (
    <div className="side-panel">
      <h4>Emergency coffee</h4>
      <div className="coffee-clicker">
        <button
          type="button"
          className={`coffee-clicker-btn ${jiggling ? "jiggle" : ""}`}
          onClick={handleClick}
          aria-label="Click for a virtual coffee"
        >
          <CoffeeIcon />
        </button>
        <span className="coffee-count">{count > 0 ? `${count} sipped` : "0 sipped"}</span>
        <span className="coffee-message">{message}</span>
      </div>
    </div>
  );
}

export default function JobStatus() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [job, setJob] = useState(null);
  const [error, setError] = useState(null);
  const [retrying, setRetrying] = useState(false);
  // Timestamp for when this screen started watching the job — used for the
  // elapsed-time/ETA display in ProgressScreen. Set once on mount rather
  // than from job.created_at so it reflects real wall-clock time actually
  // spent watching this screen, not including any earlier queueing delay.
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
  const activeStep = GENERATION_STEPS.find((s) => s.key === stageKey);
  // "revising" is skipped from the checklist entirely unless the draft
  // actually needed it, so a clean first-pass draft doesn't show a
  // never-reached step sitting there.
  const steps =
    stageKey === "revising"
      ? GENERATION_STEPS
      : GENERATION_STEPS.filter((s) => s.key !== "revising");

  return (
    <AppLayout>
      <div className="page" style={{ maxWidth: 1100 }}>
        {error && <div className="error-banner">{error}</div>}
        <ProgressScreen
          icon={<DocumentPenIcon />}
          title="Generating your draft"
          message={activeStep ? `${activeStep.label}...` : "This usually takes under a minute..."}
          percent={percent}
          steps={steps}
          activeKey={stageKey}
          startedAt={startedAt}
          sideLeft={<JokePanel />}
          sideRight={<CoffeeClicker />}
          bottomContent={
            <div className="progress-bottom-tips">
              <span className="progress-bottom-tip">
                <EditIcon />
                You can rewrite any single section after review, not just regenerate everything.
              </span>
              <span className="progress-bottom-tip">
                <ShieldIcon />
                Every export carries a built-in AI-disclosure marker.
              </span>
              <span className="progress-bottom-tip">
                <SparkleIcon />
                Nothing is exported until you explicitly approve it on the review screen.
              </span>
            </div>
          }
        />
      </div>
    </AppLayout>
  );
}
