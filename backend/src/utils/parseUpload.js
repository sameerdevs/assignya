import fs from "node:fs/promises";
import mammoth from "mammoth";
import pdfParse from "pdf-parse";

/**
 * Extracts plain text from an uploaded .docx / .pdf / .txt task brief file.
 */
export async function parseUploadToText(file) {
  const buffer = await fs.readFile(file.path);

  if (file.mimetype === "application/pdf" || file.originalname.endsWith(".pdf")) {
    const { text } = await pdfParse(buffer);
    return text;
  }

  if (
    file.mimetype === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    file.originalname.endsWith(".docx")
  ) {
    const { value } = await mammoth.extractRawText({ buffer });
    return value;
  }

  // Fall back to treating it as plain text.
  return buffer.toString("utf8");
}
