import { useState } from "react";
import { useNavigate } from "react-router-dom";
import AppLayout from "../components/AppLayout.jsx";
import { api } from "../api/client.js";

const GUIDELINE_CHIPS = ["APA", "MLA", "Chicago"];
const TONE_LABELS = ["Casual", "Relaxed", "Approachable", "Standard academic", "Formal", "Highly formal", "Technical"];

function FileList({ files, onRemove }) {
  if (!files.length) return null;
  return (
    <ul style={{ marginTop: 8, paddingLeft: 18, fontSize: "0.85rem" }}>
      {files.map((file, idx) => (
        <li key={`${file.name}-${idx}`} style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {file.name}
          <button
            type="button"
            className="btn-ghost"
            style={{ padding: "0 6px", fontSize: "0.8rem" }}
            onClick={() => onRemove(idx)}
          >
            remove
          </button>
        </li>
      ))}
    </ul>
  );
}

export default function Generate() {
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [taskBrief, setTaskBrief] = useState("");
  const [briefFiles, setBriefFiles] = useState([]);
  const [additionalInstructions, setAdditionalInstructions] = useState("");
  const [guidelines, setGuidelines] = useState("");
  const [guidelinesFiles, setGuidelinesFiles] = useState([]);
  const [sampleFiles, setSampleFiles] = useState([]);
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

  const addFiles = (setter) => (e) => {
    const newFiles = Array.from(e.target.files || []);
    setter((existing) => [...existing, ...newFiles]);
    e.target.value = "";
  };

  const removeFile = (setter) => (idx) => {
    setter((existing) => existing.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (!taskBrief.trim() && briefFiles.length === 0) {
      setError("Provide a task brief as text, an uploaded file, or both.");
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      const briefWithInstructions = additionalInstructions.trim()
        ? `${taskBrief}\n\nAdditional instructions from the student: ${additionalInstructions.trim()}`
        : taskBrief;
      formData.append("title", title);
      formData.append("taskBrief", briefWithInstructions);
      formData.append("formattingGuidelines", guidelines);
      formData.append("outputFormat", outputFormat);
      formData.append("toneValue", String(toneValue));
      briefFiles.forEach((file) => formData.append("briefFile", file));
      guidelinesFiles.forEach((file) => formData.append("guidelinesFile", file));
      sampleFiles.forEach((file) => formData.append("sampleFile", file));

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
            <label>Project name (optional)</label>
            <input
              className="input"
              placeholder="e.g. ITIL Service Management Report"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <span className="hint">
              Shown on your dashboard and used as the document title on the cover page. If left
              blank, we'll use a snippet of your brief instead.
            </span>
          </div>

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
            <label>Or upload brief document(s) (.docx, .pdf, .txt)</label>
            <div className="upload-dropzone">
              <input type="file" accept=".docx,.pdf,.txt" multiple onChange={addFiles(setBriefFiles)} />
              <FileList files={briefFiles} onRemove={removeFile(setBriefFiles)} />
            </div>
          </div>

          <div className="field">
            <label>Additional instructions (optional)</label>
            <textarea
              className="textarea"
              style={{ minHeight: 70 }}
              placeholder="e.g. If the brief lists multiple task options, address Task 2 only. Focus on section 3. Assume I have no prior data collected..."
              value={additionalInstructions}
              onChange={(e) => setAdditionalInstructions(e.target.value)}
            />
            <span className="hint">
              If your brief presents a choice between multiple tasks or options, use this field to
              tell us which one to address — otherwise the draft will pick one and flag its choice
              clearly at the top for you to confirm or change during review.
            </span>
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
                Or upload guidelines document(s) (.docx, .pdf, .txt)
              </label>
              <input type="file" accept=".docx,.pdf,.txt" multiple onChange={addFiles(setGuidelinesFiles)} />
              <FileList files={guidelinesFiles} onRemove={removeFile(setGuidelinesFiles)} />
            </div>
          </div>

          <div className="field">
            <label>Reference sample (optional)</label>
            <div className="upload-dropzone">
              <input type="file" accept=".docx,.pdf,.txt" multiple onChange={addFiles(setSampleFiles)} />
              <FileList files={sampleFiles} onRemove={removeFile(setSampleFiles)} />
            </div>
            <span className="hint">
              A past report, essay, or example in the style/structure you want — the draft will
              borrow its formatting patterns (heading style, paragraph density, citation
              formatting) only. It will never copy content from it.
            </span>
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
