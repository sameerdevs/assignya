import fs from "node:fs/promises";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import PDFDocument from "pdfkit";
import { PDFDocument as PDFLibDocument } from "pdf-lib";
import { env } from "../config/env.js";
import { renderDocxToFile, extractTitle } from "./docxRenderer.js";
import { parseMarkdownBlocks, parseInlineRuns } from "./markdownParser.js";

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
  const headingFontSize = spec?.heading_font_size_pt || fontSize + 4;
  const lineGap = Math.round(fontSize * (LINE_GAP_MULTIPLIER[spec?.line_spacing] || LINE_GAP_MULTIPLIER.double));
  const margin = Math.round((spec?.margin_inches || 1) * 72);
  const align = PDFKIT_ALIGN_VALUES.has(spec?.alignment) ? spec.alignment : "left";
  const pageNumbers = spec?.page_numbers !== false;
  return { regularFont: regular, boldFont: bold, fontSize, headingFontSize, lineGap, margin, align, pageNumbers };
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
  const { title: extractedTitle, blocks } = extractTitle(allBlocks);
  const title = documentTitle?.trim() || extractedTitle;
  const { regularFont, boldFont, fontSize, headingFontSize, lineGap, margin, align, pageNumbers } =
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
  doc.font(boldFont).fontSize(fontSize + 12);
  doc.moveDown(6);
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
      // Only H1/H2 go in the TOC — keeps it to a page and matches what a
      // student would expect to see listed (sections, not every subheading).
      if (block.level <= 2) {
        tocEntries.push({ text: block.text, level: block.level, page: pageCount });
      }
      doc
        .moveDown(0.5)
        .font(boldFont)
        .fontSize(Math.max(headingFontSize + 2 - block.level, fontSize))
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
    const plainText = parseInlineRuns(block.text).map((r) => r.text).join("");
    doc.text(plainText, { lineGap, paragraphGap: 6, align });
  }

  // --- Page numbers (bottom center of every page) ---
  if (pageNumbers) {
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc
        .font(regularFont)
        .fontSize(fontSize - 2)
        .text(String(i - range.start + 1), 0, doc.page.height - margin / 2, {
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
