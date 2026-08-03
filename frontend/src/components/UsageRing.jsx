const RADIUS = 52;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function formatCompact(n) {
  if (n >= 1000) return `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}K`;
  return `${n}`;
}

// Word-usage-against-package ring for the dashboard header. Tone (ok/warn/
// danger) reuses the same status colors as the rest of the app so it stays
// correct in both themes without any ring-specific palette to maintain.
// `limit` is `undefined` while still loading and `null` once loaded with no
// plan assigned — those need distinct messaging, not the same blank state.
export default function UsageRing({ used, limit, plan }) {
  const loading = used === undefined || limit === undefined;
  const noPlan = !loading && limit == null;
  const pct = loading || noPlan ? 0 : Math.min(100, Math.round((used / limit) * 100));
  const tone = pct >= 100 ? "danger" : pct >= 80 ? "warn" : "ok";
  const offset = CIRCUMFERENCE * (1 - pct / 100);

  return (
    <div className={`usage-ring-card usage-ring-${noPlan ? "noplan" : tone}`}>
      <div className="usage-ring">
        <svg viewBox="0 0 120 120" width="132" height="132">
          <circle className="usage-ring-track" cx="60" cy="60" r={RADIUS} />
          {!loading && !noPlan && (
            <circle
              className="usage-ring-fill"
              cx="60"
              cy="60"
              r={RADIUS}
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={offset}
              transform="rotate(-90 60 60)"
            />
          )}
        </svg>
        <div className="usage-ring-center">
          <div className="usage-ring-pct">{loading ? "..." : noPlan ? "—" : `${pct}%`}</div>
          <div className="usage-ring-sub">{noPlan ? "no plan" : "words used"}</div>
        </div>
      </div>
      <div className="usage-ring-footer">
        {loading ? (
          "Loading usage..."
        ) : noPlan ? (
          "No word plan assigned yet"
        ) : (
          <>
            <strong>{used.toLocaleString()}</strong> / {formatCompact(limit)}
            {plan && <span className="usage-ring-plan"> · {plan}</span>}
          </>
        )}
      </div>
    </div>
  );
}
