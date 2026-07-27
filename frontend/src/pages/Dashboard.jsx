import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AppLayout from "../components/AppLayout.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import { api, resolveFileUrl } from "../api/client.js";
import { timeAgo, briefSnippet } from "../utils/format.js";

const POLL_INTERVAL_MS = 5000;
const ACTIVE_STATUSES = new Set(["queued", "running"]);

const FILTERS = [
  { key: "all", label: "All" },
  { key: "active", label: "In progress", statuses: ACTIVE_STATUSES },
  { key: "awaiting_review", label: "Needs review", statuses: new Set(["awaiting_review"]) },
  { key: "done", label: "Done", statuses: new Set(["done"]) },
];

function jobTitle(job) {
  return job.title?.trim() || briefSnippet(job.task_brief);
}

export default function Dashboard() {
  const [jobs, setJobs] = useState(null);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState("all");
  const navigate = useNavigate();
  const pollRef = useRef(null);

  const load = async () => {
    try {
      const { jobs } = await api.listJobs();
      setJobs(jobs);
    } catch (err) {
      setError(err.message);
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

  const openJob = (job) => {
    if (job.status === "awaiting_review") navigate(`/review/${job.id}`);
    else navigate(`/jobs/${job.id}`);
  };

  const stats = useMemo(() => {
    if (!jobs) return null;
    return {
      total: jobs.length,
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

  return (
    <AppLayout>
      <div className="page">
        <div className="page-header">
          <div>
            <h1>Your projects</h1>
            <p>Drafts you've started, in progress, or ready to export.</p>
          </div>
          <Link to="/generate" className="btn btn-primary">
            + New project
          </Link>
        </div>

        {error && <div className="error-banner">{error}</div>}

        {jobs === null && !error && <div className="card card-padded">Loading...</div>}

        {jobs && jobs.length === 0 && (
          <div className="empty-state">
            <div className="empty-state-icon">✦</div>
            <h3>Start your first draft</h3>
            <p>
              Upload an assignment brief and formatting guidelines, and we'll put together a
              first draft for you to review and edit.
            </p>
            <Link to="/generate" className="btn btn-primary">
              Create a project
            </Link>
          </div>
        )}

        {jobs && jobs.length > 0 && (
          <>
            <div className="dash-hero">
              <div className="dash-hero-label">Documents completed</div>
              <div className="dash-hero-value">{stats.done}</div>
              <div className="dash-hero-breakdown">
                {stats.total} total &middot; {stats.active} in progress &middot; {stats.needsReview} needs review
              </div>
            </div>

            <div className="stat-row">
              <div className="stat-tile">
                <div className="stat-tile-value">{stats.total}</div>
                <div className="stat-tile-label">Total projects</div>
              </div>
              <div className="stat-tile stat-tile-active">
                <div className="stat-tile-value">{stats.active}</div>
                <div className="stat-tile-label">In progress</div>
              </div>
              <div className="stat-tile stat-tile-review">
                <div className="stat-tile-value">{stats.needsReview}</div>
                <div className="stat-tile-label">Needs review</div>
              </div>
              <div className="stat-tile stat-tile-done">
                <div className="stat-tile-value">{stats.done}</div>
                <div className="stat-tile-label">Done</div>
              </div>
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
                      <div className="job-meta">
                        Tone {job.tone_value}/7
                        {job.formatting_guidelines ? ` · ${briefSnippet(job.formatting_guidelines, 40)}` : ""}
                      </div>
                    </div>
                    <div className="job-side">
                      <StatusBadge status={job.status} />
                      <div className="job-updated">{timeAgo(job.completed_at || job.created_at)}</div>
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
                        <a
                          className="btn btn-secondary"
                          href={resolveFileUrl(job.output_file_url)}
                          onClick={(e) => e.stopPropagation()}
                          download
                        >
                          Download
                        </a>
                      )}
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
