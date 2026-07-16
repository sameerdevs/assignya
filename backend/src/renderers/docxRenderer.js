import fs from "node:fs/promises";
import { Document, Packer, Paragraph, TextRun, HeadingLevel } from "docx";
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
 * Renders the Markdown intermediate representation to a .docx buffer with
 * standard academic formatting (Times New Roman 12pt, double-spaced, 1"
 * margins) and attaches the AI-generation disclosure as a custom document
 * property so it travels with the file.
 */
export async function renderDocx({ markdown, disclosureMetadata }) {
  const blocks = parseMarkdownBlocks(markdown);

  const children = blocks.map((block) => {
    if (block.type === "heading") {
      return new Paragraph({
        heading: HEADING_LEVELS[Math.min(block.level - 1, HEADING_LEVELS.length - 1)],
        children: inlineRunsToTextRuns(block.text),
        spacing: DOUBLE_SPACING,
      });
    }
    if (block.type === "list") {
      return block.items.map(
        (item, idx) =>
          new Paragraph({
            children: inlineRunsToTextRuns(item),
            bullet: block.ordered ? undefined : { level: 0 },
            numbering: block.ordered ? { reference: "default-numbering", level: 0 } : undefined,
            spacing: DOUBLE_SPACING,
          })
      );
    }
    return new Paragraph({
      children: inlineRunsToTextRuns(block.text),
      spacing: DOUBLE_SPACING,
    });
  }).flat();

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

export async function renderDocxToFile({ markdown, disclosureMetadata, outputPath }) {
  const buffer = await renderDocx({ markdown, disclosureMetadata });
  await fs.writeFile(outputPath, buffer);
  return outputPath;
}
