import fs from "node:fs/promises";
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  AlignmentType,
  TableOfContents,
} from "docx";
import { parseMarkdownBlocks, parseInlineRuns } from "./markdownParser.js";

const HEADING_LEVELS = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
  HeadingLevel.HEADING_6,
];

// Word's built-in Heading styles default to a colored, non-bold theme font
// that looks out of place in a plain academic paper. `docx` exposes the
// correct override point as styles.default.heading1..6 (NOT a same-ID entry
// under paragraphStyles — that creates a second, conflicting style
// definition with the same styleId instead of replacing the built-in one).
// Black, bold, same serif font as the body, descending size ladder
// (half-points: 32=16pt, 28=14pt, 26=13pt, 24=12pt).
function headingStyleOverride(size) {
  return {
    run: { font: "Times New Roman", size, bold: true, color: "000000", italics: false },
    paragraph: { spacing: { line: 480, before: 240, after: 120 } },
  };
}

const HEADING_DEFAULT_OVERRIDES = {
  heading1: headingStyleOverride(32),
  heading2: headingStyleOverride(28),
  heading3: headingStyleOverride(26),
  heading4: headingStyleOverride(24),
  heading5: headingStyleOverride(24),
  heading6: headingStyleOverride(24),
};

// Double spacing (the near-universal academic default) applies to every
// paragraph, not just body text — headings and list items included.
const DOUBLE_SPACING = { line: 480 };

function inlineRunsToTextRuns(text) {
  return parseInlineRuns(text).map(
    (run) => new TextRun({ text: run.text, bold: run.bold, italics: run.italic })
  );
}

/**
 * Pulls the first H1 out of the block list to use as the document title on
 * the cover page, so it isn't duplicated inside the body. Falls back to a
 * generic title if the draft doesn't open with an H1 (the generation prompt
 * asks the model not to write its own title page, but drafts vary).
 */
export function extractTitle(blocks) {
  const idx = blocks.findIndex((b) => b.type === "heading" && b.level === 1);
  if (idx === -1) return { title: "Academic Draft", blocks };
  const title = blocks[idx].text;
  const remaining = [...blocks.slice(0, idx), ...blocks.slice(idx + 1)];
  return { title, blocks: remaining };
}

function buildCoverPage({ title, studentName }) {
  const dateLine = new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  return [
    new Paragraph({ text: "", spacing: { before: 2400 } }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: title, bold: true, size: 40 })],
      spacing: { after: 480 },
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: studentName || "Student", size: 28 })],
      spacing: { after: 240 },
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: dateLine, size: 24 })],
    }),
  ];
}

function buildTableOfContents() {
  return [
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      pageBreakBefore: true,
      children: [new TextRun({ text: "Table of Contents" })],
      spacing: DOUBLE_SPACING,
    }),
    // Native Word TOC field. It shows placeholder text until the reader
    // right-clicks it and chooses "Update Field" (or presses F9) — that's
    // standard Word behavior for any generated TOC field, not a bug here;
    // Word computes real page numbers only when it renders the document.
    new TableOfContents("Table of Contents", {
      hyperlink: true,
      headingStyleRange: "1-3",
    }),
  ];
}

/**
 * Renders the Markdown intermediate representation to a .docx buffer with
 * standard academic formatting (Times New Roman 12pt, double-spaced, 1"
 * margins), a real cover page, a native Word table-of-contents field, and
 * the AI-generation disclosure attached as a custom document property.
 */
export async function renderDocx({ markdown, disclosureMetadata, studentName, documentTitle }) {
  const allBlocks = parseMarkdownBlocks(markdown);
  const { title: extractedTitle, blocks } = extractTitle(allBlocks);
  const title = documentTitle?.trim() || extractedTitle;

  const bodyChildren = blocks
    .map((block, idx) => {
      if (block.type === "heading") {
        return new Paragraph({
          heading: HEADING_LEVELS[Math.min(block.level - 1, HEADING_LEVELS.length - 1)],
          children: inlineRunsToTextRuns(block.text),
          spacing: DOUBLE_SPACING,
          pageBreakBefore: idx === 0,
        });
      }
      if (block.type === "list") {
        return block.items.map(
          (item, itemIdx) =>
            new Paragraph({
              children: inlineRunsToTextRuns(item),
              bullet: block.ordered ? undefined : { level: 0 },
              numbering: block.ordered ? { reference: "default-numbering", level: 0 } : undefined,
              spacing: DOUBLE_SPACING,
              pageBreakBefore: idx === 0 && itemIdx === 0,
            })
        );
      }
      return new Paragraph({
        children: inlineRunsToTextRuns(block.text),
        spacing: DOUBLE_SPACING,
        pageBreakBefore: idx === 0,
      });
    })
    .flat();

  const children = [
    ...buildCoverPage({ title, studentName }),
    ...buildTableOfContents(),
    ...bodyChildren,
  ];

  const doc = new Document({
    numbering: {
      config: [
        {
          reference: "default-numbering",
          levels: [{ level: 0, format: "decimal", text: "%1.", alignment: "start" }],
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 }, // 1" margins
          },
        },
        children,
      },
    ],
    styles: {
      default: {
        document: {
          run: { font: "Times New Roman", size: 24 }, // 12pt
        },
        ...HEADING_DEFAULT_OVERRIDES,
      },
    },
    // Custom XML property carrying the AI-generation disclosure metadata.
    // Word exposes custom properties under File > Info > Properties, and
    // they're readable programmatically from the docx's core.xml / custom
    // properties part.
    customProperties: [
      { name: "AIGenerated", value: "true" },
      { name: "AIDisclosureMetadata", value: JSON.stringify(disclosureMetadata) },
    ],
  });

  return Packer.toBuffer(doc);
}

export async function renderDocxToFile({
  markdown,
  disclosureMetadata,
  studentName,
  documentTitle,
  outputPath,
}) {
  const buffer = await renderDocx({ markdown, disclosureMetadata, studentName, documentTitle });
  await fs.writeFile(outputPath, buffer);
  return outputPath;
}
