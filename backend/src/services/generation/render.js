// Serializes the validated structured draft into the Markdown shape the
// existing docx/pdf renderers already expect (first section forced to H1 —
// extractTitle() in docxRenderer.js pulls that out as the document title —
// remaining sections as H2). This is the only place a References section
// gets appended; docxRenderer.js's Table of Contents is unconditional
// already (not gated by any flag here), so no TOC logic is needed on this
// side.
// The system prompts ask the model never to use em dashes, but that's a
// preference, not a guarantee — this is the hardcoded backstop so one
// never reaches the exported document regardless of what the model does.
// Em dashes with surrounding spaces read as a clause break, so they become
// a comma; a bare word—word em dash (no spaces) reads as a tighter joint,
// so it becomes a hyphen instead of introducing an odd "word, word" gap.
function stripEmDashes(text) {
  return text.replace(/\s+—\s+/g, ", ").replace(/—/g, "-");
}

export function renderToMarkdown(draft) {
  const parts = draft.sections.map((section, i) => {
    const prefix = i === 0 ? "#" : "##";
    // Section 0 becomes the cover-page title (see extractTitle() in
    // docxRenderer.js), so it's never numbered — remaining sections get
    // their outline position (1, 2, 3, ...) prefixed onto the heading,
    // since the drafting model isn't reliably asked to number top-level
    // headings itself (only subsection "### x.y" headings are). Skips
    // sections that already arrived pre-numbered rather than double-numbering.
    const alreadyNumbered = /^\d+(\.\d+)*\.?\s/.test(section.heading.trim());
    const heading = i === 0 || alreadyNumbered ? section.heading : `${i}. ${section.heading}`;
    return `${prefix} ${stripEmDashes(heading)}\n\n${stripEmDashes(section.content)}`;
  });

  if (draft.citations.length > 0) {
    // Bullet-list markup (not blank-line-separated paragraphs) so the
    // renderers' existing list handling gives each reference its own
    // hanging-indent bullet point instead of one dense unbroken block.
    const referenceList = draft.citations.map((c) => `- ${stripEmDashes(c.text)}`).join("\n");
    parts.push(`## References\n\n${referenceList}`);
  }

  return parts.join("\n\n");
}
