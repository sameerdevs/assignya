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
      });
    }
    if (block.type === "list") {
      return block.items.map(
        (item, idx) =>
          new Paragraph({
            children: inlineRunsToTextRuns(item),
            bullet: block.ordered ? undefined : { level: 0 },
            numbering: block.ordered ? { reference: "default-numbering", level: 0 } : undefined,
          })
      );
    }
    return new Paragraph({
      children: inlineRunsToTextRuns(block.text),
      spacing: { line: 480 }, // double spacing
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
