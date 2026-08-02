import { useEffect, useMemo, useState } from "react";
import AppLayout from "../components/AppLayout.jsx";
import Seo from "../components/Seo.jsx";
import { api } from "../api/client.js";

// Per-model $/1M-token rates, not one blanket rate — usage now spans
// multiple models (Pro vs Flash vs planning-tier Flash) with genuinely
// different real pricing, so a single input/output pair silently
// mispriced whichever rows weren't on that exact model. Seeded with
// verified July 2026 rates as a starting point; still fully editable
// since pricing changes and this app can't fetch it live.
const RATE_STORAGE_KEY = "admin_usage_rates_v2";
const KNOWN_RATES = {
  "gemini-3.1-pro-preview": { inputPer1M: 2, outputPer1M: 12 },
  "gemini-flash-latest": { inputPer1M: 1.5, outputPer1M: 7.5 },
  "gemini-3.5-flash": { inputPer1M: 1.5, outputPer1M: 9 },
  "gpt-5.5": { inputPer1M: 5, outputPer1M: 30 },
  "gpt-4o-mini": { inputPer1M: 0.15, outputPer1M: 0.6 },
  "pre-tracking estimate": { inputPer1M: 2, outputPer1M: 12 },
};
const FALLBACK_RATE = { inputPer1M: 2, outputPer1M: 12 };

// The 3 Gemini models actually wired up in production (see env.js /
// llmClient.js): geminiModel (main draft, gemini-3.1-pro-preview),
// geminiPlanningModel (outline/planning tier), and geminiFallbackModel
// (retried on a transient failure — currently the same model string as
// planning, but tracked as its own row since that's an independent env
// var and can be pointed elsewhere). Pinned here so their rates are always
// visible/editable even before any usage against them has been logged.
const PINNED_GEMINI_MODELS = [
  ["gemini-3.1-pro-preview", "gemini"],
  ["gemini-3.5-flash", "gemini"],
  ["gemini-flash-latest", "gemini"],
];

function loadRates() {
  try {
    const saved = JSON.parse(localStorage.getItem(RATE_STORAGE_KEY));
    if (saved && typeof saved === "object") return saved;
  } catch {
    // fall through to defaults
  }
  return {};
}

function estimateCost(inputTokens, outputTokens, rate) {
  return (inputTokens / 1_000_000) * rate.inputPer1M + (outputTokens / 1_000_000) * rate.outputPer1M;
}

function fmtNumber(n) {
  return Number(n || 0).toLocaleString();
}

function fmtUsd(n) {
  return `$${n.toFixed(n < 1 ? 4 : 2)}`;
}

export default function AdminUsage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [customRates, setCustomRates] = useState(loadRates);

  useEffect(() => {
    api
      .getTokenUsage()
      .then(setData)
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    localStorage.setItem(RATE_STORAGE_KEY, JSON.stringify(customRates));
  }, [customRates]);

  const getRate = (model) => customRates[model] || KNOWN_RATES[model] || FALLBACK_RATE;
  const setRate = (model, field, value) =>
    setCustomRates((r) => ({
      ...r,
      [model]: { ...getRate(model), [field]: Number(value) || 0 },
    }));

  const measuredRows = data?.byAction.filter((r) => !r.is_estimated) || [];
  const estimatedRows = data?.byAction.filter((r) => r.is_estimated) || [];

  // Distinct models to show a rate row for: the 3 pinned Gemini models
  // (always shown, even with zero usage so far) plus anything else actually
  // seen in measured usage (e.g. OpenAI models, or a Gemini model outside
  // the pinned 3 if an env var override points somewhere else).
  const modelsInUse = useMemo(() => {
    const seen = new Map(PINNED_GEMINI_MODELS);
    for (const row of measuredRows) {
      if (!seen.has(row.model)) seen.set(row.model, row.provider);
    }
    return [...seen.entries()];
  }, [measuredRows]);

  const rowCost = (row) => estimateCost(Number(row.sum_input), Number(row.sum_output), getRate(row.model));
  const measuredCost = measuredRows.reduce((sum, row) => sum + rowCost(row), 0);
  const estimatedCost = estimatedRows.reduce((sum, row) => sum + rowCost(row), 0);
  const measured = data?.measuredTotals;
  const estimated = data?.estimatedTotals;
  const avgCostPerJob =
    measured && Number(measured.distinct_jobs) > 0 ? measuredCost / Number(measured.distinct_jobs) : 0;

  return (
    <AppLayout>
      <Seo noindex path="/admin/usage" />
      <div className="page-header">
        <div>
          <h1>Token Usage &amp; Cost</h1>
          <p>
            Real token counts logged from every LLM call, so you can price packages off actual usage instead of
            estimates. Not visible to students; remove this route before launch.
          </p>
        </div>
      </div>

      {error && <div className="error-banner">{error}</div>}

      {!data && !error && <p>Loading…</p>}

      {data && (
        <>
          <div className="card card-padded" style={{ marginBottom: 24 }}>
            <p className="hint" style={{ margin: "0 0 12px" }}>
              The 3 Gemini models wired up in production (main draft, planning, and fallback) always show a rate
              row here, even before any usage is logged against them, plus anything else actually seen in measured
              usage. Set these to your actual provider pricing; cost figures below recompute live.
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {modelsInUse.map(([model, provider]) => {
                const rate = getRate(model);
                return (
                  <div key={model} style={{ display: "flex", gap: 16, alignItems: "flex-end", flexWrap: "wrap" }}>
                    <div style={{ minWidth: 200, fontWeight: 600, fontSize: "0.9rem" }}>
                      {provider} / {model}
                    </div>
                    <div className="field" style={{ marginBottom: 0 }}>
                      <label>Input $/1M</label>
                      <input
                        className="input"
                        type="number"
                        min="0"
                        step="0.01"
                        value={rate.inputPer1M}
                        onChange={(e) => setRate(model, "inputPer1M", e.target.value)}
                        style={{ maxWidth: 120 }}
                      />
                    </div>
                    <div className="field" style={{ marginBottom: 0 }}>
                      <label>Output $/1M</label>
                      <input
                        className="input"
                        type="number"
                        min="0"
                        step="0.01"
                        value={rate.outputPer1M}
                        onChange={(e) => setRate(model, "outputPer1M", e.target.value)}
                        style={{ maxWidth: 120 }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <h3 style={{ marginBottom: 12 }}>Measured (real, since token logging shipped)</h3>
          <div className="stat-row" style={{ gridTemplateColumns: "repeat(4, 1fr)" }}>
            <div className="stat-tile">
              <span className="stat-tile-value">{fmtNumber(measured.calls)}</span>
              <span className="stat-tile-label">LLM calls logged</span>
            </div>
            <div className="stat-tile">
              <span className="stat-tile-value">{fmtNumber(measured.sum_total)}</span>
              <span className="stat-tile-label">Total tokens</span>
            </div>
            <div className="stat-tile">
              <span className="stat-tile-value">{fmtUsd(measuredCost)}</span>
              <span className="stat-tile-label">Estimated cost (per-model rates)</span>
            </div>
            <div className="stat-tile">
              <span className="stat-tile-value">{fmtUsd(avgCostPerJob)}</span>
              <span className="stat-tile-label">Avg. cost per project</span>
            </div>
          </div>

          {Number(estimated?.calls) > 0 && (
            <>
              <div className="warning-banner" style={{ marginTop: 4 }}>
                {fmtNumber(estimated.distinct_jobs)} project(s) created before token logging shipped have no real
                per-call data. Those are backfilled below as rough ~4-chars-per-token estimates from the stored
                brief/draft length, not measured usage. Kept separate so they never distort the real numbers above.
              </div>
              <div className="stat-row" style={{ gridTemplateColumns: "repeat(3, 1fr)", marginBottom: 32 }}>
                <div className="stat-tile">
                  <span className="stat-tile-value">{fmtNumber(estimated.distinct_jobs)}</span>
                  <span className="stat-tile-label">Legacy projects (estimated)</span>
                </div>
                <div className="stat-tile">
                  <span className="stat-tile-value">{fmtNumber(estimated.sum_total)}</span>
                  <span className="stat-tile-label">Estimated tokens</span>
                </div>
                <div className="stat-tile">
                  <span className="stat-tile-value">{fmtUsd(estimatedCost)}</span>
                  <span className="stat-tile-label">Estimated cost (rough)</span>
                </div>
              </div>
            </>
          )}

          <div className="card card-padded" style={{ marginBottom: 24, overflowX: "auto" }}>
            <h3 style={{ marginBottom: 12 }}>By Action</h3>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "1px solid var(--color-border)" }}>
                  <th style={{ padding: "6px 8px" }}>Action</th>
                  <th style={{ padding: "6px 8px" }}>Provider / model</th>
                  <th style={{ padding: "6px 8px" }}>Calls</th>
                  <th style={{ padding: "6px 8px" }}>Avg input</th>
                  <th style={{ padding: "6px 8px" }}>Avg output</th>
                  <th style={{ padding: "6px 8px" }}>Total tokens</th>
                  <th style={{ padding: "6px 8px" }}>Est. cost</th>
                </tr>
              </thead>
              <tbody>
                {measuredRows.map((row) => (
                  <tr key={`${row.action}-${row.provider}-${row.model}`} style={{ borderBottom: "1px solid var(--color-border)" }}>
                    <td style={{ padding: "6px 8px", fontWeight: 600 }}>{row.action}</td>
                    <td style={{ padding: "6px 8px" }}>
                      {row.provider} / {row.model}
                    </td>
                    <td style={{ padding: "6px 8px" }}>{fmtNumber(row.calls)}</td>
                    <td style={{ padding: "6px 8px" }}>{fmtNumber(row.avg_input)}</td>
                    <td style={{ padding: "6px 8px" }}>{fmtNumber(row.avg_output)}</td>
                    <td style={{ padding: "6px 8px" }}>{fmtNumber(row.sum_total)}</td>
                    <td style={{ padding: "6px 8px" }}>{fmtUsd(rowCost(row))}</td>
                  </tr>
                ))}
                {measuredRows.length === 0 && (
                  <tr>
                    <td colSpan={7} style={{ padding: "12px 8px", color: "var(--color-ink-muted)" }}>
                      No real usage logged yet. Run a generation to populate this table.
                    </td>
                  </tr>
                )}
                {estimatedRows.map((row) => (
                  <tr
                    key={`est-${row.action}-${row.provider}-${row.model}`}
                    style={{ borderBottom: "1px solid var(--color-border)", opacity: 0.65 }}
                  >
                    <td style={{ padding: "6px 8px", fontWeight: 600 }}>{row.action} (estimated)</td>
                    <td style={{ padding: "6px 8px" }}>
                      {row.provider} / {row.model}
                    </td>
                    <td style={{ padding: "6px 8px" }}>{fmtNumber(row.calls)}</td>
                    <td style={{ padding: "6px 8px" }}>{fmtNumber(row.avg_input)}</td>
                    <td style={{ padding: "6px 8px" }}>{fmtNumber(row.avg_output)}</td>
                    <td style={{ padding: "6px 8px" }}>{fmtNumber(row.sum_total)}</td>
                    <td style={{ padding: "6px 8px" }}>{fmtUsd(rowCost(row))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="card card-padded" style={{ overflowX: "auto" }}>
            <h3 style={{ marginBottom: 12 }}>Most Recent Calls</h3>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "1px solid var(--color-border)" }}>
                  <th style={{ padding: "6px 8px" }}>When</th>
                  <th style={{ padding: "6px 8px" }}>Action</th>
                  <th style={{ padding: "6px 8px" }}>Model</th>
                  <th style={{ padding: "6px 8px" }}>Input</th>
                  <th style={{ padding: "6px 8px" }}>Output</th>
                  <th style={{ padding: "6px 8px" }}>Total</th>
                </tr>
              </thead>
              <tbody>
                {data.recent.map((row, i) => (
                  <tr key={i} style={{ borderBottom: "1px solid var(--color-border)", opacity: row.is_estimated ? 0.65 : 1 }}>
                    <td style={{ padding: "6px 8px" }}>{new Date(row.created_at).toLocaleString()}</td>
                    <td style={{ padding: "6px 8px" }}>
                      {row.action}
                      {row.is_estimated ? " (estimated)" : ""}
                    </td>
                    <td style={{ padding: "6px 8px" }}>{row.model}</td>
                    <td style={{ padding: "6px 8px" }}>{fmtNumber(row.input_tokens)}</td>
                    <td style={{ padding: "6px 8px" }}>{fmtNumber(row.output_tokens)}</td>
                    <td style={{ padding: "6px 8px" }}>{fmtNumber(row.total_tokens)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </AppLayout>
  );
}
