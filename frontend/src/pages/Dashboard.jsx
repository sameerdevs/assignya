import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import AppLayout from "../components/AppLayout.jsx";
import Seo from "../components/Seo.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import UsageRing from "../components/UsageRing.jsx";
import WritingSampleModal from "../components/WritingSampleModal.jsx";
// downloadFile, not resolveFileUrl: documents are no longer served from a
// public static path, so the download has to be an authenticated fetch
// rather than a plain link. resolveFileUrl has no remaining use here.
import { api, downloadFile } from "../api/client.js";
import { useAuth } from "../context/AuthContext.jsx";
import { timeAgo, briefSnippet, taskSummary, exportFilename } from "../utils/format.js";
import { DotsIcon, GraduationCapFilledIcon } from "../components/icons.jsx";

const POLL_INTERVAL_MS = 5000;
const ACTIVE_STATUSES = new Set(["queued", "running", "humanizing"]);

const FILTERS = [
  { key: "all", label: "All" },
  { key: "active", label: "In Progress", statuses: ACTIVE_STATUSES },
  { key: "awaiting_review", label: "Needs Review", statuses: new Set(["awaiting_review"]) },
  { key: "done", label: "Done", statuses: new Set(["done"]) },
  { key: "failed", label: "Failed", statuses: new Set(["failed"]) },
];

// Rotates on every fresh load (sign-in, reopening the site, a new day,
// etc.) rather than being tied to time of day like the greeting label —
// picked once per mount so it doesn't shuffle mid-session on re-render.
const GREETING_SUBTEXTS = [
  "Let’s get one step closer to done.",
  "Ready when you are. Let’s make some progress.",
  "A little progress goes a long way.",
  "Let’s turn your plans into progress.",
  "Your next win starts here.",
  "Focus on what matters. We’ll handle the rest.",
  "Let’s make today count.",
  "One task at a time. You’ve got this.",
  "Time to make some progress.",
  "Let’s get things done, together.",
];

function randomGreetingSubtext() {
  return GREETING_SUBTEXTS[Math.floor(Math.random() * GREETING_SUBTEXTS.length)];
}

function getGreeting(subtext) {
  const hour = new Date().getHours();
  if (hour < 12) return { label: "Good morning", subtext };
  if (hour < 18) return { label: "Good afternoon", subtext };
  return { label: "Good evening", subtext };
}

function jobTitle(job) {
  return job.title?.trim() || job.subject?.trim() || briefSnippet(job.task_brief, 40);
}

function jobSubtitle(job) {
  // The AI-generated one-sentence summary (see generate.js's summarizeDraft)
  // is only available once a draft actually exists — queued/running/failed
  // jobs fall back to the task brief the way this always worked.
  const description = job.summary?.trim() || taskSummary(job.task_brief, 70);
  return job.subject?.trim() ? `${job.subject} · ${description}` : description;
}

export default function Dashboard() {
  const { user } = useAuth();
  const [jobs, setJobs] = useState(null);
  const [usage, setUsage] = useState(null);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState("all");
  const [openMenuId, setOpenMenuId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [busyJobId, setBusyJobId] = useState(null);
  const navigate = useNavigate();
  const location = useLocation();
  const pollRef = useRef(null);
  const menuRef = useRef(null);
  const [showWritingSamplePrompt, setShowWritingSamplePrompt] = useState(
    Boolean(location.state?.promptWritingSample)
  );

  // Clear the nav state once consumed so it doesn't re-trigger the modal on
  // a later back-navigation or refresh landing back on /dashboard.
  useEffect(() => {
    if (location.state?.promptWritingSample) {
      navigate(location.pathname, { replace: true, state: {} });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = async () => {
    try {
      const { jobs } = await api.listJobs();
      setJobs(jobs);
    } catch (err) {
      setError(err.message);
    }
    try {
      const { usage } = await api.getUsage();
      setUsage(usage);
    } catch {
      // Non-critical — the welcome strip just shows nothing if this fails.
    }
  };

  useEffect(() => {
    load();
    pollRef.current = setInterval(() => {
      // Only poll while something is actually in flight, to avoid hammering
      // the API once a user's queue has settled.
      setJobs((current) => {
        if (current && current.some((j) => ACTIVE_STATUSES.has(j.status))) {
          load();
        }
        return current;
      });
    }, POLL_INTERVAL_MS);
    return () => clearInterval(pollRef.current);
  }, []);

  useEffect(() => {
    if (!openMenuId) return;
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpenMenuId(null);
        setConfirmDeleteId(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [openMenuId]);

  const openJob = (job) => {
    if (job.status === "awaiting_review" || job.status === "done") navigate(`/review/${job.id}`);
    else if (job.status === "humanizing") navigate(`/humanize/${job.id}`);
    else navigate(`/jobs/${job.id}`);
  };

  const handleRetry = async (job) => {
    setBusyJobId(job.id);
    setError(null);
    try {
      await api.regenerateJob(job.id, {});
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyJobId(null);
    }
  };

  const handleReExport = async (job) => {
    setBusyJobId(job.id);
    setError(null);
    try {
      await api.exportJob(job.id);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyJobId(null);
      setOpenMenuId(null);
    }
  };

  const handleDelete = async (job) => {
    if (confirmDeleteId !== job.id) {
      setConfirmDeleteId(job.id);
      return;
    }
    setBusyJobId(job.id);
    setError(null);
    try {
      await api.deleteJob(job.id);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyJobId(null);
      setOpenMenuId(null);
      setConfirmDeleteId(null);
    }
  };

  const stats = useMemo(() => {
    if (!jobs) return null;
    const now = new Date();
    const isThisMonth = (job) => {
      const d = new Date(job.created_at);
      return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    };
    return {
      total: jobs.length,
      totalThisMonth: jobs.filter(isThisMonth).length,
      needsReview: jobs.filter((j) => j.status === "awaiting_review").length,
      active: jobs.filter((j) => ACTIVE_STATUSES.has(j.status)).length,
      done: jobs.filter((j) => j.status === "done").length,
    };
  }, [jobs]);

  const filteredJobs = useMemo(() => {
    if (!jobs) return [];
    const active = FILTERS.find((f) => f.key === filter);
    if (!active || active.key === "all") return jobs;
    return jobs.filter((j) => active.statuses.has(j.status));
  }, [jobs, filter]);

  const greetingSubtextRef = useRef(randomGreetingSubtext());
  const greeting = getGreeting(greetingSubtextRef.current);
  const firstName = user?.name?.split(" ")[0] || "there";

  return (
    <AppLayout>
      <Seo noindex path="/dashboard" />
      {showWritingSamplePrompt && (
        <WritingSampleModal onDone={() => setShowWritingSamplePrompt(false)} />
      )}
      <div className="page">
        <div className="dash-greeting">
          <h1>
            {greeting.label}, {firstName} 👋
          </h1>
          <p>{greeting.subtext}</p>
        </div>

        <div className="page-header dash-projects-header">
          <div>
            <h2>Your Projects</h2>
            <p>Drafts you've started, in progress, or ready to export.</p>
          </div>
          <Link to="/generate" className="btn btn-primary">
            + New Project
          </Link>
        </div>

        {error && <div className="error-banner">{error}</div>}

        {jobs === null && !error && <div className="card card-padded">Loading...</div>}

        {jobs && jobs.length === 0 && (
          <div className="empty-state">
            <div className="empty-state-icon">
              <GraduationCapFilledIcon width={24} height={24} />
            </div>
            <h3>Start Your First Draft</h3>
            <p>
              Upload an assignment brief and formatting guidelines, and we'll put together a
              first draft for you to review and edit.
            </p>
            <Link to="/generate" className="btn btn-primary">
              Create a Project
            </Link>
          </div>
        )}

        {jobs && jobs.length > 0 && (
          <>
            <div className="dash-stats-row">
              <div className="stat-row stat-row-4">
                <div className="stat-tile">
                  <div className="stat-tile-value">{stats.total}</div>
                  <div className="stat-tile-label">Total Projects</div>
                  <div className="stat-tile-context">{stats.totalThisMonth} this month</div>
                </div>
                <div className="stat-tile stat-tile-active">
                  <div className="stat-tile-value">{stats.active}</div>
                  <div className="stat-tile-label">In Progress</div>
                </div>
                <div className="stat-tile stat-tile-review">
                  <div className="stat-tile-value">{stats.needsReview}</div>
                  <div className="stat-tile-label">Ready to Export</div>
                </div>
                <div className="stat-tile stat-tile-done">
                  <div className="stat-tile-value">{stats.done}</div>
                  <div className="stat-tile-label">Completed</div>
                </div>
              </div>
              <UsageRing
                used={usage?.wordsThisMonth}
                limit={usage?.wordLimit}
                remaining={usage?.wordsRemaining}
                plan={usage?.planName}
              />
            </div>

            <div className="filter-tabs">
              {FILTERS.map((f) => {
                const count =
                  f.key === "all" ? jobs.length : jobs.filter((j) => f.statuses.has(j.status)).length;
                return (
                  <button
                    key={f.key}
                    type="button"
                    className={`filter-tab${filter === f.key ? " active" : ""}`}
                    onClick={() => setFilter(f.key)}
                  >
                    {f.label}
                    <span className="filter-tab-count">{count}</span>
                  </button>
                );
              })}
            </div>

            {filteredJobs.length === 0 ? (
              <div className="card card-padded" style={{ textAlign: "center", color: "var(--color-ink-muted)" }}>
                No projects in this view.
              </div>
            ) : (
              <div className="job-list">
                {filteredJobs.map((job) => (
                  <div
                    key={job.id}
                    className={`job-row status-${job.status}${job.status === "awaiting_review" ? " actionable" : ""}`}
                    onClick={() => openJob(job)}
                    role="button"
                    tabIndex={0}
                  >
                    <div
                      className={`job-format-icon job-format-icon-${job.output_format}`}
                    >
                      {job.output_format.toUpperCase()}
                    </div>
                    <div className="job-main">
                      <div className="job-title">{jobTitle(job)}</div>
                      <div className="job-subtitle">{jobSubtitle(job)}</div>
                      <div className="job-meta">
                        Created {new Date(job.created_at).toLocaleDateString()}
                        {job.formatting_guidelines ? ` · ${briefSnippet(job.formatting_guidelines, 40)}` : ""}
                      </div>
                    </div>
                    <div className="job-side">
                      <StatusBadge status={job.status} />
                      <div className="job-updated">{timeAgo(job.completed_at || job.created_at)}</div>

                      <div className="job-action-slot">
                        {job.status === "failed" && (
                          <button
                            className="btn btn-secondary"
                            disabled={busyJobId === job.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRetry(job);
                            }}
                          >
                            {busyJobId === job.id ? "Retrying..." : "Retry"}
                          </button>
                        )}

                        {job.status === "awaiting_review" && (
                          <button
                            className="btn btn-primary"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/review/${job.id}`);
                            }}
                          >
                            Review
                          </button>
                        )}
                        {job.status === "done" && job.output_file_url && (
                          // A plain <a href> can't carry the Authorization
                          // header, and the download route now requires it —
                          // documents are no longer served from a public
                          // static mount. downloadFile fetches the bytes with
                          // auth and saves them from a blob URL.
                          <button
                            className="btn btn-secondary"
                            onClick={(e) => {
                              e.stopPropagation();
                              downloadFile(job.id, exportFilename(job)).catch((err) =>
                                setError(err.message || "Download failed.")
                              );
                            }}
                          >
                            Download
                          </button>
                        )}
                      </div>

                      <div className="job-menu-wrap" ref={openMenuId === job.id ? menuRef : null}>
                        <button
                          className="job-menu-btn"
                          title="More actions"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteId(null);
                            setOpenMenuId(openMenuId === job.id ? null : job.id);
                          }}
                        >
                          <DotsIcon />
                        </button>
                        {openMenuId === job.id && (
                          <div className="job-menu" onClick={(e) => e.stopPropagation()}>
                            <button className="job-menu-item" onClick={() => openJob(job)}>
                              View
                            </button>
                            {job.status === "done" && (
                              <button
                                className="job-menu-item"
                                disabled={busyJobId === job.id}
                                onClick={() => handleReExport(job)}
                              >
                                {busyJobId === job.id ? "Re-exporting..." : "Re-export"}
                              </button>
                            )}
                            <button
                              className="job-menu-item danger"
                              disabled={busyJobId === job.id}
                              onClick={() => handleDelete(job)}
                            >
                              {confirmDeleteId === job.id ? "Click again to confirm" : "Delete"}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </AppLayout>
  );
}
