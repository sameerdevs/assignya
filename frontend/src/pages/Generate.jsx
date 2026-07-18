import { useState } from "react";
import { useNavigate } from "react-router-dom";
import AppLayout from "../components/AppLayout.jsx";
import { api } from "../api/client.js";

const GUIDELINE_CHIPS = ["APA", "MLA", "Chicago"];
const TONE_LABELS = ["Casual", "Relaxed", "Approachable", "Standard academic", "Formal", "Highly formal", "Technical"];

// ~400 words/page is the standard estimate for double-spaced 12pt academic
// text — the same conversion the backend's formatting-spec extraction uses.
const WORDS_PER_PAGE = 400;
const PAGE_LENGTH_OPTIONS = [
  { key: "", label: "Let AI determine from guidelines", words: null },
  { key: "1-2", label: "1-2 pages", words: 1.5 * WORDS_PER_PAGE },
  { key: "3-5", label: "3-5 pages", words: 4 * WORDS_PER_PAGE },
  { key: "5-7", label: "5-7 pages", words: 6 * WORDS_PER_PAGE },
  { key: "7-10", label: "7-10 pages", words: 8.5 * WORDS_PER_PAGE },
  { key: "10-12", label: "10-12 pages", words: 11 * WORDS_PER_PAGE },
  { key: "12-15", label: "12-15 pages", words: 13.5 * WORDS_PER_PAGE },
  { key: "15-20", label: "15-20 pages", words: 17.5 * WORDS_PER_PAGE },
  { key: "20-25", label: "20-25 pages", words: 22.5 * WORDS_PER_PAGE },
  { key: "custom", label: "Custom page count...", words: null },
];
const CITATION_STYLE_OPTIONS = ["", "APA", "MLA", "Chicago", "Harvard", "IEEE"];
const ACADEMIC_LEVEL_OPTIONS = ["", "High school", "Undergraduate", "Graduate", "Doctoral", "Other"];
const FONT_FAMILY_OPTIONS = ["", "Times New Roman", "Arial", "Calibri", "Georgia", "Cambria"];
const FONT_SIZE_OPTIONS = ["", "10", "11", "12", "13", "14"];
const LINE_SPACING_OPTIONS = [
  { value: "", label: "Let AI determine" },
  { value: "single", label: "Single" },
  { value: "1.5", label: "1.5 lines" },
  { value: "double", label: "Double" },
];
const MARGIN_OPTIONS = ["", "0.5", "0.75", "1", "1.5"];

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

  // Structured overrides: explicit, authoritative values that bypass the
  // AI having to infer them from prose guidelines — a dropdown selection
  // can't be misread the way a PDF can.
  const [pageLength, setPageLength] = useState("");
  const [customPageCount, setCustomPageCount] = useState("");
  const [citationStyle, setCitationStyle] = useState("");
  const [academicLevel, setAcademicLevel] = useState("");
  const [fontFamily, setFontFamily] = useState("");
  const [fontSizePt, setFontSizePt] = useState("");
  const [lineSpacing, setLineSpacing] = useState("");
  const [marginInches, setMarginInches] = useState("");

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

      // Structured overrides — only sent when the student actually picked
      // something, so leaving everything on "Let AI determine" behaves
      // exactly like before.
      let targetWordCount = null;
      if (pageLength === "custom" && Number(customPageCount) > 0) {
        targetWordCount = Math.round(Number(customPageCount) * WORDS_PER_PAGE);
      } else {
        const preset = PAGE_LENGTH_OPTIONS.find((o) => o.key === pageLength);
        if (preset?.words) targetWordCount = Math.round(preset.words);
      }
      if (targetWordCount) formData.append("targetWordCount", String(targetWordCount));
      if (citationStyle) formData.append("citationStyle", citationStyle);
      if (academicLevel) formData.append("academicLevel", academicLevel);
      if (fontFamily) formData.append("fontFamily", fontFamily);
      if (fontSizePt) formData.append("fontSizePt", fontSizePt);
      if (lineSpacing) formData.append("lineSpacing", lineSpacing);
      if (marginInches) formData.append("marginInches", marginInches);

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

          <div className="card-padded" style={{ background: "var(--color-surface-secondary)", borderRadius: "var(--radius-md)", marginBottom: 18 }}>
            <h4 style={{ marginBottom: 4 }}>Precise formatting (recommended)</h4>
            <p style={{ fontSize: "0.85rem", marginBottom: 16 }}>
              These override anything the AI would otherwise have to guess from your guidelines
              text — set what you know, leave the rest on "Let AI determine."
            </p>

            <div className="field">
              <label>Target length</label>
              <select className="select" value={pageLength} onChange={(e) => setPageLength(e.target.value)}>
                {PAGE_LENGTH_OPTIONS.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </select>
              {pageLength === "custom" && (
                <input
                  className="input"
                  style={{ marginTop: 8 }}
                  type="number"
                  min="1"
                  placeholder="Exact page count, e.g. 9"
                  value={customPageCount}
                  onChange={(e) => setCustomPageCount(e.target.value)}
                />
              )}
              <span className="hint">Estimated at ~400 words/page.</span>
            </div>

            <div className="two-col">
              <div className="field">
                <label>Citation style</label>
                <select className="select" value={citationStyle} onChange={(e) => setCitationStyle(e.target.value)}>
                  {CITATION_STYLE_OPTIONS.map((v) => (
                    <option key={v} value={v}>
                      {v || "Let AI determine"}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Academic level</label>
                <select className="select" value={academicLevel} onChange={(e) => setAcademicLevel(e.target.value)}>
                  {ACADEMIC_LEVEL_OPTIONS.map((v) => (
                    <option key={v} value={v}>
                      {v || "Use account default"}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="two-col">
              <div className="field">
                <label>Font family</label>
                <select className="select" value={fontFamily} onChange={(e) => setFontFamily(e.target.value)}>
                  {FONT_FAMILY_OPTIONS.map((v) => (
                    <option key={v} value={v}>
                      {v || "Let AI determine"}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Font size</label>
                <select className="select" value={fontSizePt} onChange={(e) => setFontSizePt(e.target.value)}>
                  {FONT_SIZE_OPTIONS.map((v) => (
                    <option key={v} value={v}>
                      {v ? `${v}pt` : "Let AI determine"}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="two-col">
              <div className="field">
                <label>Line spacing</label>
                <select className="select" value={lineSpacing} onChange={(e) => setLineSpacing(e.target.value)}>
                  {LINE_SPACING_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Margins</label>
                <select className="select" value={marginInches} onChange={(e) => setMarginInches(e.target.value)}>
                  {MARGIN_OPTIONS.map((v) => (
                    <option key={v} value={v}>
                      {v ? `${v}"` : "Let AI determine"}
                    </option>
                  ))}
                </select>
              </div>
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
