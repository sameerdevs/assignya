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

const PAGE_MARGIN = 72; // 1"
const TOC_ENTRY_HEIGHT = 20;
const TOC_MAX_Y = 720; // stop placing entries past this to stay on the TOC page

/**
 * Direct PDF rendering fallback used when LibreOffice isn't available (this
 * is the path Render's free tier actually uses, since it has no LibreOffice
 * installed). Builds a real cover page and a real table of contents with
 * accurate page numbers — pdfkit paginates automatically as content is
 * written, so page numbers for TOC entries aren't known until we've written
 * the whole body. We track them with the `pageAdded` event, then go back
 * and fill in the TOC page via `switchToPage` once rendering is complete.
 */
async function renderPdfDirect({ markdown, outputPath, studentName, documentTitle }) {
  const allBlocks = parseMarkdownBlocks(markdown);
  const { title: extractedTitle, blocks } = extractTitle(allBlocks);
  const title = documentTitle?.trim() || extractedTitle;

  const doc = new PDFDocument({ margin: PAGE_MARGIN, bufferPages: true });
  const stream = doc.pipe((await import("node:fs")).createWriteStream(outputPath));

  // pdfkit creates the first page synchronously in the constructor, before
  // any listener can be attached — start the counter at 1 to account for
  // it, then increment on every subsequent page (manual or auto-paginated).
  let pageCount = 1;
  doc.on("pageAdded", () => {
    pageCount += 1;
  });

  // --- Cover page ---
  doc.font("Times-Bold").fontSize(24);
  doc.moveDown(6);
  doc.text(title, { align: "center" });
  doc.moveDown(1.5);
  doc.font("Times-Roman").fontSize(14);
  doc.text(studentName || "Student", { align: "center" });
  doc.moveDown(0.5);
  doc.text(
    new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }),
    { align: "center" }
  );

  // --- Table of contents page (filled in after body is written) ---
  doc.addPage();
  const tocPageIndex = pageCount - 1; // 0-based page index for switchToPage
  doc.font("Times-Bold").fontSize(16).text("Table of Contents", PAGE_MARGIN, PAGE_MARGIN);

  // --- Body ---
  doc.addPage();
  const tocEntries = [];
  doc.font("Times-Roman").fontSize(12);

  for (const block of blocks) {
    if (block.type === "heading") {
      // Only H1/H2 go in the TOC — keeps it to a page and matches what a
      // student would expect to see listed (sections, not every subheading).
      if (block.level <= 2) {
        tocEntries.push({ text: block.text, level: block.level, page: pageCount });
      }
      doc
        .moveDown(0.5)
        .font("Times-Bold")
        .fontSize(18 - block.level)
        .text(block.text);
      doc.font("Times-Roman").fontSize(12);
      continue;
    }
    if (block.type === "list") {
      block.items.forEach((item, idx) => {
        const prefix = block.ordered ? `${idx + 1}. ` : "• ";
        doc.text(prefix + item, { lineGap: 6 });
      });
      continue;
    }
    const plainText = parseInlineRuns(block.text).map((r) => r.text).join("");
    doc.text(plainText, { lineGap: 10, paragraphGap: 6 });
  }

  // Go back and fill in the TOC page now that real page numbers are known.
  doc.switchToPage(tocPageIndex);
  doc.font("Times-Roman").fontSize(12);
  let y = PAGE_MARGIN + 40;
  for (const entry of tocEntries) {
    if (y > TOC_MAX_Y) break; // more sections than fit — reasonable limit for MVP
    const indent = entry.level === 2 ? 20 : 0;
    doc.text(entry.text, PAGE_MARGIN + indent, y, { continued: true, width: 380 });
    doc.text(String(entry.page), PAGE_MARGIN, y, { align: "right" });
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
 * exactly, including the native TOC field); falls back to a direct PDFKit
 * render (with its own cover page + computed TOC) if LibreOffice isn't
 * installed in the environment. Either way, the disclosure metadata is
 * stamped into the PDF's Info dictionary afterward.
 */
export async function renderPdfToFile({
  markdown,
  disclosureMetadata,
  studentName,
  documentTitle,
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
      outputPath: tmpDocxPath,
    });

    try {
      await tryLibreOfficeConvert(tmpDocxPath, tmpDir);
      const convertedPath = path.join(tmpDir, "draft.pdf");
      await fs.copyFile(convertedPath, outputPath);
    } catch (err) {
      console.warn(`LibreOffice conversion unavailable, using direct PDF fallback: ${err.message}`);
      await renderPdfDirect({ markdown, outputPath, studentName, documentTitle });
    }

    await stampDisclosureMetadata(outputPath, disclosureMetadata);
    return outputPath;
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}
