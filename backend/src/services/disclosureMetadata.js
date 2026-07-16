/**
 * Builds the AI-generation disclosure record attached to every exported
 * file. This is a stub ahead of EU AI Act Article 50(2) (applies 2 Aug 2026,
 * or 2 Dec 2026 for products already live) — the JSON shape here is what
 * gets persisted to generation_jobs.disclosure_metadata and, where the file
 * format supports it, written into the file's own metadata fields (docx
 * custom XML properties / PDF Info dictionary).
 *
 * NOTE: This is intentionally minimal for MVP. It does not yet implement
 * cryptographic provenance (e.g. C2PA) — just a machine-readable marker.
 */
export function buildDisclosureMetadata({ jobId, model, generatedAt }) {
  return {
    ai_generated: true,
    generator: "Personalized Academic Draft Assistant",
    model: model || "unknown",
    generation_job_id: jobId,
    generated_at: generatedAt || new Date().toISOString(),
    disclosure_version: "stub-v1",
  };
}
