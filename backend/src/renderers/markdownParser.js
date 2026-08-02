/**
 * Minimal Markdown -> block AST parser covering the subset the draft
 * generator actually produces: headings (#-###), paragraphs, bullet/numbered
 * lists, and inline bold/italic emphasis. This is intentionally not a full
 * CommonMark implementation — it's the shared intermediate representation
 * consumed by both the docx and PDF renderers so formatting stays consistent
 * across export formats.
 */
// A GFM-style pipe table row: | cell | cell |. The separator row
// (|---|:--:|) is detected by every cell being made up of only dashes,
// colons, and spaces, and is consumed without becoming its own row.
function isPipeRow(line) {
  return /^\|?.+\|.*\|?$/.test(line.trim()) && line.includes("|");
}

function isSeparatorRow(cells) {
  return cells.length > 0 && cells.every((c) => /^:?-+:?$/.test(c.trim()));
}

function splitPipeRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);
  return trimmed.split("|").map((c) => c.trim());
}

// A fenced ```chart block whose body is a JSON spec:
// { "chartType": "bar" | "line" | "pie", "title": "...", "labels": [...],
//   "series": [{ "name": "...", "data": [...] }] }
// Malformed JSON is dropped silently (falls out of the document) rather than
// surfacing raw JSON text to the reader — a chart the model got wrong is
// better omitted than shown broken.
function parseChartFence(bodyLines) {
  try {
    const spec = JSON.parse(bodyLines.join("\n"));
    if (!spec || !Array.isArray(spec.labels) || !Array.isArray(spec.series)) return null;
    return {
      type: "chart",
      chartType: ["bar", "line", "pie"].includes(spec.chartType) ? spec.chartType : "bar",
      title: String(spec.title || "").trim(),
      labels: spec.labels.map((l) => String(l)),
      series: spec.series
        .filter((s) => s && Array.isArray(s.data))
        .map((s) => ({ name: String(s.name || ""), data: s.data.map((n) => Number(n) || 0) })),
    };
  } catch {
    return null;
  }
}

export function parseMarkdownBlocks(markdown) {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks = [];
  let listBuffer = null;

  const flushList = () => {
    if (listBuffer) {
      blocks.push(listBuffer);
      listBuffer = null;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd();

    if (!line.trim()) {
      flushList();
      continue;
    }

    const fenceMatch = line.match(/^```(\w*)\s*$/);
    if (fenceMatch) {
      flushList();
      const lang = fenceMatch[1].toLowerCase();
      const bodyLines = [];
      let j = i + 1;
      while (j < lines.length && !/^```\s*$/.test(lines[j].trim())) {
        bodyLines.push(lines[j]);
        j += 1;
      }
      if (lang === "chart") {
        const chart = parseChartFence(bodyLines);
        if (chart) blocks.push(chart);
      }
      i = j; // skip past the closing fence
      continue;
    }

    const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      flushList();
      blocks.push({ type: "heading", level: headingMatch[1].length, text: headingMatch[2] });
      continue;
    }

    if (isPipeRow(line)) {
      const nextLine = lines[i + 1]?.trim();
      const nextCells = nextLine && isPipeRow(nextLine) ? splitPipeRow(nextLine) : [];
      if (isSeparatorRow(nextCells)) {
        flushList();
        const header = splitPipeRow(line);
        const rows = [];
        let j = i + 2;
        while (j < lines.length && isPipeRow(lines[j].trim())) {
          rows.push(splitPipeRow(lines[j].trim()));
          j += 1;
        }
        blocks.push({ type: "table", header, rows });
        i = j - 1;
        continue;
      }
    }

    const bulletMatch = line.match(/^[-*]\s+(.*)$/);
    const numberedMatch = line.match(/^\d+\.\s+(.*)$/);
    if (bulletMatch || numberedMatch) {
      const ordered = Boolean(numberedMatch);
      const text = (bulletMatch || numberedMatch)[1];
      if (!listBuffer || listBuffer.ordered !== ordered) {
        flushList();
        listBuffer = { type: "list", ordered, items: [] };
      }
      listBuffer.items.push(text);
      continue;
    }

    flushList();
    blocks.push({ type: "paragraph", text: line.trim() });
  }
  flushList();
  return blocks;
}

/** Splits inline text into runs of {text, bold, italic} based on emphasis markers. */
export function parseInlineRuns(text) {
  const runs = [];
  const pattern = /(\*\*\*(.+?)\*\*\*|\*\*(.+?)\*\*|\*(.+?)\*)/g;
  let lastIndex = 0;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      runs.push({ text: text.slice(lastIndex, match.index) });
    }
    if (match[2] !== undefined) {
      runs.push({ text: match[2], bold: true, italic: true });
    } else if (match[3] !== undefined) {
      runs.push({ text: match[3], bold: true });
    } else if (match[4] !== undefined) {
      runs.push({ text: match[4], italic: true });
    }
    lastIndex = pattern.lastIndex;
  }
  if (lastIndex < text.length) {
    runs.push({ text: text.slice(lastIndex) });
  }
  return runs.length ? runs : [{ text }];
}

const TOC_HEADING_PATTERN = /^table of contents$/i;

/**
 * Guaranteed, code-level enforcement of visual-element limits — the prompt
 * in generate.js asks the model to stay within these bounds, but a prompt
 * is a request, not a constraint, and it has been observed ignoring it (a
 * document with a body "Table of Contents" table plus 6 more data tables,
 * despite the system prompt already saying not to write its own TOC section
 * at all). This runs at export time as a hard backstop so no export can
 * ever exceed the limit or contain a duplicate hand-written TOC,
 * regardless of what the model produced:
 *  1. Drops any heading literally titled "Table of Contents" and the table
 *     immediately following it (the export system always builds the real
 *     one separately — see docxRenderer.js's buildTableOfContents).
 *  2. Caps tables to `maxTables` and charts to `maxCharts` independently
 *     (dropping the excess of each, keeping the earliest ones — more likely
 *     to be near their relevant content than late ones bolted on) — separate
 *     limits since the student picks each count independently on the
 *     Generate form; a shared combined cap would let one type crowd out
 *     the other's explicitly requested budget.
 */
export function sanitizeVisualBlocks(blocks, maxTables, maxCharts) {
  const withoutFakeToc = [];
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    if (block.type === "heading" && TOC_HEADING_PATTERN.test(block.text.trim())) {
      const next = blocks[i + 1];
      if (next && (next.type === "table" || next.type === "chart")) {
        i += 1; // also skip the table/chart right after the fake TOC heading
      }
      continue; // drop the fake TOC heading itself either way
    }
    withoutFakeToc.push(block);
  }

  const tablesBounded = Number.isFinite(maxTables) && maxTables >= 0;
  const chartsBounded = Number.isFinite(maxCharts) && maxCharts >= 0;
  if (!tablesBounded && !chartsBounded) return withoutFakeToc;

  let tableCount = 0;
  let chartCount = 0;
  return withoutFakeToc.filter((block) => {
    if (block.type === "table") {
      tableCount += 1;
      return !tablesBounded || tableCount <= maxTables;
    }
    if (block.type === "chart") {
      chartCount += 1;
      return !chartsBounded || chartCount <= maxCharts;
    }
    return true;
  });
}
