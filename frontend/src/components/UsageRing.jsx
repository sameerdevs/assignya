const RADIUS = 72;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

// Word-usage-against-package ring for the dashboard header. Framed around
// what's left rather than what's spent — the fill and the big number both
// track remaining balance, so a healthy plan reads as a nearly-full ring
// instead of a nearly-empty one. Tone (ok/warn/danger) still keys off how
// much of the plan is used, since that's what should actually trigger a
// warning color, independent of the "remaining" framing.
// `limit` is `undefined` while still loading and `null` once loaded with no
// plan assigned — those need distinct messaging, not the same blank state.
// `remaining` is the full remaining balance (plan quota left + purchased
// extra words), already computed server-side (see wordUsage.js).
export default function UsageRing({ used, limit, remaining, plan }) {
  const loading = used === undefined || limit === undefined;
  const noPlan = !loading && limit == null;
  const pctUsed = loading || noPlan ? 0 : Math.min(100, Math.round((used / limit) * 100));
  const pctRemaining = 100 - pctUsed;
  const tone = pctUsed >= 100 ? "danger" : pctUsed >= 80 ? "warn" : "ok";
  const offset = CIRCUMFERENCE * (1 - pctRemaining / 100);

  return (
    <div className={`usage-ring-card usage-ring-${noPlan ? "noplan" : tone}`}>
      <div className="usage-ring">
        <svg viewBox="0 0 160 160" width="188" height="188">
          <circle className="usage-ring-track" cx="80" cy="80" r={RADIUS} />
          {!loading && !noPlan && (
            <circle
              className="usage-ring-fill"
              cx="80"
              cy="80"
              r={RADIUS}
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={offset}
              transform="rotate(-90 80 80)"
            />
          )}
        </svg>
        <div className="usage-ring-center">
          <div className="usage-ring-pct">{loading ? "..." : noPlan ? "—" : remaining.toLocaleString()}</div>
          <div className="usage-ring-sub">{noPlan ? "no plan" : "Remaining"}</div>
        </div>
      </div>
      <div className="usage-ring-footer">
        {loading ? "Loading usage..." : noPlan ? "No word plan assigned yet" : plan && `${plan} Plan`}
      </div>
    </div>
  );
}
