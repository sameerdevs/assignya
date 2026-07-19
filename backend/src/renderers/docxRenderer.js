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

const LINE_SPACING_VALUES = { single: 240, "1.5": 360, double: 480 };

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
  const headingSizePt = spec?.heading_font_size_pt || fontSizePt + 4;
  const headingBaseSize = Math.round(headingSizePt * 2); // half-points
  const lineSpacing = LINE_SPACING_VALUES[spec?.line_spacing] || LINE_SPACING_VALUES.double;
  const marginTwips = Math.round((spec?.margin_inches || 1) * 1440);
  return { fontFamily, baseSize, headingBaseSize, lineSpacing, marginTwips };
}

// Word's built-in Heading styles default to a colored, non-bold theme font
// that looks out of place in a plain academic paper. `docx` exposes the
// correct override point as styles.default.heading1..6 (NOT a same-ID entry
// under paragraphStyles — that creates a second, conflicting style
// definition with the same styleId instead of replacing the built-in one).
// Black, bold, same font/size family as the body, descending size ladder
// scaled off the guidelines' base font size.
function headingStyleOverride(fontFamily, size, lineSpacing) {
  return {
    run: { font: fontFamily, size, bold: true, color: "000000", italics: false },
    paragraph: { spacing: { line: lineSpacing, before: 240, after: 120 } },
  };
}

// Anchored on headingBaseSize (the student's chosen heading font size, or
// body size + 4pt if unset) rather than the body size directly — this is
// what lets heading size be configured independently of body text size.
function buildHeadingOverrides(fontFamily, headingBaseSize, lineSpacing) {
  return {
    heading1: headingStyleOverride(fontFamily, headingBaseSize + 4, lineSpacing),
    heading2: headingStyleOverride(fontFamily, headingBaseSize, lineSpacing),
    heading3: headingStyleOverride(fontFamily, Math.max(headingBaseSize - 2, 20), lineSpacing),
    heading4: headingStyleOverride(fontFamily, Math.max(headingBaseSize - 4, 20), lineSpacing),
    heading5: headingStyleOverride(fontFamily, Math.max(headingBaseSize - 4, 20), lineSpacing),
    heading6: headingStyleOverride(fontFamily, Math.max(headingBaseSize - 4, 20), lineSpacing),
  };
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
  const remaining = [...blocks.slice(0, idx), ...blocks.slice(idx + 1)];
  return { title, blocks: remaining };
}

function buildCoverPage({ title, studentName, fontFamily, baseSize }) {
  const dateLine = new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  return [
    new Paragraph({ text: "", spacing: { before: 2400 } }),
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

function buildTableOfContents(lineSpacing) {
  return [
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      pageBreakBefore: true,
      children: [new TextRun({ text: "Table of Contents" })],
      spacing: { line: lineSpacing },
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
 * Renders the Markdown intermediate representation to a .docx buffer using
 * the font/size/spacing/margins from the extracted formatting spec (falls
 * back to Times New Roman 12pt double-spaced 1" margins if none given), a
 * real cover page, a native Word table-of-contents field, and the
 * AI-generation disclosure attached as a custom document property.
 */
export async function renderDocx({
  markdown,
  disclosureMetadata,
  studentName,
  documentTitle,
  formattingSpec,
}) {
  const { fontFamily, baseSize, headingBaseSize, lineSpacing, marginTwips } = resolveFormatting(formattingSpec);
  const headingOverrides = buildHeadingOverrides(fontFamily, headingBaseSize, lineSpacing);

  const allBlocks = parseMarkdownBlocks(markdown);
  const { title: extractedTitle, blocks } = extractTitle(allBlocks);
  const title = documentTitle?.trim() || extractedTitle;

  const bodyChildren = blocks
    .map((block, idx) => {
      if (block.type === "heading") {
        return new Paragraph({
          heading: HEADING_LEVELS[Math.min(block.level - 1, HEADING_LEVELS.length - 1)],
          children: inlineRunsToTextRuns(block.text),
          spacing: { line: lineSpacing },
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
              spacing: { line: lineSpacing },
              pageBreakBefore: idx === 0 && itemIdx === 0,
            })
        );
      }
      return new Paragraph({
        children: inlineRunsToTextRuns(block.text),
        spacing: { line: lineSpacing },
        pageBreakBefore: idx === 0,
      });
    })
    .flat();

  const children = [
    ...buildCoverPage({ title, studentName, fontFamily, baseSize }),
    ...buildTableOfContents(lineSpacing),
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
            margin: { top: marginTwips, bottom: marginTwips, left: marginTwips, right: marginTwips },
          },
        },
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
