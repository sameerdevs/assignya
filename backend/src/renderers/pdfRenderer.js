import fs from "node:fs/promises";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import PDFDocument from "pdfkit";
import { PDFDocument as PDFLibDocument } from "pdf-lib";
import { env } from "../config/env.js";
import { renderDocxToFile, extractTitle } from "./docxRenderer.js";
import { parseMarkdownBlocks, parseInlineRuns, sanitizeVisualBlocks } from "./markdownParser.js";
import { renderChartPng, chartToTableBlock } from "./chartImage.js";

// See the matching constant in docxRenderer.js — kept in sync so a switch
// between docx and PDF output never changes how many visuals a document
// carries.
const DEFAULT_MAX_VISUAL_ELEMENTS = 3;

function tryLibreOfficeConvert(docxPath, outDir) {
  return new Promise((resolve, reject) => {
    const proc = spawn(env.libreofficePath, [
      "--headless",
      "--convert-to",
      "pdf",
      "--outdir",
      outDir,
      docxPath,
    ]);
    let stderr = "";
    proc.stderr.on("data", (d) => (stderr += d.toString()));
    proc.on("error", reject); // binary not found etc.
    proc.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`LibreOffice conversion failed (code ${code}): ${stderr}`));
    });
  });
}

const TOC_ENTRY_HEIGHT = 20;

// pdfkit has no native table primitive, so this draws a simple even-width
// grid directly: a shaded header row, bordered cells, one line of text per
// cell (these are short comparison/data tables from the generation
// pipeline, not anything needing wrapped multi-line cells). Advances the
// page automatically via doc.text's normal flow if a row would overflow.
function drawTable(doc, block, { regularFont, boldFont, fontSize, margin }) {
  const columnCount = Math.max(block.header.length, ...block.rows.map((r) => r.length), 1);
  const tableWidth = doc.page.width - margin * 2;
  const columnWidth = tableWidth / columnCount;
  const rowHeight = fontSize + 14;

  const drawRow = (cells, { header }) => {
    if (doc.y + rowHeight > doc.page.height - margin) doc.addPage();
    const startY = doc.y;
    const startX = margin;
    if (header) {
      doc.rect(startX, startY, tableWidth, rowHeight).fill("#E8EDFF");
      doc.fillColor("black");
    }
    doc.font(header ? boldFont : regularFont).fontSize(fontSize - 1);
    for (let i = 0; i < columnCount; i++) {
      const x = startX + i * columnWidth;
      doc.rect(x, startY, columnWidth, rowHeight).stroke("#DDE3F0");
      doc.text(String(cells[i] || ""), x + 4, startY + 6, { width: columnWidth - 8, height: rowHeight - 8, ellipsis: true });
    }
    doc.y = startY + rowHeight;
  };

  doc.moveDown(0.3);
  drawRow(block.header, { header: true });
  block.rows.forEach((r) => drawRow(r, { header: false }));
  doc.moveDown(0.6);
  if (block.caption) {
    doc.font(regularFont).fontSize(fontSize - 1).text(block.caption, margin, doc.y, { align: "center", width: tableWidth, italic: true });
    doc.moveDown(0.4);
  }
}

async function drawChart(doc, block, formatting) {
  const png = await renderChartPng(block);
  if (!png) {
    drawTable(doc, chartToTableBlock(block), formatting);
    return;
  }
  const { margin } = formatting;
  const displayWidth = Math.min(doc.page.width - margin * 2, 400);
  if (doc.y + 260 > doc.page.height - margin) doc.addPage();
  const x = margin + (doc.page.width - margin * 2 - displayWidth) / 2;
  doc.image(png, x, doc.y, { width: displayWidth });
  doc.y += displayWidth * 0.625 + 6; // matches the 640x400 aspect ratio requested from QuickChart
  if (block.title) {
    doc.font(formatting.regularFont).fontSize(formatting.fontSize - 1).text(block.title, margin, doc.y, {
      align: "center",
      width: doc.page.width - margin * 2,
      italic: true,
    });
  }
  doc.moveDown(0.6);
}

// PDFKit can only draw its 14 built-in fonts without embedding an actual
// font file — unlike docx, which just stores a font-family NAME and lets
// Word render it with whatever's installed. So the PDF fallback path (used
// when LibreOffice isn't installed, which is the case on Render's free
// tier) maps the requested font family to the closest built-in equivalent
// rather than pretending to render arbitrary fonts.
function resolvePdfFont(fontFamily) {
  const name = (fontFamily || "").toLowerCase();
  if (/courier|mono|consolas/.test(name)) {
    return { regular: "Courier", bold: "Courier-Bold" };
  }
  if (/arial|helvetica|calibri|verdana|tahoma|sans/.test(name)) {
    return { regular: "Helvetica", bold: "Helvetica-Bold" };
  }
  return { regular: "Times-Roman", bold: "Times-Bold" };
}

const LINE_GAP_MULTIPLIER = { single: 0.3, "1.5": 0.6, double: 0.9 };

const PDFKIT_ALIGN_VALUES = new Set(["left", "center", "right", "justify"]);

function resolvePdfFormatting(spec) {
  const { regular, bold } = resolvePdfFont(spec?.font_family);
  const fontSize = spec?.font_size_pt || 12;
  const headingFontSizeExplicit = Boolean(spec?.heading_font_size_pt);
  const headingFontSize = spec?.heading_font_size_pt || fontSize + 4;
  const lineGap = Math.round(fontSize * (LINE_GAP_MULTIPLIER[spec?.line_spacing] || LINE_GAP_MULTIPLIER.double));
  // PDFKit's paragraphGap is already in points, unlike docx's twips-based
  // spacing.after, so this is used as-is with no unit conversion.
  const paragraphGap = Math.round(spec?.paragraph_spacing_pt ?? 8);
  const margin = Math.round((spec?.margin_inches || 1) * 72);
  const align = PDFKIT_ALIGN_VALUES.has(spec?.alignment) ? spec.alignment : "left";
  const pageNumbers = spec?.page_numbers !== false;
  return {
    regularFont: regular,
    boldFont: bold,
    fontSize,
    headingFontSize,
    headingFontSizeExplicit,
    lineGap,
    paragraphGap,
    margin,
    align,
    pageNumbers,
  };
}

// When the student explicitly picked a heading size, every level renders at
// that EXACT size — same reasoning as docxRenderer.js's buildHeadingOverrides:
// the dropdown only offers one heading size, not one per level, so varying
// it by level would silently render a size the student never chose. Only
// the AI-determined fallback (no explicit choice) varies size by level for
// a visual hierarchy.
function pdfHeadingSize(headingFontSize, headingFontSizeExplicit, level, fontSize) {
  if (headingFontSizeExplicit) return headingFontSize;
  return Math.max(headingFontSize + 2 - level, fontSize);
}

/**
 * Direct PDF rendering fallback used when LibreOffice isn't available (this
 * is the path Render's free tier actually uses, since it has no LibreOffice
 * installed). Builds a real cover page and a real table of contents with
 * accurate page numbers — pdfkit paginates automatically as content is
 * written, so page numbers for TOC entries aren't known until we've written
 * the whole body. We track them with the `pageAdded` event, then go back
 * and fill in the TOC page via `switchToPage` once rendering is complete.
 */
async function renderPdfDirect({ markdown, outputPath, studentName, documentTitle, formattingSpec }) {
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
  const { regularFont, boldFont, fontSize, headingFontSize, headingFontSizeExplicit, lineGap, paragraphGap, margin, align, pageNumbers } =
    resolvePdfFormatting(formattingSpec);

  const doc = new PDFDocument({ margin, bufferPages: true });
  const stream = doc.pipe((await import("node:fs")).createWriteStream(outputPath));

  // pdfkit creates the first page synchronously in the constructor, before
  // any listener can be attached — start the counter at 1 to account for
  // it, then increment on every subsequent page (manual or auto-paginated).
  let pageCount = 1;
  doc.on("pageAdded", () => {
    pageCount += 1;
  });

  // --- Cover page ---
  // Optional identity lines — same pass-through fields as docxRenderer's
  // buildCoverPage; only rendered when the student filled them in.
  const courseLine = [formattingSpec?.course_code, formattingSpec?.course_name].filter(Boolean).join(" - ");
  const identityLines = [
    formattingSpec?.institution_name,
    formattingSpec?.department,
    courseLine || null,
    formattingSpec?.instructor_name ? `Submitted to: ${formattingSpec.instructor_name}` : null,
    formattingSpec?.student_id ? `Student ID: ${formattingSpec.student_id}` : null,
  ].filter(Boolean);

  doc.moveDown(5);
  if (identityLines.length > 0) {
    doc.font(regularFont).fontSize(fontSize);
    identityLines.forEach((line) => doc.text(line, { align: "center" }));
    doc.moveDown(1.5);
  }
  doc.font(boldFont).fontSize(fontSize + 12);
  doc.text(title, { align: "center" });
  doc.moveDown(1.5);
  doc.font(regularFont).fontSize(fontSize + 2);
  doc.text(studentName || "Student", { align: "center" });
  doc.moveDown(0.5);
  doc.text(
    new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }),
    { align: "center" }
  );

  // --- Table of contents page (filled in after body is written) ---
  doc.addPage();
  const tocPageIndex = pageCount - 1; // 0-based page index for switchToPage
  doc.font(boldFont).fontSize(fontSize + 4).text("Table of Contents", margin, margin);

  // --- Body ---
  doc.addPage();
  const tocEntries = [];
  doc.font(regularFont).fontSize(fontSize);
  const tocMaxY = doc.page.height - margin - TOC_ENTRY_HEIGHT;

  for (const block of blocks) {
    if (block.type === "heading") {
      // References always starts its own page (see render.js — it's
      // always appended as a single "## References" heading), regardless
      // of how the preceding section happens to fall on the page.
      if (block.text?.trim() === "References") doc.addPage();

      // Only H1/H2 go in the TOC — keeps it to a page and matches what a
      // student would expect to see listed (sections, not every subheading).
      if (block.level <= 2) {
        tocEntries.push({ text: block.text, level: block.level, page: pageCount });
      }
      doc
        .moveDown(0.5)
        .font(boldFont)
        .fontSize(pdfHeadingSize(headingFontSize, headingFontSizeExplicit, block.level, fontSize))
        .text(block.text);
      doc.font(regularFont).fontSize(fontSize);
      continue;
    }
    if (block.type === "list") {
      block.items.forEach((item, idx) => {
        const prefix = block.ordered ? `${idx + 1}. ` : "• ";
        doc.text(prefix + item, { lineGap, align });
      });
      continue;
    }
    if (block.type === "table") {
      drawTable(doc, block, { regularFont, boldFont, fontSize, margin });
      continue;
    }
    if (block.type === "chart") {
      await drawChart(doc, block, { regularFont, boldFont, fontSize, margin });
      continue;
    }
    const plainText = parseInlineRuns(block.text).map((r) => r.text).join("");
    doc.text(plainText, { lineGap, paragraphGap, align });
  }

  // --- Page numbers (bottom center of every page except the cover) ---
  // The cover page (the very first buffered page) stays unnumbered, and the
  // table of contents — the next page — displays "1", matching the docx
  // export's convention (see docxRenderer.js's titlePage/pageNumbers.start).
  if (pageNumbers) {
    const range = doc.bufferedPageRange();
    for (let i = range.start + 1; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc
        .font(regularFont)
        .fontSize(fontSize - 2)
        .text(String(i - range.start), 0, doc.page.height - margin / 2, {
          align: "center",
          width: doc.page.width,
        });
    }
  }

  // Go back and fill in the TOC page now that real page numbers are known.
  doc.switchToPage(tocPageIndex);
  doc.font(regularFont).fontSize(fontSize);
  let y = margin + 40;
  for (const entry of tocEntries) {
    if (y > tocMaxY) break; // more sections than fit — reasonable limit for MVP
    const indent = entry.level === 2 ? 20 : 0;
    doc.text(entry.text, margin + indent, y, { continued: true, width: 380 });
    doc.text(String(entry.page), margin, y, { align: "right" });
    y += TOC_ENTRY_HEIGHT;
  }

  doc.end();
  await new Promise((resolve, reject) => {
    stream.on("finish", resolve);
    stream.on("error", reject);
  });
}

async function stampDisclosureMetadata(pdfPath, disclosureMetadata) {
  const bytes = await fs.readFile(pdfPath);
  const pdfDoc = await PDFLibDocument.load(bytes);
  pdfDoc.setProducer("Personalized Academic Draft Assistant");
  pdfDoc.setSubject("AI-generated draft — see Keywords for disclosure metadata");
  pdfDoc.setKeywords([`ai-disclosure:${JSON.stringify(disclosureMetadata)}`]);
  const stamped = await pdfDoc.save();
  await fs.writeFile(pdfPath, stamped);
}

/**
 * Renders the Markdown intermediate representation to PDF. Preferred path
 * is docx -> LibreOffice headless conversion (matches Word formatting
 * exactly, including arbitrary font names and the native TOC field); falls
 * back to a direct PDFKit render (nearest built-in font, computed TOC) if
 * LibreOffice isn't installed in the environment. Either way, the
 * disclosure metadata is stamped into the PDF's Info dictionary afterward.
 */
export async function renderPdfToFile({
  markdown,
  disclosureMetadata,
  studentName,
  documentTitle,
  formattingSpec,
  outputPath,
}) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "draft-assist-"));
  try {
    const tmpDocxPath = path.join(tmpDir, "draft.docx");
    await renderDocxToFile({
      markdown,
      disclosureMetadata,
      studentName,
      documentTitle,
      formattingSpec,
      outputPath: tmpDocxPath,
    });

    try {
      await tryLibreOfficeConvert(tmpDocxPath, tmpDir);
      const convertedPath = path.join(tmpDir, "draft.pdf");
      await fs.copyFile(convertedPath, outputPath);
    } catch (err) {
      console.warn(`LibreOffice conversion unavailable, using direct PDF fallback: ${err.message}`);
      await renderPdfDirect({ markdown, outputPath, studentName, documentTitle, formattingSpec });
    }

    await stampDisclosureMetadata(outputPath, disclosureMetadata);
    return outputPath;
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}
