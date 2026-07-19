// Serializes the validated structured draft into the Markdown shape the
// existing docx/pdf renderers already expect (first section forced to H1 —
// extractTitle() in docxRenderer.js pulls that out as the document title —
// remaining sections as H2). This is the only place a References section
// gets appended; docxRenderer.js's Table of Contents is unconditional
// already (not gated by any flag here), so no TOC logic is needed on this
// side.
export function renderToMarkdown(draft) {
  const parts = draft.sections.map((section, i) => {
    const prefix = i === 0 ? "#" : "##";
    return `${prefix} ${section.heading}\n\n${section.content}`;
  });

  if (draft.citations.length > 0) {
    const referenceList = draft.citations.map((c) => c.text).join("\n\n");
    parts.push(`## References\n\n${referenceList}`);
  }

  return parts.join("\n\n");
}
