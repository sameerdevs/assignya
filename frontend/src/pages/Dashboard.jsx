import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AppLayout from "../components/AppLayout.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import { api, resolveFileUrl } from "../api/client.js";
import { timeAgo, briefSnippet } from "../utils/format.js";

const POLL_INTERVAL_MS = 5000;
const ACTIVE_STATUSES = new Set(["queued", "running"]);

export default function Dashboard() {
  const [jobs, setJobs] = useState(null);
  const [error, setError] = useState(null);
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
          <div className="job-list">
            {jobs.map((job) => (
              <div
                key={job.id}
                className={`job-row${job.status === "awaiting_review" ? " actionable" : ""}`}
                onClick={() => openJob(job)}
                role="button"
                tabIndex={0}
              >
                <div className="job-format-icon">{job.output_format.toUpperCase()}</div>
                <div className="job-main">
                  <div className="job-title">{briefSnippet(job.task_brief)}</div>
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
      </div>
    </AppLayout>
  );
}
