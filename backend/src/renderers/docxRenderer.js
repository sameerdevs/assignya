import fs from "node:fs/promises";
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  AlignmentType,
  Footer,
  PageNumber,
  Bookmark,
  InternalHyperlink,
  Table,
  TableRow,
  TableCell,
  WidthType,
  ShadingType,
  ImageRun,
} from "docx";
import { parseMarkdownBlocks, parseInlineRuns, sanitizeVisualBlocks } from "./markdownParser.js";
import { renderChartPng, chartToTableBlock } from "./chartImage.js";

// Hard fallback cap used whenever a job doesn't carry an explicit
// tables_max/charts_max (older jobs, or the student left it on the
// default) — see Generate.jsx's "Max tables"/"Max charts" controls and
// sanitizeVisualBlocks() in markdownParser.js for the enforcement itself.
const DEFAULT_MAX_VISUAL_ELEMENTS = 3;

const HEADING_LEVELS = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
  HeadingLevel.HEADING_6,
];

const LINE_SPACING_VALUES = { single: 240, "1.5": 360, double: 480 };
const ALIGNMENT_VALUES = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
  justify: AlignmentType.JUSTIFIED,
};

/**
 * Converts the extracted formatting spec into the concrete values `docx`
 * needs. docx (unlike the PDFKit fallback) just stores a font-family NAME
 * in the file — Word renders it with whatever's installed on the reading
 * machine, same as any other Word doc, so arbitrary font names from the
 * guidelines work correctly here without embedding anything.
 */
function resolveFormatting(spec) {
  const fontFamily = spec?.font_family || "Times New Roman";
  const fontSizePt = spec?.font_size_pt || 12;
  const baseSize = Math.round(fontSizePt * 2); // half-points
  // Headings default to 4pt above body size (the old fixed offset) when no
  // heading size was explicitly chosen, so unset stays visually consistent
  // with the pre-split behavior.
  const headingSizeExplicit = Boolean(spec?.heading_font_size_pt);
  const headingSizePt = spec?.heading_font_size_pt || fontSizePt + 4;
  const headingBaseSize = Math.round(headingSizePt * 2); // half-points
  const lineSpacing = LINE_SPACING_VALUES[spec?.line_spacing] || LINE_SPACING_VALUES.double;
  // docx's spacing.after is in twentieths of a point (twips) — same unit as
  // spacing.line above — so a point value from the user/extraction needs
  // the same ×20 conversion.
  const paragraphSpacingTwips = Math.round((spec?.paragraph_spacing_pt ?? 8) * 20);
  const marginTwips = Math.round((spec?.margin_inches || 1) * 1440);
  const alignment = ALIGNMENT_VALUES[spec?.alignment] || AlignmentType.LEFT;
  const pageNumbers = spec?.page_numbers !== false;
  return {
    fontFamily,
    baseSize,
    headingBaseSize,
    headingSizeExplicit,
    lineSpacing,
    paragraphSpacingTwips,
    marginTwips,
    alignment,
    pageNumbers,
  };
}

// Word's built-in Heading styles default to a colored, non-bold theme font
// that looks out of place in a plain academic paper. `docx` exposes the
// correct override point as styles.default.heading1..6 (NOT a same-ID entry
// under paragraphStyles — that creates a second, conflicting style
// definition with the same styleId instead of replacing the built-in one).
// Bold-at-body-size alone reads as barely-distinguishable-from-body-text —
// a real size jump plus extra spacing is what makes a heading register at a
// glance. Kept black (not a color accent) to match standard academic
// formatting expectations.
function headingStyleOverride(fontFamily, size, lineSpacing) {
  return {
    run: { font: fontFamily, size, bold: true, color: "000000", italics: false },
    paragraph: { spacing: { line: lineSpacing, before: 360, after: 160 } },
  };
}

// Anchored on headingBaseSize (the student's chosen heading font size, or
// body size + 4pt if unset) rather than the body size directly — this is
// what lets heading size be configured independently of body text size.
//
// When the student explicitly picked a heading size, every level uses that
// EXACT value — the dropdown only offers one "heading font size", not one
// per level, so silently offsetting/flooring it (as the AI-determined path
// below does for visual hierarchy) would render a size the student never
// chose. The AI-determined fallback still varies size across H1-H6 for a
// visual hierarchy, with floors well above a typical 20-24 (10-12pt) body
// size so even heading6 reads as clearly larger than body text.
function buildHeadingOverrides(fontFamily, headingBaseSize, headingSizeExplicit, lineSpacing) {
  if (headingSizeExplicit) {
    const exact = headingStyleOverride(fontFamily, headingBaseSize, lineSpacing);
    return {
      heading1: exact,
      heading2: exact,
      heading3: exact,
      heading4: exact,
      heading5: exact,
      heading6: exact,
    };
  }
  return {
    heading1: headingStyleOverride(fontFamily, headingBaseSize + 8, lineSpacing),
    heading2: headingStyleOverride(fontFamily, headingBaseSize + 2, lineSpacing),
    heading3: headingStyleOverride(fontFamily, Math.max(headingBaseSize - 2, 26), lineSpacing),
    heading4: headingStyleOverride(fontFamily, Math.max(headingBaseSize - 4, 26), lineSpacing),
    heading5: headingStyleOverride(fontFamily, Math.max(headingBaseSize - 4, 26), lineSpacing),
    heading6: headingStyleOverride(fontFamily, Math.max(headingBaseSize - 4, 26), lineSpacing),
  };
}

// Table widths must be set on both the table AND every cell, both in DXA
// (not PERCENTAGE, which breaks in Google Docs) — see docx-js gotchas.
// Columns are split evenly across the available content width (page width
// minus margins); real documents from this pipeline have simple 2-4 column
// comparison/data tables, not anything needing per-column sizing.
const A4_WIDTH_TWIPS = 11906;

function buildTableBlock(block, { fontFamily, baseSize, lineSpacing, marginTwips }) {
  const columnCount = Math.max(block.header.length, ...block.rows.map((r) => r.length), 1);
  const tableWidth = Math.max(A4_WIDTH_TWIPS - marginTwips * 2, 2000);
  const columnWidth = Math.floor(tableWidth / columnCount);
  const columnWidths = Array(columnCount).fill(columnWidth);

  const buildRow = (cells, { header }) =>
    new TableRow({
      children: columnWidths.map(
        (width, i) =>
          new TableCell({
            width: { size: width, type: WidthType.DXA },
            shading: header ? { type: ShadingType.CLEAR, fill: "E8EDFF" } : undefined,
            children: [
              new Paragraph({
                spacing: { line: lineSpacing },
                children: parseInlineRuns(cells[i] || "").map(
                  (run) =>
                    new TextRun({
                      text: run.text,
                      bold: header || run.bold,
                      italics: run.italic,
                      font: fontFamily,
                      size: baseSize,
                    })
                ),
              }),
            ],
          })
      ),
    });

  const rows = [
    buildRow(block.header, { header: true }),
    ...block.rows.map((r) => buildRow(r, { header: false })),
  ];

  const children = [new Table({ columnWidths, width: { size: tableWidth, type: WidthType.DXA }, rows })];
  if (block.caption) {
    children.push(
      new Paragraph({
        spacing: { before: 80, after: 160, line: lineSpacing },
        children: [new TextRun({ text: block.caption, italics: true, font: fontFamily, size: baseSize })],
      })
    );
  } else {
    children.push(new Paragraph({ spacing: { after: 160 }, children: [] }));
  }
  return children;
}

// Chart blocks resolve to an actual rendered PNG (via QuickChart, see
// chartImage.js) when the network request succeeds, or fall back to the
// same table rendering as a data table if it doesn't — the underlying
// numbers always make it into the document either way.
async function buildChartBlockChildren(block, formatting) {
  const png = await renderChartPng(block);
  if (!png) {
    return buildTableBlock(chartToTableBlock(block), formatting);
  }
  const { fontFamily, baseSize, lineSpacing } = formatting;
  const children = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 120, line: lineSpacing },
      children: [
        new ImageRun({ data: png, type: "png", transformation: { width: 480, height: 300 } }),
      ],
    }),
  ];
  if (block.title) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 160, line: lineSpacing },
        children: [new TextRun({ text: block.title, italics: true, font: fontFamily, size: baseSize })],
      })
    );
  } else {
    children.push(new Paragraph({ spacing: { after: 160 }, children: [] }));
  }
  return children;
}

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
  // Drop everything before the title heading too (not just the heading
  // itself) — the model sometimes writes a one-line abstract/subtitle
  // ahead of its own H1, which otherwise survives as a stray first line of
  // the body, floating above the real first section instead of on the
  // cover page where a title/subtitle belongs.
  const remaining = blocks.slice(idx + 1);
  return { title, blocks: remaining };
}

function buildCoverPage({ title, studentName, fontFamily, baseSize, formattingSpec }) {
  const dateLine = new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  // Optional identity lines — pure pass-through from the form's cover-page
  // fields (see generation.js), never inferred. Only lines with a value are
  // rendered, so students who skip these fields get the original plain
  // title/name/date cover unchanged.
  const courseLine = [formattingSpec?.course_code, formattingSpec?.course_name].filter(Boolean).join(" - ");
  const identityLines = [
    formattingSpec?.institution_name,
    formattingSpec?.department,
    courseLine || null,
    formattingSpec?.instructor_name ? `Submitted to: ${formattingSpec.instructor_name}` : null,
    formattingSpec?.student_id ? `Student ID: ${formattingSpec.student_id}` : null,
  ].filter(Boolean);

  return [
    new Paragraph({ text: "", spacing: { before: 2000 } }),
    ...identityLines.map(
      (line, idx) =>
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [new TextRun({ text: line, size: baseSize, font: fontFamily })],
          spacing: { after: idx === identityLines.length - 1 ? 480 : 120 },
        })
    ),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: title, bold: true, size: baseSize + 16, font: fontFamily })],
      spacing: { after: 480 },
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: studentName || "Student", size: baseSize + 4, font: fontFamily })],
      spacing: { after: 240 },
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: dateLine, size: baseSize, font: fontFamily })],
    }),
  ];
}

// A native Word TOC field would need Word's own layout engine to compute
// page numbers, and stays genuinely empty in any other viewer (Preview,
// LibreOffice, Google Docs, Word without the reader manually updating
// fields) — that's what "no table of contents" turned out to mean in
// practice. This builds a static list of the document's actual headings
// directly (no page numbers, since only a real layout engine can compute
// those) so it always shows real content regardless of what opens the file.
// Heading bookmark IDs are keyed by the heading block's position within
// `blocks` (not just headings) so the TOC's InternalHyperlink anchors and
// the body's Bookmark markers below always agree on the same id for the
// same heading, without needing to pass IDs around separately.
function headingBookmarkId(blockIndex) {
  return `heading-${blockIndex}`;
}

function buildTableOfContents(blocks, fontFamily, baseSize, lineSpacing) {
  const entries = blocks
    .map((b, idx) => ({ ...b, idx }))
    .filter((b) => b.type === "heading" && b.level <= 3);
  const entryParagraphs =
    entries.length > 0
      ? entries.map(
          (b) =>
            new Paragraph({
              indent: { left: b.level === 3 ? 360 : 0 },
              spacing: { after: 80, line: lineSpacing },
              children: [
                new InternalHyperlink({
                  anchor: headingBookmarkId(b.idx),
                  children: [
                    new TextRun({
                      text: b.text,
                      font: fontFamily,
                      size: baseSize,
                      bold: b.level === 2,
                      style: "Hyperlink",
                    }),
                  ],
                }),
              ],
            })
        )
      : [
          new Paragraph({
            children: [new TextRun({ text: "(No sections found.)", italics: true, font: fontFamily, size: baseSize })],
          }),
        ];

  return [
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      pageBreakBefore: true,
      children: [new TextRun({ text: "Table of Contents" })],
      spacing: { line: lineSpacing },
    }),
    ...entryParagraphs,
  ];
}

/**
 * Renders the Markdown intermediate representation to a .docx buffer using
 * the font/size/spacing/margins from the extracted formatting spec (falls
 * back to Times New Roman 12pt double-spaced 1" margins if none given), a
 * real cover page, a static table of contents, and the
 * AI-generation disclosure attached as a custom document property.
 */
export async function renderDocx({
  markdown,
  disclosureMetadata,
  studentName,
  documentTitle,
  formattingSpec,
}) {
  const {
    fontFamily,
    baseSize,
    headingBaseSize,
    headingSizeExplicit,
    lineSpacing,
    paragraphSpacingTwips,
    marginTwips,
    alignment,
    pageNumbers,
  } = resolveFormatting(formattingSpec);
  const headingOverrides = buildHeadingOverrides(fontFamily, headingBaseSize, headingSizeExplicit, lineSpacing);

  const allBlocks = parseMarkdownBlocks(markdown);
  const { title: extractedTitle, blocks: titledBlocks } = extractTitle(allBlocks);
  const title = documentTitle?.trim() || extractedTitle;
  const maxTables = Number.isFinite(formattingSpec?.tables_max)
    ? formattingSpec.tables_max
    : DEFAULT_MAX_VISUAL_ELEMENTS;
  const maxCharts = Number.isFinite(formattingSpec?.charts_max)
    ? formattingSpec.charts_max
    : DEFAULT_MAX_VISUAL_ELEMENTS;
  const blocks = sanitizeVisualBlocks(titledBlocks, maxTables, maxCharts);

  const bodyChildrenPerBlock = await Promise.all(
    blocks.map(async (block, idx) => {
      if (block.type === "heading") {
        // References always starts its own page (see render.js — it's
        // always appended as a single "## References" heading), regardless
        // of how the preceding section happens to fall on the page.
        const isReferences = block.text?.trim() === "References";
        return new Paragraph({
          heading: HEADING_LEVELS[Math.min(block.level - 1, HEADING_LEVELS.length - 1)],
          children: [
            new Bookmark({ id: headingBookmarkId(idx), children: inlineRunsToTextRuns(block.text) }),
          ],
          spacing: { line: lineSpacing },
          pageBreakBefore: idx === 0 || isReferences,
        });
      }
      if (block.type === "list") {
        return block.items.map(
          (item, itemIdx) =>
            new Paragraph({
              children: inlineRunsToTextRuns(item),
              bullet: block.ordered ? undefined : { level: 0 },
              numbering: block.ordered ? { reference: "default-numbering", level: 0 } : undefined,
              alignment,
              spacing: { line: lineSpacing, after: paragraphSpacingTwips },
              pageBreakBefore: idx === 0 && itemIdx === 0,
            })
        );
      }
      if (block.type === "table") {
        return buildTableBlock(block, { fontFamily, baseSize, lineSpacing, marginTwips });
      }
      if (block.type === "chart") {
        return buildChartBlockChildren(block, { fontFamily, baseSize, lineSpacing });
      }
      return new Paragraph({
        children: inlineRunsToTextRuns(block.text),
        alignment,
        spacing: { line: lineSpacing, after: paragraphSpacingTwips },
        pageBreakBefore: idx === 0,
      });
    })
  );
  const bodyChildren = bodyChildrenPerBlock.flat();

  const children = [
    ...buildCoverPage({ title, studentName, fontFamily, baseSize, formattingSpec }),
    ...buildTableOfContents(blocks, fontFamily, baseSize, lineSpacing),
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
          // titlePage lets the cover page (the section's first page) use
          // its own, separate "firstPage" footer instead of "default" —
          // left empty below so the cover page stays unnumbered. Combined
          // with pageNumbers.start: 0, the cover page counts as page 0
          // (never shown), so the very next page (the table of contents)
          // is the first one to actually display a number, and it shows
          // "1" rather than "2".
          titlePage: true,
          page: {
            margin: { top: marginTwips, bottom: marginTwips, left: marginTwips, right: marginTwips },
            pageNumbers: { start: 0 },
          },
        },
        footers: pageNumbers
          ? {
              firstPage: new Footer({ children: [new Paragraph({ children: [] })] }),
              default: new Footer({
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                      new TextRun({ children: [PageNumber.CURRENT], font: fontFamily, size: baseSize }),
                    ],
                  }),
                ],
              }),
            }
          : undefined,
        children,
      },
    ],
    styles: {
      default: {
        document: {
          run: { font: fontFamily, size: baseSize },
        },
        ...headingOverrides,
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
  formattingSpec,
  outputPath,
}) {
  const buffer = await renderDocx({
    markdown,
    disclosureMetadata,
    studentName,
    documentTitle,
    formattingSpec,
  });
  await fs.writeFile(outputPath, buffer);
  return outputPath;
}
