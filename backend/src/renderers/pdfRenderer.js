import fs from "node:fs/promises";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import PDFDocument from "pdfkit";
import { PDFDocument as PDFLibDocument } from "pdf-lib";
import { env } from "../config/env.js";
import { renderDocxToFile } from "./docxRenderer.js";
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

/** Direct PDF rendering fallback used when LibreOffice isn't available. */
async function renderPdfDirect({ markdown, outputPath }) {
  const blocks = parseMarkdownBlocks(markdown);
  const doc = new PDFDocument({ margin: 72 }); // 1" margins
  const stream = doc.pipe((await import("node:fs")).createWriteStream(outputPath));

  doc.font("Times-Roman").fontSize(12);

  for (const block of blocks) {
    if (block.type === "heading") {
      doc.moveDown(0.5).font("Times-Bold").fontSize(18 - block.level).text(block.text);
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
 * exactly); falls back to a direct PDFKit render if LibreOffice isn't
 * installed in the environment. Either way, the disclosure metadata is
 * stamped into the PDF's Info dictionary afterward.
 */
export async function renderPdfToFile({ markdown, disclosureMetadata, outputPath }) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "draft-assist-"));
  try {
    const tmpDocxPath = path.join(tmpDir, "draft.docx");
    await renderDocxToFile({ markdown, disclosureMetadata, outputPath: tmpDocxPath });

    try {
      await tryLibreOfficeConvert(tmpDocxPath, tmpDir);
      const convertedPath = path.join(tmpDir, "draft.pdf");
      await fs.copyFile(convertedPath, outputPath);
    } catch (err) {
      console.warn(`LibreOffice conversion unavailable, using direct PDF fallback: ${err.message}`);
      await renderPdfDirect({ markdown, outputPath });
    }

    await stampDisclosureMetadata(outputPath, disclosureMetadata);
    return outputPath;
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}
