import { useState } from "react";
import { useNavigate } from "react-router-dom";
import AppLayout from "../components/AppLayout.jsx";
import { api } from "../api/client.js";

const GUIDELINE_CHIPS = ["APA", "MLA", "Chicago"];
const TONE_LABELS = ["Casual", "Relaxed", "Approachable", "Standard academic", "Formal", "Highly formal", "Technical"];

export default function Generate() {
  const navigate = useNavigate();
  const [taskBrief, setTaskBrief] = useState("");
  const [briefFile, setBriefFile] = useState(null);
  const [guidelines, setGuidelines] = useState("");
  const [guidelinesFile, setGuidelinesFile] = useState(null);
  const [selectedChip, setSelectedChip] = useState(null);
  const [outputFormat, setOutputFormat] = useState("docx");
  const [toneValue, setToneValue] = useState(4);
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const toggleChip = (chip) => {
    if (selectedChip === chip) {
      setSelectedChip(null);
      setGuidelines((g) => g.replace(new RegExp(`\\b${chip}\\b\\.?\\s*`, "i"), "").trim());
    } else {
      setSelectedChip(chip);
      setGuidelines((g) => (g.trim() ? `${chip} style. ${g}` : `${chip} style.`));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (!taskBrief.trim() && !briefFile) {
      setError("Provide a task brief as text, an uploaded file, or both.");
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("taskBrief", taskBrief);
      formData.append("formattingGuidelines", guidelines);
      formData.append("outputFormat", outputFormat);
      formData.append("toneValue", String(toneValue));
      if (briefFile) formData.append("briefFile", briefFile);
      if (guidelinesFile) formData.append("guidelinesFile", guidelinesFile);

      const { job } = await api.createJob(formData);
      navigate(`/jobs/${job.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppLayout>
      <div className="page">
        <div className="page-header">
          <div>
            <h1>New project</h1>
            <p>
              We'll generate a first draft from your brief and formatting guidelines. You'll
              review and edit it before anything is exported.
            </p>
          </div>
        </div>

        {error && <div className="error-banner">{error}</div>}

        <form className="card card-padded" onSubmit={handleSubmit}>
          <div className="field">
            <label>Assignment brief</label>
            <textarea
              className="textarea"
              placeholder="Paste your assignment prompt, or describe what you need..."
              value={taskBrief}
              onChange={(e) => setTaskBrief(e.target.value)}
            />
          </div>

          <div className="field">
            <label>Or upload a brief (.docx, .pdf, .txt)</label>
            <div className="upload-dropzone">
              <input
                type="file"
                accept=".docx,.pdf,.txt"
                onChange={(e) => setBriefFile(e.target.files?.[0] || null)}
              />
              {briefFile && <div style={{ marginTop: 8 }}>Selected: {briefFile.name}</div>}
            </div>
          </div>

          <div className="field">
            <label>Formatting &amp; citation guidelines</label>
            <div className="chip-group" style={{ marginBottom: 10 }}>
              {GUIDELINE_CHIPS.map((chip) => (
                <button
                  type="button"
                  key={chip}
                  className={`chip${selectedChip === chip ? " selected" : ""}`}
                  onClick={() => toggleChip(chip)}
                >
                  {chip}
                </button>
              ))}
            </div>
            <textarea
              className="textarea"
              style={{ minHeight: 90 }}
              placeholder="e.g. APA 7th edition, 1-inch margins, Times New Roman 12pt, double spaced..."
              value={guidelines}
              onChange={(e) => setGuidelines(e.target.value)}
            />
            <div className="upload-dropzone" style={{ marginTop: 10 }}>
              <label style={{ display: "block", marginBottom: 6, fontWeight: 600, fontSize: "0.85rem" }}>
                Or upload a guidelines document (.docx, .pdf, .txt)
              </label>
              <input
                type="file"
                accept=".docx,.pdf,.txt"
                onChange={(e) => setGuidelinesFile(e.target.files?.[0] || null)}
              />
              {guidelinesFile && <div style={{ marginTop: 8 }}>Selected: {guidelinesFile.name}</div>}
            </div>
          </div>

          <div className="two-col">
            <div className="field">
              <label>Output format</label>
              <select
                className="select"
                value={outputFormat}
                onChange={(e) => setOutputFormat(e.target.value)}
              >
                <option value="docx">Word (.docx)</option>
                <option value="pdf">PDF</option>
              </select>
            </div>

            <div className="field">
              <label>Tone</label>
              <div className="tone-slider-wrap">
                <input
                  type="range"
                  min={1}
                  max={7}
                  value={toneValue}
                  onChange={(e) => setToneValue(Number(e.target.value))}
                />
                <div className="tone-slider-labels">
                  <span>Casual</span>
                  <span style={{ fontWeight: 600, color: "var(--color-primary)" }}>
                    {TONE_LABELS[toneValue - 1]}
                  </span>
                  <span>Technical</span>
                </div>
              </div>
            </div>
          </div>

          <button className="btn btn-primary btn-block" disabled={submitting} type="submit">
            {submitting ? "Starting generation..." : "Generate draft"}
          </button>
        </form>
      </div>
    </AppLayout>
  );
}
