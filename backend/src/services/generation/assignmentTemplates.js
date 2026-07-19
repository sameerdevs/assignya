// Structural scaffolding per assignment type. `expectedSections` bounds what
// validate.js checks the section count against; `sectionScaffold` and
// `promptFragment` steer generate.js's prompt — different assignment types
// genuinely need different shapes, not just a shared essay skeleton with a
// different word count.
const DEFAULT_TEMPLATE = {
  expectedSections: { min: 3, max: 8 },
  sectionScaffold: ["Introduction", "Body sections developing the topic", "Conclusion"],
  promptFragment:
    "Use a sensible general-purpose academic structure: an opening section that frames the topic, several body sections that each develop one idea in depth, and a closing section that synthesizes the discussion.",
};

export const ASSIGNMENT_TEMPLATES = {
  Essay: {
    expectedSections: { min: 4, max: 7 },
    sectionScaffold: ["Introduction", "Body sections developing the thesis (2-4)", "Conclusion"],
    promptFragment:
      "Structure as a classic argumentative/expository essay: an introduction that states a clear thesis, several body sections that each develop one supporting point in depth with evidence and reasoning, and a conclusion that synthesizes the argument rather than merely restating it.",
  },
  Report: {
    expectedSections: { min: 5, max: 9 },
    sectionScaffold: ["Executive Summary", "Introduction", "Findings/Body sections", "Recommendations", "Conclusion"],
    promptFragment:
      "Structure as a formal report: a brief executive summary, an introduction establishing scope and purpose, several findings/body sections organized by theme, a recommendations section, and a conclusion.",
  },
  "Case Study": {
    expectedSections: { min: 5, max: 8 },
    sectionScaffold: ["Background", "Problem/Issue Identification", "Analysis", "Recommendations", "Conclusion"],
    promptFragment:
      "Structure as a case study: background/context on the situation, clear identification of the core problem or issue, an analysis section applying relevant frameworks or reasoning, concrete recommendations, and a brief conclusion.",
  },
  "Literature Review": {
    expectedSections: { min: 5, max: 9 },
    sectionScaffold: ["Introduction", "Thematic/chronological review sections", "Synthesis", "Gaps and Future Directions", "Conclusion"],
    promptFragment:
      "Structure as a literature review organized thematically or chronologically around existing sources and findings, not as an original argument — group related work together, then synthesize patterns, agreements, and gaps across it before concluding.",
  },
  "Reflection Paper": {
    expectedSections: { min: 2, max: 4 },
    sectionScaffold: ["Opening reflection", "Development of insight", "Implications going forward"],
    promptFragment:
      "Use a looser, first-person narrative structure rather than a rigid formal outline — a reflection paper reads as connected personal narrative and insight, with far fewer and shorter sections than a report or essay.",
  },
  "Lab Report": {
    expectedSections: { min: 5, max: 7 },
    sectionScaffold: ["Objective", "Methods", "Results", "Discussion", "Conclusion"],
    promptFragment:
      "Structure as a scientific lab report: a stated objective/hypothesis, a methods section describing procedure, a results section presenting findings objectively, a discussion interpreting them, and a conclusion.",
  },
  "Research Proposal": {
    expectedSections: { min: 5, max: 7 },
    sectionScaffold: ["Background / Problem Statement", "Literature Review", "Methodology", "Expected Outcomes", "Limitations"],
    promptFragment:
      "Structure as a research proposal: background and problem statement, a brief literature review situating the proposed work, a methodology section describing the proposed approach, expected outcomes, and limitations — this is a plan for future work, not a report of completed findings.",
  },
  "Presentation Outline": {
    expectedSections: { min: 3, max: 6 },
    sectionScaffold: ["Opening/Hook", "Key points (one per section)", "Closing/Call to action"],
    promptFragment:
      "Structure as a presentation outline: short, punchy sections representing slides or talking points rather than dense academic prose — each section should read like presenter notes, not a full essay paragraph.",
  },
  Other: DEFAULT_TEMPLATE,
};

export function getAssignmentTemplate(assignmentType) {
  return ASSIGNMENT_TEMPLATES[assignmentType] || DEFAULT_TEMPLATE;
}
