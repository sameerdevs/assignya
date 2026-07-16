const LABELS = {
  queued: "Queued",
  running: "Generating",
  awaiting_review: "Needs review",
  done: "Done",
  failed: "Failed",
};

export default function StatusBadge({ status }) {
  return (
    <span className={`badge badge-${status}`}>
      <span className="badge-dot" />
      {LABELS[status] || status}
    </span>
  );
}
