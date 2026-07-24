import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import AppLayout from "../components/AppLayout.jsx";
import { api } from "../api/client.js";

function OutlineColumn({ outline, index, selected, onChoose, submitting }) {
  return (
    <div
      className="card card-padded"
      style={{
        display: "flex",
        flexDirection: "column",
        border: selected ? "2px solid var(--color-primary)" : undefined,
      }}
    >
      <h3 style={{ textAlign: "center", marginBottom: 12 }}>Outline {index + 1}</h3>
      <p style={{ fontSize: "0.85rem", marginBottom: 10 }}>{outline.summary}</p>
      <div
        style={{
          flex: 1,
          overflowY: "auto",
          maxHeight: 360,
          border: "1px solid var(--color-border)",
          borderRadius: "var(--radius-md)",
          padding: 12,
          marginBottom: 14,
        }}
      >
        <ol style={{ paddingLeft: 20, fontSize: "0.9rem", margin: 0 }}>
          {outline.sections.map((section) => (
            <li key={section.number} style={{ marginBottom: 8 }}>
              <strong>{section.heading}</strong>
              {section.description ? ` — ${section.description}` : ""}
              {section.subsections?.length > 0 && (
                <ul style={{ paddingLeft: 18, marginTop: 4, listStyle: "none" }}>
                  {section.subsections.map((sub) => (
                    <li key={sub.number} style={{ fontSize: "0.85rem", color: "var(--color-ink-muted)" }}>
                      {sub.number} {sub.heading}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      </div>
      <button
        className="btn btn-primary btn-block"
        style={{ marginTop: "auto" }}
        onClick={onChoose}
        disabled={submitting}
      >
        {submitting && selected ? "Starting generation..." : `Choose Outline ${index + 1}`}
      </button>
    </div>
  );
}

export default function OutlineSelect() {
  const navigate = useNavigate();
  const location = useLocation();
  const { outlines, jobPayload } = location.state || {};

  const [submitting, setSubmitting] = useState(false);
  const [chosenIndex, setChosenIndex] = useState(null);
  const [error, setError] = useState(null);

  if (!outlines || !jobPayload) {
    return (
      <AppLayout>
        <div className="page">
          <div className="card card-padded">
            <p>No outline options to show — start a new project first.</p>
            <button className="btn btn-primary" style={{ marginTop: 12 }} onClick={() => navigate("/generate")}>
              Back to New project
            </button>
          </div>
        </div>
      </AppLayout>
    );
  }

  const handleChoose = async (index) => {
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

  return (
    <AppLayout>
      <div className="page">
        <div className="page-header">
          <div>
            <h1>Pick an outline</h1>
            <p>
              These are structural plans only — no prose yet. Pick the one closest to what you
              want; the full draft will follow its exact numbered sections and subsections.
            </p>
          </div>
        </div>

        {error && <div className="error-banner">{error}</div>}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${outlines.length}, 1fr)`,
            gap: 20,
          }}
        >
          {outlines.map((outline, idx) => (
            <OutlineColumn
              key={idx}
              outline={outline}
              index={idx}
              selected={chosenIndex === idx}
              submitting={submitting}
              onChoose={() => handleChoose(idx)}
            />
          ))}
        </div>

        <button
          type="button"
          className="btn-ghost"
          style={{ marginTop: 20, fontSize: "0.85rem" }}
          onClick={handleSkip}
          disabled={submitting}
        >
          None of these — skip outline, generate directly instead
        </button>
      </div>
    </AppLayout>
  );
}
