import { useEffect, useState } from "react";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import AppLayout from "../components/AppLayout.jsx";
import Seo from "../components/Seo.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import DevSkipButton from "../components/DevSkipButton.jsx";
import { api, resolveFileUrl } from "../api/client.js";
import { taskSummary } from "../utils/format.js";

export default function Review() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const devMock = location.state?.devMock;
  const [job, setJob] = useState(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [toneValue, setToneValue] = useState(4);
  const [sectionHeading, setSectionHeading] = useState("");
  const [sectionInstruction, setSectionInstruction] = useState("");
  const [applyingSection, setApplyingSection] = useState(false);

  const load = async () => {
    // Dev-only: the mock job was never created on the backend, so there's
    // nothing to fetch — load it straight from router state instead.
    if (devMock) {
      const mockJob = location.state.job;
      setJob(mockJob);
      setDraft(mockJob.draft_content || "");
      setToneValue(mockJob.tone_value);
      return;
    }
    try {
      const { job } = await api.getJob(id);
      setJob(job);
      setDraft(job.draft_content || "");
      setToneValue(job.tone_value);
      if (job.status !== "awaiting_review" && job.status !== "done") {
        navigate(`/jobs/${id}`, { replace: true });
      }
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const saveDraft = async () => {
    if (devMock) return;
    setSaving(true);
    setError(null);
    try {
      const { job } = await api.updateDraft(id, draft);
      setJob(job);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateWhole = async () => {
    if (devMock) return;
    setRegenerating(true);
    setError(null);
    try {
      await saveDraft();
      await api.regenerateJob(id, { toneValue });
      navigate(`/jobs/${id}`);
    } catch (err) {
      setError(err.message);
      setRegenerating(false);
    }
  };

  const handleRegenerateSection = async () => {
    if (devMock || !sectionHeading.trim() || !sectionInstruction.trim()) return;
    setApplyingSection(true);
    setError(null);
    try {
      await saveDraft();
      const { job } = await api.regenerateSection(id, {
        sectionHeading,
        instruction: sectionInstruction,
      });
      setJob(job);
      setDraft(job.draft_content);
      setSectionHeading("");
      setSectionInstruction("");
    } catch (err) {
      setError(err.message);
    } finally {
      setApplyingSection(false);
    }
  };

  const handleExport = async () => {
    if (devMock) {
      // No real job to export — just mirror the real "done" transition
      // locally so the read-only/export-complete UI state is inspectable.
      setJob((j) => ({ ...j, status: "done", output_file_url: null }));
      return;
    }
    setExporting(true);
    setError(null);
    try {
      await saveDraft();
      const { job } = await api.exportJob(id);
      setJob(job);
      navigate("/dashboard");
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  if (!job) {
    return (
      <AppLayout>
        <div className="page">{error ? <div className="error-banner">{error}</div> : "Loading..."}</div>
      </AppLayout>
    );
  }

  const currentWordCount = draft.trim() ? draft.trim().split(/\s+/).filter(Boolean).length : 0;
  const spec = job.formatting_spec;
  const isDone = job.status === "done";

  return (
    <AppLayout>
      <Seo noindex path="/review" />
      <div className="page" style={{ maxWidth: 1120 }}>
        <div className="page-header">
          <div>
            <h1>{isDone ? "Your Draft" : "Review & Edit Your Draft"}</h1>
            <p>
              {isDone
                ? "This project has already been exported. The text below is read-only."
                : "Edit directly, ask for section rewrites, or adjust tone below. Nothing is exported until you choose to."}
            </p>
          </div>
          <StatusBadge status={job.status} />
        </div>

        <div className="card card-padded" style={{ marginBottom: 20 }}>
          <div style={{ fontWeight: 600 }}>
            {job.title?.trim() || job.subject?.trim() || "Untitled project"}
          </div>
          <div style={{ marginTop: 4, fontSize: "0.85rem", color: "var(--color-ink-muted)" }}>
            {job.subject?.trim()
              ? `${job.subject} · ${job.summary?.trim() || taskSummary(job.task_brief, 90)}`
              : job.summary?.trim() || taskSummary(job.task_brief, 90)}
          </div>
          <div style={{ marginTop: 6, fontSize: "0.78rem", color: "var(--color-ink-muted)" }}>
            Created {new Date(job.created_at).toLocaleDateString()}
          </div>
        </div>

        {error && <div className="error-banner">{error}</div>}

        <div className="review-layout">
          <div className="card card-padded">
            <textarea
              className="textarea review-editor"
              value={draft}
              onChange={(e) => !isDone && setDraft(e.target.value)}
              onBlur={() => !isDone && saveDraft()}
              readOnly={isDone}
            />
            {!isDone && (
              <div style={{ marginTop: 12, display: "flex", gap: 10, justifyContent: "flex-end" }}>
                <button className="btn btn-secondary" onClick={saveDraft} disabled={saving}>
                  {saving ? "Saving..." : "Save Edits"}
                </button>
              </div>
            )}
          </div>

          <div className="review-sidebar">
            {isDone ? (
              <div className="card card-padded sidebar-section sidebar-section-export">
                <h4>Export</h4>
                <p style={{ fontSize: "0.85rem", marginBottom: 14 }}>
                  Download the exported file again, or re-export if you'd like a fresh copy.
                </p>
                {job.output_file_url && (
                  <a
                    className="btn btn-primary btn-block"
                    href={resolveFileUrl(job.output_file_url)}
                    download
                  >
                    Download {job.output_format.toUpperCase()}
                  </a>
                )}
                <button
                  className="btn btn-secondary btn-block"
                  style={{ marginTop: 10 }}
                  onClick={handleExport}
                  disabled={exporting}
                >
                  {exporting ? "Re-exporting..." : "Re-Export"}
                </button>
              </div>
            ) : (
              <>
                {spec && (
                  <div className="card card-padded sidebar-section sidebar-section-info">
                    <h4>Detected Formatting</h4>
                    <p style={{ fontSize: "0.85rem", marginBottom: 10 }}>
                      Extracted from your guidelines and applied automatically on export.
                    </p>
                    <div style={{ fontSize: "0.85rem", lineHeight: 1.9 }}>
                      <div>
                        <strong>Font:</strong> {spec.font_family}, {spec.font_size_pt}pt
                      </div>
                      <div>
                        <strong>Spacing:</strong> {spec.line_spacing}
                      </div>
                      <div>
                        <strong>Margins:</strong> {spec.margin_inches}"
                      </div>
                      <div>
                        <strong>Citation style:</strong> {spec.citation_style}
                      </div>
                      <div>
                        <strong>Word count:</strong> {currentWordCount} / {spec.target_word_count} min
                        {currentWordCount < spec.target_word_count && (
                          <span style={{ color: "var(--color-status-review-text)" }}> (under target)</span>
                        )}
                      </div>
                      <div>
                        <strong>Tone polish:</strong>{" "}
                        {job.generation_meta?.humanized
                          ? `Applied${
                              job.generation_meta?.humanizedSectionCount
                                ? ` (${job.generation_meta.humanizedSectionCount.applied}/${job.generation_meta.humanizedSectionCount.total} sections)`
                                : ""
                            }`
                          : job.generation_meta?.humanizeSkippedReason
                            ? "Not applied"
                            : "N/A (older draft)"}
                      </div>
                    </div>
                    <p className="hint" style={{ marginTop: 10 }}>
                      Looks wrong? Edit the formatting guidelines on a new project, or adjust the
                      draft directly. This panel doesn't feed back into detection automatically.
                    </p>
                  </div>
                )}

                <div className="card card-padded sidebar-section sidebar-section-export">
                  <h4>Export</h4>
                  <p style={{ fontSize: "0.85rem", marginBottom: 14 }}>
                    Ready to finalize? Exporting renders the reviewed draft as your chosen file
                    format and marks this project done.
                  </p>
                  <button
                    className="btn btn-primary btn-block"
                    onClick={handleExport}
                    disabled={exporting}
                  >
                    {exporting ? "Exporting..." : `Export as ${job.output_format.toUpperCase()}`}
                  </button>
                </div>

                <div className="card card-padded sidebar-section sidebar-section-tone">
                  <h4>Adjust Tone &amp; Regenerate</h4>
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
                      <span>Technical</span>
                    </div>
                  </div>
                  <button
                    className="btn btn-secondary btn-block"
                    style={{ marginTop: 10 }}
                    onClick={handleRegenerateWhole}
                    disabled={regenerating}
                  >
                    {regenerating ? "Regenerating..." : "Regenerate Whole Draft"}
                  </button>
                </div>

                <div className="card card-padded sidebar-section sidebar-section-rewrite">
                  <h4>Rewrite a Section</h4>
                  <div className="field">
                    <label>Section Heading (exact text)</label>
                    <input
                      className="input"
                      placeholder="## Introduction"
                      value={sectionHeading}
                      onChange={(e) => setSectionHeading(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Instruction</label>
                    <textarea
                      className="textarea"
                      style={{ minHeight: 70 }}
                      placeholder="Make this more concise and cut the second example."
                      value={sectionInstruction}
                      onChange={(e) => setSectionInstruction(e.target.value)}
                    />
                  </div>
                  <button
                    className="btn btn-secondary btn-block"
                    onClick={handleRegenerateSection}
                    disabled={applyingSection}
                  >
                    {applyingSection ? "Applying..." : "Apply to Section"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {devMock && (
          <div className="dev-skip-bar">
            <DevSkipButton label="Dev: restart from task details" onClick={() => navigate("/generate")} />
          </div>
        )}
      </div>
    </AppLayout>
  );
}
