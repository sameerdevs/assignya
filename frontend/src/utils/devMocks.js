// Fake data for the dev-skip flow (see DevSkipButton.jsx) — lets you click
// through every screen in the generate → outline → draft → review pipeline
// without ever calling the real backend/LLM, so styling/UX work on these
// screens doesn't burn API credits. Only ever wired up behind
// import.meta.env.DEV, so none of this ships in a production build.

export const MOCK_TASK_BRIEF =
  "Write a report analyzing the impact of remote work on employee productivity in the technology " +
  "sector, drawing on at least three peer-reviewed sources and covering both benefits and drawbacks.";

export const MOCK_OUTLINE_FIELDS = {
  assignmentType: "Report",
  wordCount: "1200-2000 words",
  citationStyle: "APA",
  academicLevel: "Undergraduate",
  topic: "Remote work and productivity in tech",
};

function section(number, heading, subsections = []) {
  return { number, heading, subsections: subsections.map(([n, h]) => ({ number: n, heading: h })) };
}

export const MOCK_OUTLINES = [
  {
    summary: "A straightforward chronological structure: context, findings, then implications.",
    sections: [
      section("1", "Introduction", [
        ["1.1", "Background on remote work adoption"],
        ["1.2", "Purpose and scope of this report"],
      ]),
      section("2", "Productivity Benefits", [
        ["2.1", "Reduced commute and flexible scheduling"],
        ["2.2", "Fewer office interruptions"],
      ]),
      section("3", "Productivity Drawbacks", [
        ["3.1", "Communication and collaboration friction"],
        ["3.2", "Isolation and burnout risk"],
      ]),
      section("4", "Recommendations"),
      section("5", "Conclusion"),
    ],
  },
  {
    summary: "Organized around competing theoretical frameworks rather than a simple pro/con split.",
    sections: [
      section("1", "Introduction"),
      section("2", "Theoretical Framing", [
        ["2.1", "Autonomy and self-determination theory"],
        ["2.2", "Communication-cost theory"],
      ]),
      section("3", "Evidence From the Technology Sector", [
        ["3.1", "Quantitative productivity studies"],
        ["3.2", "Qualitative employee experience findings"],
      ]),
      section("4", "Synthesis and Tensions"),
      section("5", "Conclusion"),
    ],
  },
  {
    summary: "A stakeholder-focused structure comparing employee, manager, and organizational perspectives.",
    sections: [
      section("1", "Introduction"),
      section("2", "Employee Perspective", [["2.1", "Autonomy"], ["2.2", "Wellbeing"]]),
      section("3", "Managerial Perspective", [["3.1", "Oversight challenges"], ["3.2", "Output measurement"]]),
      section("4", "Organizational Perspective", [["4.1", "Cost implications"], ["4.2", "Talent retention"]]),
      section("5", "Conclusion"),
    ],
  },
];

export const MOCK_RECOMMENDED_INDEX = 1;
export const MOCK_RECOMMENDED_REASON =
  "Best balance of structure and depth for a 1200-2000 word report at this academic level.";

export function buildMockJobPayload() {
  return {
    title: "Remote Work Productivity Report",
    taskBrief: MOCK_TASK_BRIEF,
    outputFormat: "docx",
    toneValue: "4",
    subject: "Business",
    assignmentType: "Report",
    citationStyle: "APA",
    academicLevel: "Undergraduate",
    targetWordCountMin: 1200,
    targetWordCountMax: 2000,
  };
}

const PROGRESS_STAGE_SEQUENCE = ["starting", "gathering_sources", "writing_draft", "checking_quality", "humanizing", "finalizing"];

export function mockProgressStageForPercent(percent) {
  const idx = Math.min(PROGRESS_STAGE_SEQUENCE.length - 1, Math.floor((percent / 100) * PROGRESS_STAGE_SEQUENCE.length));
  return PROGRESS_STAGE_SEQUENCE[idx];
}

export function buildMockJobInProgress({ jobPayload, outline, percent = 0 }) {
  return {
    id: "dev-mock",
    title: jobPayload?.title,
    subject: jobPayload?.subject,
    task_brief: jobPayload?.taskBrief,
    tone_value: Number(jobPayload?.toneValue) || 4,
    output_format: jobPayload?.outputFormat || "docx",
    status: "running",
    progress_percent: percent,
    progress_stage: mockProgressStageForPercent(percent),
    manual_overrides: { selected_outline: outline },
    formatting_spec: { target_word_count: jobPayload?.targetWordCountMax || 1500 },
    created_at: new Date().toISOString(),
  };
}

const MOCK_DRAFT_CONTENT = `Introduction

Remote work has moved from a marginal accommodation to a default mode of employment across much of the technology sector. This report examines its effect on employee productivity, drawing on recent peer-reviewed research to weigh the benefits of flexible, location-independent work against its costs in coordination and wellbeing.

Productivity Benefits

Employees working remotely consistently report fewer interruptions and reclaim commute time for focused work. Flexible scheduling also allows individuals to align demanding tasks with their personal peak-focus hours rather than a fixed office schedule.

Productivity Drawbacks

Distributed teams face higher coordination costs: synchronous decisions take longer, and informal knowledge-sharing that happens naturally in an office is harder to replicate. Several studies also link sustained remote work to increased isolation and burnout risk without deliberate intervention.

Recommendations

Organizations should adopt hybrid models with clear synchronous-collaboration windows, invest in asynchronous documentation practices, and monitor employee wellbeing proactively rather than relying on output metrics alone.

Conclusion

Remote work's net effect on productivity is neither uniformly positive nor negative: it depends heavily on how deliberately an organization manages coordination and employee wellbeing alongside the flexibility it offers.`;

export function buildMockJobCompleted({ jobPayload, outline }) {
  return {
    id: "dev-mock",
    title: jobPayload?.title,
    subject: jobPayload?.subject,
    task_brief: jobPayload?.taskBrief,
    tone_value: Number(jobPayload?.toneValue) || 4,
    output_format: jobPayload?.outputFormat || "docx",
    status: "awaiting_review",
    progress_percent: 100,
    progress_stage: "done",
    draft_content: MOCK_DRAFT_CONTENT,
    manual_overrides: { selected_outline: outline },
    formatting_spec: {
      font_family: "Times New Roman",
      font_size_pt: 12,
      line_spacing: "Double",
      margin_inches: 1,
      target_word_count: jobPayload?.targetWordCountMax || 1500,
    },
    created_at: new Date().toISOString(),
  };
}
