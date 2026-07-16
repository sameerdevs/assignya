/**
 * Minimal Markdown -> block AST parser covering the subset the draft
 * generator actually produces: headings (#-###), paragraphs, bullet/numbered
 * lists, and inline bold/italic emphasis. This is intentionally not a full
 * CommonMark implementation — it's the shared intermediate representation
 * consumed by both the docx and PDF renderers so formatting stays consistent
 * across export formats.
 */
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

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();

    if (!line.trim()) {
      flushList();
      continue;
    }

    const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      flushList();
      blocks.push({ type: "heading", level: headingMatch[1].length, text: headingMatch[2] });
      continue;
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
