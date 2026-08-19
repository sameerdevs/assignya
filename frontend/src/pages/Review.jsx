import { useEffect, useState } from "react";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import AppLayout from "../components/AppLayout.jsx";
import Seo from "../components/Seo.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import DevSkipButton from "../components/DevSkipButton.jsx";
import { api, downloadFile } from "../api/client.js";
import { taskSummary, exportFilename } from "../utils/format.js";
import { useAuth } from "../context/AuthContext.jsx";
import FreeLimitModal from "../components/FreeLimitModal.jsx";

// The per-account exception that allows re-humanizing an already-exported
// job now comes from the server as user.allow_rehumanize_done. It used to be
// a hardcoded email address compared client-side — which put a real user's
// personal email into the public JS bundle, and gated the button on a value
// the client controls. The backend check in routes/export.js is the one
// that actually enforces it; this only decides whether to draw the button.

export default function Review() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const devMock = location.state?.devMock;
  const [job, setJob] = useState(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [startingHumanize, setStartingHumanize] = useState(false);
  const [exportFormat, setExportFormat] = useState(null);
  const [sectionHeading, setSectionHeading] = useState("");
  const [sectionInstruction, setSectionInstruction] = useState("");
  const [applyingSection, setApplyingSection] = useState(false);
  const [showLimitModal, setShowLimitModal] = useState(false);

  const load = async () => {
    // Dev-only: the mock job was never created on the backend, so there's
    // nothing to fetch — load it straight from router state instead.
    if (devMock) {
      const mockJob = location.state.job;
      setJob(mockJob);
      setDraft(mockJob.draft_content || "");
      return;
    }
    try {
      const { job } = await api.getJob(id);
      setJob(job);
      setDraft(job.draft_content || "");
      if (job.status === "humanizing") {
        navigate(`/humanize/${id}`, { replace: true });
      } else if (job.status !== "awaiting_review" && job.status !== "done") {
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

  // Soft one-time nudge, right as a student first sees their freshly
  // generated draft: if they're on Free and just used up this month's
  // 100-word allowance, let them know now rather than have them discover it
  // only when the next generation silently fails. Skipped for dev-mock jobs
  // (never real usage) and doesn't re-check on every render, just once when
  // the job first resolves into the reviewable state.
  useEffect(() => {
    if (devMock || job?.status !== "awaiting_review") return;
    let cancelled = false;
    api
      .getUsage()
      .then(({ usage }) => {
        if (!cancelled && usage?.planId === "free" && usage.wordsRemaining <= 0) {
          setShowLimitModal(true);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.status]);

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


  // "Export as is" — a single request, no humanizer involved. Saves the
  // file straight to disk via a blob download instead of a plain <a href>,
  // since the `download` attribute is ignored cross-origin (frontend and
  // backend live on different ports/domains) and would otherwise just open
  // the file inline in a new tab rather than downloading it. Deliberately
  // does NOT call setJob() with the server's response: the export does mark
  // the job "done" server-side, but reflecting that here would flip this
  // same screen over to its read-only "Your Draft" view the instant the
  // click lands — which reads as an unwanted page change. The click should
  // just save a file, nothing else visible happens.
  const handlePlainExport = async (format = null) => {
    const resolvedFormat = format || job.output_format;
    if (devMock) {
      return;
    }
    setExporting(true);
    setError(null);
    try {
      await saveDraft();
      const { job: exportedJob } = await api.exportJob(id, { humanize: false, format: resolvedFormat });
      if (exportedJob.output_file_url) {
        await downloadFile(exportedJob.id, exportFilename(exportedJob, resolvedFormat));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  // "Use Humanizer & Export" — kicks off the async humanize job and hands
  // off to the dedicated status page (mirroring the live-progress screen
  // shown during initial draft generation). That page redirects back here
  // once the humanizer finishes, at which point this same Export card (now
  // showing the humanized draft) is the "choose docx or pdf" step.
  const handleStartHumanize = async () => {
    if (devMock) {
      // No real job/API to call — but still route through the same
      // /humanize/:id status screen the real flow uses (with a fake local
      // progress animation, see HumanizeStatus.jsx) so dev-skip previews
      // the actual UX instead of instant-flipping straight to "done".
      navigate(`/humanize/${id}`, { state: { devMock: true, job } });
      return;
    }
    setStartingHumanize(true);
    setError(null);
    try {
      await saveDraft();
      await api.startHumanize(id);
      navigate(`/humanize/${id}`);
    } catch (err) {
      setError(err.message);
      setStartingHumanize(false);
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
      {showLimitModal && <FreeLimitModal onDismiss={() => setShowLimitModal(false)} />}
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

        <div className={`review-layout${isDone ? " review-layout-solo" : ""}`}>
          <div className="review-main">
            <div className="card card-padded">
              <textarea
                className="textarea review-editor"
                value={draft}
                onChange={(e) => !isDone && setDraft(e.target.value)}
                onBlur={() => !isDone && saveDraft()}
                readOnly={isDone}
              />
              {!isDone && saving && <div className="hint" style={{ marginTop: 8 }}>Saving...</div>}
            </div>

            {isDone ? (
              <div className="card card-padded sidebar-section sidebar-section-export">
                <h4>Export</h4>
                <p style={{ fontSize: "0.85rem", marginBottom: 14 }}>
                  Download the exported file again, or re-export if you'd like a fresh copy.
                  {job.humanized && " This export was run through Assignya Humanizer™."}
                </p>
                {job.output_file_url && (
                  <button
                    className="btn btn-primary btn-block"
                    onClick={() => downloadFile(job.id, exportFilename(job, job.output_format))}
                  >
                    Download {job.output_format.toUpperCase()}
                  </button>
                )}
                <div className="field" style={{ marginTop: 10 }}>
                  <label>Re-export format</label>
                  <select
                    className="select"
                    value={exportFormat ?? job.output_format}
                    onChange={(e) => setExportFormat(e.target.value)}
                  >
                    <option value="docx">Word (.docx)</option>
                    <option value="pdf">PDF</option>
                  </select>
                </div>
                <button
                  className="btn btn-secondary btn-block"
                  style={{ marginTop: 10 }}
                  onClick={() => handlePlainExport(exportFormat ?? job.output_format)}
                  disabled={exporting}
                >
                  {exporting ? "Re-exporting..." : "Re-Export"}
                </button>
                {user?.allow_rehumanize_done && !job.humanized && (
                  <button
                    className="btn btn-secondary btn-block"
                    style={{ marginTop: 10 }}
                    onClick={handleStartHumanize}
                    disabled={startingHumanize}
                  >
                    {startingHumanize ? "Starting..." : "Use Humanizer"}
                  </button>
                )}
              </div>
            ) : (
              <div className="card card-padded sidebar-section sidebar-section-export">
                <h4>Export</h4>
                <p style={{ fontSize: "0.85rem", marginBottom: 14 }}>
                  Export the draft as it is, or run it through Assignya Humanizer™ first to smooth
                  flow and vocabulary before exporting.
                </p>
                <div className="field">
                  <label>Format</label>
                  <select
                    className="select"
                    value={exportFormat ?? job.output_format}
                    onChange={(e) => setExportFormat(e.target.value)}
                  >
                    <option value="docx">Word (.docx)</option>
                    <option value="pdf">PDF</option>
                  </select>
                </div>
                {job.humanized && (
                  <p style={{ fontSize: "0.8rem", color: "var(--color-status-done-text)", marginBottom: 10 }}>
                    This draft has already been run through Assignya Humanizer™.
                  </p>
                )}
                <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
                  <button
                    className="btn btn-primary btn-block"
                    onClick={() => handlePlainExport(exportFormat ?? job.output_format)}
                    disabled={exporting || startingHumanize}
                  >
                    {exporting
                      ? "Exporting..."
                      : `Export as ${(exportFormat ?? job.output_format).toUpperCase()}`}
                  </button>
                  {!job.humanized && (
                    <button
                      className="btn btn-secondary btn-block"
                      onClick={handleStartHumanize}
                      disabled={exporting || startingHumanize}
                    >
                      {startingHumanize ? "Starting..." : "Use Humanizer & Export"}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {!isDone && (
            <div className="review-sidebar">
              {spec && (
                <div className="card card-padded sidebar-section sidebar-section-info">
                  <h4>Detected Formatting</h4>
                  <div className="formatting-grid">
                    <div>
                      <strong>Font</strong>
                      <span>
                        {spec.font_family}, {spec.font_size_pt}pt
                      </span>
                    </div>
                    <div>
                      <strong>Spacing</strong>
                      <span>{spec.line_spacing}</span>
                    </div>
                    <div>
                      <strong>Margins</strong>
                      <span>{spec.margin_inches}"</span>
                    </div>
                    <div>
                      <strong>Citations</strong>
                      <span>{spec.citation_style}</span>
                    </div>
                    <div>
                      <strong>Word count</strong>
                      <span>
                        {currentWordCount} / {spec.target_word_count} min
                        {currentWordCount < spec.target_word_count && (
                          <span style={{ color: "var(--color-status-review-text)" }}> (under)</span>
                        )}
                      </span>
                    </div>
                    <div>
                      <strong>Tone polish</strong>
                      <span>{job.humanized ? "Applied" : "Not applied"}</span>
                    </div>
                  </div>
                </div>
              )}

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
            </div>
          )}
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
