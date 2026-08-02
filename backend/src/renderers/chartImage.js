// Renders a chart block (see markdownParser.js's ```chart fence) to a PNG
// via QuickChart's free hosted image API (https://quickchart.io/chart) —
// POST carrying a Chart.js config in the body, returning a rendered PNG.
// This avoids pulling in a native canvas/rasterizer dependency for what is,
// at most, a handful of charts per document. If the request fails (offline
// dev environment, QuickChart down, network blocked), callers fall back to
// rendering the chart's data as a plain table instead of failing the export.
//
// POST, not GET: a GET request has to URL-encode the entire Chart.js config
// (including every data point and label) into the query string, and any
// chart with more than a handful of points routinely blew past the
// ~2000-8000 char URL length most servers/proxies accept — the request
// would come back non-OK and every chart silently fell back to a table.
// POSTing the config as a JSON body has no such length constraint.
const QUICKCHART_BASE = "https://quickchart.io/chart";
const PALETTE = ["#2454ff", "#187a4c", "#a35c00", "#c53030", "#5b7dff", "#0f9b8e"];

function toChartJsConfig(chart) {
  const isPie = chart.chartType === "pie";
  const datasets = isPie
    ? [
        {
          data: chart.series[0]?.data || [],
          backgroundColor: chart.labels.map((_, i) => PALETTE[i % PALETTE.length]),
        },
      ]
    : chart.series.map((s, i) => ({
        label: s.name || `Series ${i + 1}`,
        data: s.data,
        backgroundColor: PALETTE[i % PALETTE.length],
        borderColor: PALETTE[i % PALETTE.length],
        fill: false,
      }));

  return {
    type: chart.chartType,
    data: { labels: chart.labels, datasets },
    options: {
      title: chart.title ? { display: true, text: chart.title, font: { size: 16 } } : undefined,
      legend: { display: chart.series.length > 1 || isPie },
    },
  };
}

/**
 * Fetches a rendered chart PNG. Returns a Buffer on success, or null if the
 * request failed for any reason — never throws, so a flaky network never
 * fails the whole document export over one chart.
 */
export async function renderChartPng(chart, { width = 640, height = 400 } = {}) {
  try {
    const config = toChartJsConfig(chart);
    const res = await fetch(QUICKCHART_BASE, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ width, height, backgroundColor: "white", format: "png", chart: config }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const arrayBuffer = await res.arrayBuffer();
    return Buffer.from(arrayBuffer);
  } catch {
    return null;
  }
}

// Table fallback for when the PNG couldn't be fetched: one column per
// series plus a label column, so the underlying data is never silently
// dropped even if the visual rendering is unavailable.
export function chartToTableBlock(chart) {
  const header = ["", ...chart.series.map((s, i) => s.name || `Series ${i + 1}`)];
  const rows = chart.labels.map((label, i) => [label, ...chart.series.map((s) => String(s.data[i] ?? ""))]);
  return { type: "table", header, rows, caption: chart.title || undefined };
}
