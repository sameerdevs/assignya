import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import AppLayout from "../components/AppLayout.jsx";
import Seo from "../components/Seo.jsx";
import OutlinePlanningScreen from "../components/OutlinePlanningScreen.jsx";
import DevSkipButton from "../components/DevSkipButton.jsx";
import FreeLimitModal from "../components/FreeLimitModal.jsx";
import { api } from "../api/client.js";
import { useAuth } from "../context/AuthContext.jsx";
import { taskSummary, friendlyGenerationError } from "../utils/format.js";
import { MOCK_TASK_BRIEF, MOCK_OUTLINES, MOCK_RECOMMENDED_INDEX, MOCK_RECOMMENDED_REASON } from "../utils/devMocks.js";
import { LANGUAGE_OPTIONS } from "../constants/languages.js";

const TONE_LABELS = ["Casual", "Relaxed", "Approachable", "Standard academic", "Formal", "Highly formal", "Technical"];


const TASK_BRIEF_MIN = 100;

const SUBJECT_OPTIONS = [
  "",
  "Business",
  "Computer Science",
  "Literature",
  "History",
  "Law",
  "Psychology",
  "Engineering",
  "Other",
];

const ASSIGNMENT_TYPE_OPTIONS = [
  "",
  "Essay",
  "Report",
  "Case Study",
  "Literature Review",
  "Reflection Paper",
  "Lab Report",
  "Research Proposal",
  "Presentation Outline",
  "Other",
];

// Same page bands for every assignment type now (previously capped lower
// for some types, e.g. Essay topped out at 5-7 pages) — a student who
// genuinely needs a 12-page essay shouldn't be blocked by the type/length
// pairing. The abuse control against an absurd request (someone typing
// 10,000 pages) is meant to live in the account's word-balance/package
// limit at generation time, not in what this dropdown lets you pick — so
// the sanity caps below (MAX_CUSTOM_PAGES/MAX_CUSTOM_WORDS) are just a
// last-resort UI-level bound until that limit is actually enforced.
const WORDS_PER_PAGE = 400;
const LENGTH_PAGE_BANDS = [[1, 2], [3, 5], [5, 7], [7, 10], [10, 12], [12, 15]];
const CUSTOM_PAGES_KEY = "custom";
const MAX_CUSTOM_PAGES = 60;
const MAX_CUSTOM_WORDS = 24000;

function lengthOptionsFor() {
  return [
    { key: "", label: "Let Assignya Determine", wordMin: null, wordMax: null },
    ...LENGTH_PAGE_BANDS.map(([min, max]) => ({
      key: `${min}-${max}`,
      label: `${min}-${max} pages`,
      wordMin: Math.round(min * WORDS_PER_PAGE),
      wordMax: Math.round(max * WORDS_PER_PAGE),
    })),
    { key: CUSTOM_PAGES_KEY, label: "Custom page count...", wordMin: null, wordMax: null },
  ];
}

const NUMBER_OF_SOURCES_OPTIONS = ["", "0", "3", "5", "8+"];
const CITATION_STYLE_OPTIONS = ["", "APA", "MLA", "Chicago", "Harvard", "IEEE"];
const ACADEMIC_LEVEL_OPTIONS = ["", "High school", "Undergraduate", "Graduate", "Doctoral", "Other"];
const FONT_FAMILY_OPTIONS = ["", "Times New Roman", "Arial", "Calibri", "Georgia", "Cambria"];
const FONT_SIZE_OPTIONS = ["", "10", "11", "12", "13", "14"];
const HEADING_FONT_SIZE_OPTIONS = ["", "12", "14", "16", "18", "20", "24"];
const LINE_SPACING_OPTIONS = [
  { value: "", label: "Let Assignya Determine" },
  { value: "single", label: "Single" },
  { value: "1.5", label: "1.5 lines" },
  { value: "double", label: "Double" },
];
// Space after each paragraph, in points — distinct from Line Spacing above
// (which controls spacing *within* a paragraph's own lines).
const PARAGRAPH_SPACING_OPTIONS = [
  { value: "", label: "Let Assignya Determine" },
  { value: "0", label: "0pt" },
  { value: "6", label: "6pt" },
  { value: "8", label: "8pt" },
  { value: "10", label: "10pt" },
  { value: "12", label: "12pt" },
];
const MARGIN_MIN = 0.5;
const MARGIN_MAX = 2;
const MARGIN_STEP = 0.01;
const MARGIN_DEFAULT = "1";
const ALIGNMENT_OPTIONS = [
  { value: "left", label: "Left" },
  { value: "center", label: "Center" },
  { value: "right", label: "Right" },
  { value: "justify", label: "Justify" },
];

const STEPS = [
  { key: 1, label: "Task Details" },
  { key: 2, label: "References" },
  { key: 3, label: "Formatting & Guidelines" },
];

function StepIndicator({ step }) {
  const current = STEPS.find((s) => s.key === step);
  return (
    <div className="step-indicator">
      {STEPS.map((s) => (
        <div
          key={s.key}
          className={`step-indicator-item${step === s.key ? " active" : ""}${step > s.key ? " done" : ""}`}
        >
          <span className="step-indicator-num">{s.key}</span>
          <span className="step-indicator-label">{s.label}</span>
        </div>
      ))}
      <div className="step-indicator-current">
        Step {step} of {STEPS.length}: {current?.label}
      </div>
    </div>
  );
}

export default function Generate() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [step, setStep] = useState(1);
  const [title, setTitle] = useState("");
  const [taskBrief, setTaskBrief] = useState("");
  const [subject, setSubject] = useState("");
  const [subjectOther, setSubjectOther] = useState("");
  const [assignmentType, setAssignmentType] = useState("");
  const [assignmentTypeOther, setAssignmentTypeOther] = useState("");
  const [thesisAngle, setThesisAngle] = useState("");
  // "" (Let Assignya Determine, default) and "search" both allow generation to
  // look up additional real sources via web search when the student's own
  // known sources don't cover the requested count (see backend
  // sourceCitations.js) — functionally identical, "search" just states the
  // choice explicitly. "instructions" turns that off entirely: the draft is
  // built only from what the student provided, never anything found
  // independently.
  const [researchMode, setResearchMode] = useState("");
  const [additionalInstructions, setAdditionalInstructions] = useState("");
  const [outputFormat, setOutputFormat] = useState("docx");
  const [toneValue, setToneValue] = useState(4);
  const [error, setError] = useState(null);

  // Outline-selection step: the AI proposes 3 structural options before any
  // full prose is written, the student picks (or adjusts) one on a separate
  // screen, and only then is the full draft generated against that
  // locked-in structure — catches a bad structure while it's still cheap
  // to redo.
  const [loadingOutlines, setLoadingOutlines] = useState(false);
  const [outlineCompleted, setOutlineCompleted] = useState(false);
  const pendingOutlineNavRef = useRef(null);

  // Structured overrides: explicit, authoritative values that bypass the
  // AI having to infer them from prose guidelines — a dropdown selection
  // can't be misread the way a PDF can.
  const [academicLevel, setAcademicLevel] = useState("");
  const [language, setLanguage] = useState("English");
  // Two mutually exclusive ways to specify length — a page-band dropdown
  // (with a "Custom" option for an exact page count) or a directly typed
  // word count. Never both at once (see the radio toggle in the JSX).
  const [lengthMode, setLengthMode] = useState("pages");
  const [pageLength, setPageLength] = useState("");
  const [customPageCount, setCustomPageCount] = useState("");
  const [customWordCount, setCustomWordCount] = useState("");
  const [citationStyle, setCitationStyle] = useState("");
  // One-time prefill from Account Settings' defaults (see Account.jsx's
  // "Preferences" section) — `user` loads in async after mount, so this
  // can't just be the useState initializer above. Guarded to apply once so
  // it never clobbers a selection the student already made, e.g. if
  // `user` happens to update again later in the session (a profile save
  // elsewhere triggers refreshUser()).
  const appliedDefaultsRef = useRef(false);
  useEffect(() => {
    if (appliedDefaultsRef.current || !user) return;
    appliedDefaultsRef.current = true;
    if (user.default_citation_style) setCitationStyle(user.default_citation_style);
    if (user.default_output_format) setOutputFormat(user.default_output_format);
  }, [user]);

  // Second touchpoint for the same soft reminder as Review.jsx: a Free
  // student who dismissed it after their last generation and came straight
  // back to start another project gets told again, once, on arrival here.
  const [showLimitModal, setShowLimitModal] = useState(false);
  useEffect(() => {
    let cancelled = false;
    api
      .getUsage()
      .then(({ usage }) => {
        if (!cancelled && usage?.planId === "free" && usage.wordsRemaining <= 0) {
          setShowLimitModal(true);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  const [useFootnotes, setUseFootnotes] = useState(false);
  const [numberOfSources, setNumberOfSources] = useState("");
  const [knownSources, setKnownSources] = useState("");
  const [fontFamily, setFontFamily] = useState("");
  const [fontSizePt, setFontSizePt] = useState("");
  const [headingFontSizePt, setHeadingFontSizePt] = useState("");
  const [lineSpacing, setLineSpacing] = useState("");
  const [paragraphSpacingPt, setParagraphSpacingPt] = useState("");
  const [marginInches, setMarginInches] = useState("");
  const [alignment, setAlignment] = useState("left");
  const [pageNumbers, setPageNumbers] = useState(true);
  // Strictly opt-in — unchecked by default. When checked, it only grants
  // the AI permission to use that visual type where it judges it fits;
  // it's never a request to force one in. See generate.js's
  // visualElementsInstruction for the prompt side of this contract.
  const [visualElements, setVisualElements] = useState([]);
  // How many tables, and how many charts, are allowed across the whole
  // document — set independently per type, enforced as a hard cap at
  // export time (see sanitizeVisualBlocks in markdownParser.js), not just
  // a prompt request, so it can't be exceeded regardless of what the model
  // produces.
  const [tablesMax, setTablesMax] = useState(3);
  const [chartsMax, setChartsMax] = useState(3);

  // Cover-page identity fields — pure pass-through, never inferred, just
  // printed on the cover page above the title if filled in (see
  // buildCoverPage in docxRenderer.js). Different institutions worldwide
  // expect different subsets of these, so all are optional.
  const [studentId, setStudentId] = useState("");
  const [courseName, setCourseName] = useState("");
  const [courseCode, setCourseCode] = useState("");
  const [instructorName, setInstructorName] = useState("");
  const [institutionName, setInstitutionName] = useState("");
  const [department, setDepartment] = useState("");

  const toggleVisualElement = (key) => {
    setVisualElements((prev) => (prev.includes(key) ? prev.filter((v) => v !== key) : [...prev, key]));
  };

  const lengthOptions = lengthOptionsFor();

  const handleAssignmentTypeChange = (value) => {
    setAssignmentType(value);
  };

  // "Other" in either dropdown is a request for a free-text value, not a
  // literal field value — resolve to what the student actually typed
  // (falling back to the literal "Other" only if they left it blank)
  // wherever these get sent to the API.
  const resolvedSubject = subject === "Other" ? subjectOther.trim() || "Other" : subject;
  const resolvedAssignmentType =
    assignmentType === "Other" ? assignmentTypeOther.trim() || "Other" : assignmentType;

  // Single source of truth for the {wordMin, wordMax} the job actually gets,
  // across whichever of the three length inputs (band, custom pages, custom
  // words) the student is currently using — every call site below reads
  // through this instead of re-deriving it from pageLength directly.
  const getTargetWordRange = () => {
    if (lengthMode === "words") {
      const words = Math.min(Math.max(Number(customWordCount) || 0, 0), MAX_CUSTOM_WORDS);
      return words > 0 ? { wordMin: words, wordMax: words } : { wordMin: null, wordMax: null };
    }
    if (pageLength === CUSTOM_PAGES_KEY) {
      const pages = Math.min(Math.max(Number(customPageCount) || 0, 0), MAX_CUSTOM_PAGES);
      return pages > 0
        ? { wordMin: Math.round(pages * WORDS_PER_PAGE), wordMax: Math.round(pages * WORDS_PER_PAGE) }
        : { wordMin: null, wordMax: null };
    }
    const selected = lengthOptions.find((o) => o.key === pageLength);
    return { wordMin: selected?.wordMin || null, wordMax: selected?.wordMax || null };
  };

  const validateBrief = () => {
    if (!title.trim()) {
      setError("Project name is required.");
      return null;
    }
    const trimmedBrief = taskBrief.trim();
    if (trimmedBrief.length < TASK_BRIEF_MIN) {
      setError(`Task description must be at least ${TASK_BRIEF_MIN} characters.`);
      return null;
    }
    return trimmedBrief;
  };

  const briefWithInstructions = (trimmedBrief) =>
    additionalInstructions.trim()
      ? `${trimmedBrief}\n\nAdditional instructions from the student: ${additionalInstructions.trim()}`
      : trimmedBrief;

  const buildJobPayload = (trimmedBrief, selectedOutline) => {
    const { wordMin, wordMax } = getTargetWordRange();
    return {
      title,
      taskBrief: briefWithInstructions(trimmedBrief),
      outputFormat,
      toneValue: String(toneValue),
      subject: resolvedSubject || undefined,
      assignmentType: resolvedAssignmentType || undefined,
      thesisAngle: thesisAngle.trim() || undefined,
      researchMode: researchMode || undefined,
      numberOfSources: numberOfSources || undefined,
      knownSources: knownSources.trim() || undefined,
      useFootnotes,
      targetWordCountMin: wordMin || undefined,
      targetWordCountMax: wordMax || undefined,
      citationStyle: citationStyle || undefined,
      academicLevel: academicLevel || undefined,
      language,
      fontFamily: fontFamily || undefined,
      fontSizePt: fontSizePt || undefined,
      headingFontSizePt: headingFontSizePt || undefined,
      lineSpacing: lineSpacing || undefined,
      paragraphSpacingPt: paragraphSpacingPt || undefined,
      marginInches: marginInches || undefined,
      alignment,
      pageNumbers,
      visualElements,
      tablesMax: visualElements.includes("tables") ? tablesMax : undefined,
      chartsMax: visualElements.includes("charts") ? chartsMax : undefined,
      selectedOutline: selectedOutline || undefined,
      studentId: studentId.trim() || undefined,
      courseName: courseName.trim() || undefined,
      courseCode: courseCode.trim() || undefined,
      instructorName: instructorName.trim() || undefined,
      institutionName: institutionName.trim() || undefined,
      department: department.trim() || undefined,
    };
  };

  // Propose 3 structural outlines instead of jumping straight to a full
  // draft — cheap to generate, cheap to redo if the student doesn't like
  // any of them, and it's a checkpoint before the expensive part. Navigates
  // to a dedicated screen for picking one, carrying the outlines plus
  // everything needed to build the eventual job payload via router state.
  // Plain onClick handler, deliberately NOT a <form onSubmit> — this is a
  // multi-step wizard sharing one <form> across all 3 steps purely for
  // layout/field-grouping, and native form submission (via a submit-type
  // button, or the browser's implicit-Enter-key behavior) must never be
  // able to trigger this before the student has actually reached step 3.
  const handleGenerateOutlines = async () => {
    if (step !== 3) return;
    setError(null);
    const trimmedBrief = validateBrief();
    if (!trimmedBrief) return;

    const { wordMin, wordMax } = getTargetWordRange();
    setLoadingOutlines(true);
    setOutlineCompleted(false);
    try {
      const { outlines, recommendedIndex, recommendedReason } = await api.getOutlineOptions({
        taskBrief: briefWithInstructions(trimmedBrief),
        subject: resolvedSubject || undefined,
        assignmentType: resolvedAssignmentType || undefined,
        thesisAngle: thesisAngle.trim() || undefined,
        academicLevel: academicLevel || undefined,
        targetWordCountMin: wordMin || undefined,
        targetWordCountMax: wordMax || undefined,
        language,
      });
      // Held until OutlinePlanningScreen finishes its completion animation
      // (see handleOutlineCompleteNavigate) instead of navigating instantly.
      pendingOutlineNavRef.current = {
        outlines,
        recommendedIndex,
        recommendedReason,
        jobPayload: buildJobPayload(trimmedBrief, null),
      };
      setOutlineCompleted(true);
    } catch (err) {
      const { title, suggestion } = friendlyGenerationError(err.message);
      setError(suggestion ? `${title} ${suggestion}` : title);
      setLoadingOutlines(false);
    }
  };

  const handleOutlineCompleteNavigate = () => {
    const pending = pendingOutlineNavRef.current;
    setLoadingOutlines(false);
    if (pending) navigate("/generate/outline", { state: pending });
  };

  const goNext = () => {
    setError(null);
    if (step === 1 && !validateBrief()) return;
    setStep((s) => Math.min(s + 1, 3));
  };
  const goBack = () => {
    setError(null);
    setStep((s) => Math.max(s - 1, 1));
  };

  // Dev-only: identical UX to handleGenerateOutlines (same OutlinePlanningScreen
  // animation) but never calls api.getOutlineOptions — no LLM call, no cost.
  const handleDevSkip = () => {
    if (step < 3) {
      if (!taskBrief.trim()) setTaskBrief(MOCK_TASK_BRIEF);
      setStep((s) => Math.min(s + 1, 3));
      return;
    }
    setError(null);
    setLoadingOutlines(true);
    setOutlineCompleted(false);
    const trimmedBrief = taskBrief.trim() || MOCK_TASK_BRIEF;
    pendingOutlineNavRef.current = {
      outlines: MOCK_OUTLINES,
      recommendedIndex: MOCK_RECOMMENDED_INDEX,
      recommendedReason: MOCK_RECOMMENDED_REASON,
      jobPayload: buildJobPayload(trimmedBrief, null),
    };
    setTimeout(() => setOutlineCompleted(true), 400);
  };

  if (loadingOutlines) {
    const { wordMin, wordMax } = getTargetWordRange();
    const outlineFields = {
      assignmentType: resolvedAssignmentType || "Not specified",
      wordCount: wordMin ? `${wordMin}${wordMax && wordMax !== wordMin ? `-${wordMax}` : ""} words` : "Not specified",
      citationStyle: citationStyle || "Not specified",
      academicLevel: academicLevel || "Not specified",
      topic: thesisAngle.trim() || taskSummary(taskBrief, 60),
    };
    return (
      <AppLayout>
        <div className="page" style={{ maxWidth: 1280 }}>
          <OutlinePlanningScreen
            fields={outlineFields}
            completed={outlineCompleted}
            onCompleteNavigate={handleOutlineCompleteNavigate}
          />
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <Seo noindex path="/generate" />
      {showLimitModal && <FreeLimitModal onDismiss={() => setShowLimitModal(false)} />}
      <div className="page">
        <div className="page-header">
          <div>
            <h1>New Project</h1>
            <p>
              We'll generate a first draft from your task details. You'll review and edit it
              before anything is exported.
            </p>
            <p className="hint" style={{ marginTop: 6 }}>
              Fields marked <span className="required-asterisk">*</span> are required.
            </p>
          </div>
        </div>

        {error && <div className="error-banner">{error}</div>}

        <StepIndicator step={step} />

        <form
          className="card card-padded"
          onSubmit={(e) => e.preventDefault()}
        >
          {step === 1 && (
            <>
              <div className="field">
                <label>
                  Project Name <span className="required-asterisk">*</span>
                </label>
                <input
                  className="input"
                  required
                  placeholder="e.g. ITIL Service Management Report"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
                <span className="hint">
                  Shown on your dashboard and used as the document title on the cover page.
                </span>
              </div>

              <div className="two-col">
                <div className="field">
                  <label>Subject / Field</label>
                  <select className="select" value={subject} onChange={(e) => setSubject(e.target.value)}>
                    {SUBJECT_OPTIONS.map((v) => (
                      <option key={v} value={v}>
                        {v || "Let Assignya Determine"}
                      </option>
                    ))}
                  </select>
                  {subject === "Other" && (
                    <input
                      className="input"
                      placeholder="e.g. Environmental Science"
                      value={subjectOther}
                      onChange={(e) => setSubjectOther(e.target.value)}
                      style={{ marginTop: 8 }}
                    />
                  )}
                </div>
                <div className="field">
                  <label>Assignment Type</label>
                  <select
                    className="select"
                    value={assignmentType}
                    onChange={(e) => handleAssignmentTypeChange(e.target.value)}
                  >
                    {ASSIGNMENT_TYPE_OPTIONS.map((v) => (
                      <option key={v} value={v}>
                        {v || "Let Assignya Determine"}
                      </option>
                    ))}
                  </select>
                  {assignmentType === "Other" && (
                    <input
                      className="input"
                      placeholder="e.g. Annotated Bibliography"
                      value={assignmentTypeOther}
                      onChange={(e) => setAssignmentTypeOther(e.target.value)}
                      style={{ marginTop: 8 }}
                    />
                  )}
                </div>
              </div>

              <div className="field">
                <label>
                  Task Description / Question <span className="required-asterisk">*</span>
                </label>
                <textarea
                  className="textarea"
                  required
                  minLength={TASK_BRIEF_MIN}
                  placeholder="Describe what you need: the assignment prompt, the question to answer, the scenario to analyze..."
                  value={taskBrief}
                  onChange={(e) => setTaskBrief(e.target.value)}
                />
                <span className="hint">The more detail you provide, the better your draft.</span>
              </div>

              <div className="field">
                <label>Thesis / Angle</label>
                <input
                  className="input"
                  placeholder="e.g. Argue that remote work increases long-term productivity despite short-term costs"
                  value={thesisAngle}
                  maxLength={150}
                  onChange={(e) => setThesisAngle(e.target.value)}
                />
                <span className="hint">Leave blank and we'll pick a reasonable angle for you.</span>
              </div>

              <div className="field">
                <label>Additional Instructions</label>
                <textarea
                  className="textarea"
                  style={{ minHeight: 70 }}
                  placeholder="e.g. If the brief lists multiple task options, address Task 2 only. Focus on section 3. Assume I have no prior data collected..."
                  value={additionalInstructions}
                  onChange={(e) => setAdditionalInstructions(e.target.value)}
                />
                <span className="hint">
                  If your task presents a choice between multiple options, use this field to tell us
                  which one to address, otherwise the draft will pick one and flag its choice
                  clearly at the top for you to confirm or change during review.
                </span>
              </div>

              <div className="two-col">
                <div className="field">
                  <label>Academic Level</label>
                  <select className="select" value={academicLevel} onChange={(e) => setAcademicLevel(e.target.value)}>
                    {ACADEMIC_LEVEL_OPTIONS.map((v) => (
                      <option key={v} value={v}>
                        {v || "Use account default"}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Language</label>
                  <select className="select" value={language} onChange={(e) => setLanguage(e.target.value)}>
                    {LANGUAGE_OPTIONS.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="two-col">
                <div className="field">
                  <label>Research Mode</label>
                  <select
                    className="select"
                    value={researchMode}
                    onChange={(e) => setResearchMode(e.target.value)}
                  >
                    <option value="">Let Assignya Determine</option>
                    <option value="instructions">Use only my instructions</option>
                    <option value="search">Find additional academic sources</option>
                  </select>
                  <span className="hint">
                    {researchMode === "instructions"
                      ? "The draft is built strictly from what you provide, nothing else is looked up."
                      : researchMode === "search"
                        ? "We'll search for real sources if your known sources don't cover the number requested."
                        : "We'll decide whether extra sources are needed and search for them if so."}
                  </span>
                </div>
                <div className="field">
                  <label>Tone</label>
                  <div className="tone-slider-wrap">
                    <input
                      type="range"
                      min={1}
                      max={7}
                      value={toneValue}
                      onChange={(e) => setToneValue(Number(e.target.value))}
                    />
                    <div className="tone-slider-labels">
                      <span>Casual</span>
                      <span style={{ fontWeight: 600, color: "var(--color-primary)" }}>
                        {TONE_LABELS[toneValue - 1]}
                      </span>
                      <span>Technical</span>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <h4 style={{ marginBottom: 4 }}>References & Sources</h4>
              <p style={{ fontSize: "0.85rem", marginBottom: 16 }}>
                Leave everything here on "Let Assignya Determine" if you don't have a citation
                requirement.
              </p>

              <div className="field">
                <label>Citation Style</label>
                <select className="select" value={citationStyle} onChange={(e) => setCitationStyle(e.target.value)}>
                  {CITATION_STYLE_OPTIONS.map((v) => (
                    <option key={v} value={v}>
                      {v || "Let Assignya Determine"}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Known Sources</label>
                <textarea
                  className="textarea"
                  style={{ minHeight: 70 }}
                  placeholder={"Paste specific sources you want used, one per line, e.g.\nSmith, J. (2022). Article title. Journal Name.\nhttps://example.com/article"}
                  value={knownSources}
                  onChange={(e) => setKnownSources(e.target.value)}
                />
                <span className="hint">
                  Real sources you already have and want cited. If you don't have enough to hit
                  the number below, we'll search for real, currently-accessible sources to fill
                  the gap. We never invent a citation. Leave blank if you don't have a citation
                  requirement.
                </span>
              </div>

              <div className="field">
                <label>Number of Sources to Reference</label>
                <select
                  className="select"
                  value={numberOfSources}
                  onChange={(e) => setNumberOfSources(e.target.value)}
                >
                  {NUMBER_OF_SOURCES_OPTIONS.map((v) => (
                    <option key={v} value={v}>
                      {v || "Let Assignya Determine"}
                    </option>
                  ))}
                </select>
                <span className="hint">
                  Citations will be formatted correctly, but always double-check the search-found
                  sources are still accurate and relevant before submitting.
                </span>
              </div>

              <label
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 8,
                  marginBottom: 18,
                  fontSize: "0.85rem",
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={useFootnotes}
                  onChange={(e) => setUseFootnotes(e.target.checked)}
                  style={{ marginTop: 2 }}
                />
                <span>
                  <strong>Use footnote-style citations</strong>
                  <span className="hint" style={{ display: "block", marginTop: 2 }}>
                    Numbered footnote markers in the text with a Notes list at the end of each
                    section, instead of inline parenthetical citations like (Smith, 2022).
                  </span>
                </span>
              </label>
            </>
          )}

          {step === 3 && (
            <>
              <div className="card-padded" style={{ background: "var(--color-surface-secondary)", borderRadius: "var(--radius-md)", marginBottom: 18 }}>
                <h4 style={{ marginBottom: 4 }}>Cover Page Details</h4>
                <p style={{ fontSize: "0.85rem", marginBottom: 16 }}>
                  Different institutions expect different things on the cover page. Fill in
                  whatever your instructor requires and skip the rest.
                </p>

                <div className="two-col">
                  <div className="field">
                    <label>Institution / University Name</label>
                    <input
                      className="input"
                      placeholder="e.g. University of Toronto"
                      value={institutionName}
                      onChange={(e) => setInstitutionName(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Department / Faculty</label>
                    <input
                      className="input"
                      placeholder="e.g. Faculty of Business"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                    />
                  </div>
                </div>

                <div className="two-col">
                  <div className="field">
                    <label>Course Name</label>
                    <input
                      className="input"
                      placeholder="e.g. Data Structures"
                      value={courseName}
                      onChange={(e) => setCourseName(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Course Code</label>
                    <input
                      className="input"
                      placeholder="e.g. CS301"
                      value={courseCode}
                      onChange={(e) => setCourseCode(e.target.value)}
                    />
                  </div>
                </div>

                <div className="two-col">
                  <div className="field">
                    <label>Instructor / Professor Name</label>
                    <input
                      className="input"
                      placeholder="e.g. Dr. Jane Smith"
                      value={instructorName}
                      onChange={(e) => setInstructorName(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Student ID</label>
                    <input
                      className="input"
                      placeholder="e.g. 20231234"
                      value={studentId}
                      onChange={(e) => setStudentId(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className="card-padded" style={{ background: "var(--color-surface-secondary)", borderRadius: "var(--radius-md)", marginBottom: 18 }}>
                <h4 style={{ marginBottom: 4 }}>Precise Formatting (Recommended)</h4>
                <p style={{ fontSize: "0.85rem", marginBottom: 16 }}>
                  These override anything the AI would otherwise have to guess from your guidelines
                  text: set what you know, leave the rest on "Let Assignya Determine."
                </p>

                <div className="field">
                  <label>Target Length</label>
                  <div style={{ display: "flex", gap: 20, marginBottom: 8 }}>
                    <label style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: "normal" }}>
                      <input
                        type="radio"
                        name="lengthMode"
                        checked={lengthMode === "pages"}
                        onChange={() => setLengthMode("pages")}
                      />
                      By page count
                    </label>
                    <label style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: "normal" }}>
                      <input
                        type="radio"
                        name="lengthMode"
                        checked={lengthMode === "words"}
                        onChange={() => setLengthMode("words")}
                      />
                      By exact word count
                    </label>
                  </div>

                  {lengthMode === "pages" ? (
                    <>
                      <select className="select" value={pageLength} onChange={(e) => setPageLength(e.target.value)}>
                        {lengthOptions.map((o) => (
                          <option key={o.key} value={o.key}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                      {pageLength === CUSTOM_PAGES_KEY && (
                        <input
                          className="input"
                          type="number"
                          min={1}
                          max={MAX_CUSTOM_PAGES}
                          placeholder={`e.g. 20 (up to ${MAX_CUSTOM_PAGES})`}
                          value={customPageCount}
                          onChange={(e) => setCustomPageCount(e.target.value)}
                          style={{ marginTop: 8 }}
                        />
                      )}
                    </>
                  ) : (
                    <input
                      className="input"
                      type="number"
                      min={1}
                      max={MAX_CUSTOM_WORDS}
                      placeholder={`e.g. 2500 (up to ${MAX_CUSTOM_WORDS.toLocaleString()})`}
                      value={customWordCount}
                      onChange={(e) => setCustomWordCount(e.target.value)}
                    />
                  )}
                  <span className="hint">
                    {lengthMode === "pages"
                      ? "Pick a range, or choose Custom to enter an exact page count."
                      : "Type the exact word count you need instead of picking a page range."}
                  </span>
                </div>

                <div className="field">
                  <label>Font Family</label>
                  <select className="select" value={fontFamily} onChange={(e) => setFontFamily(e.target.value)}>
                    {FONT_FAMILY_OPTIONS.map((v) => (
                      <option key={v} value={v}>
                        {v || "Let Assignya Determine"}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="two-col">
                  <div className="field">
                    <label>Font Size (Body Text)</label>
                    <select className="select" value={fontSizePt} onChange={(e) => setFontSizePt(e.target.value)}>
                      {FONT_SIZE_OPTIONS.map((v) => (
                        <option key={v} value={v}>
                          {v ? `${v}pt` : "Let Assignya Determine"}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Font Size (Headings)</label>
                    <select
                      className="select"
                      value={headingFontSizePt}
                      onChange={(e) => setHeadingFontSizePt(e.target.value)}
                    >
                      {HEADING_FONT_SIZE_OPTIONS.map((v) => (
                        <option key={v} value={v}>
                          {v ? `${v}pt` : "Let Assignya Determine"}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="field">
                  <label>Line Spacing</label>
                  <select className="select" value={lineSpacing} onChange={(e) => setLineSpacing(e.target.value)}>
                    {LINE_SPACING_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label>Paragraph Spacing</label>
                  <select
                    className="select"
                    value={paragraphSpacingPt}
                    onChange={(e) => setParagraphSpacingPt(e.target.value)}
                  >
                    {PARAGRAPH_SPACING_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  <span className="hint">Space added after each paragraph.</span>
                </div>

                <div className="field">
                  <label>Margins</label>
                  <div className="tone-slider-wrap">
                    <input
                      type="range"
                      min={MARGIN_MIN}
                      max={MARGIN_MAX}
                      step={MARGIN_STEP}
                      value={marginInches || MARGIN_DEFAULT}
                      onChange={(e) => setMarginInches(Number(e.target.value).toFixed(2))}
                    />
                    <div className="tone-slider-labels">
                      <span>{MARGIN_MIN.toFixed(2)}"</span>
                      <span style={{ fontWeight: 600, color: "var(--color-primary)" }}>
                        {marginInches ? `${Number(marginInches).toFixed(2)}"` : `Let Assignya Determine (${MARGIN_DEFAULT}" shown)`}
                      </span>
                      <span>{MARGIN_MAX.toFixed(2)}"</span>
                    </div>
                  </div>
                  {marginInches && (
                    <button
                      type="button"
                      className="btn-ghost"
                      style={{ padding: "2px 8px", fontSize: "0.8rem", marginTop: 6 }}
                      onClick={() => setMarginInches("")}
                    >
                      Reset to "Let Assignya Determine"
                    </button>
                  )}
                </div>

                <div className="two-col">
                  <div className="field">
                    <label>Text Alignment</label>
                    <select className="select" value={alignment} onChange={(e) => setAlignment(e.target.value)}>
                      {ALIGNMENT_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Page Numbers</label>
                    <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
                      <input
                        type="checkbox"
                        checked={pageNumbers}
                        onChange={(e) => setPageNumbers(e.target.checked)}
                      />
                      <span className="hint" style={{ margin: 0 }}>
                        Include page numbers at the bottom of each page.
                      </span>
                    </label>
                  </div>
                </div>
              </div>

              <div className="card-padded" style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius-md)", marginBottom: 20 }}>
                <label style={{ display: "block", marginBottom: 4 }}>Visual Elements</label>
                <span className="hint" style={{ display: "block", marginBottom: 14 }}>
                  Check any you're comfortable including. The AI will only add them where they genuinely
                  help (a comparison, a numeric trend) and only from the types you check here, never
                  everywhere and never a type you didn't select.
                </span>
                <div className="two-col">
                  <label className="visual-element-option">
                    <input
                      type="checkbox"
                      checked={visualElements.includes("tables")}
                      onChange={() => toggleVisualElement("tables")}
                    />
                    <span>
                      <strong>Tables</strong>
                      <span className="hint" style={{ display: "block", margin: 0 }}>
                        For comparisons or structured data.
                      </span>
                    </span>
                  </label>
                  <label className="visual-element-option">
                    <input
                      type="checkbox"
                      checked={visualElements.includes("charts")}
                      onChange={() => toggleVisualElement("charts")}
                    />
                    <span>
                      <strong>Charts / Graphs</strong>
                      <span className="hint" style={{ display: "block", margin: 0 }}>
                        For numeric trends or breakdowns.
                      </span>
                    </span>
                  </label>
                </div>
                {(visualElements.includes("tables") || visualElements.includes("charts")) && (
                  <div className="two-col" style={{ marginTop: 16 }}>
                    {visualElements.includes("tables") && (
                      <div className="field" style={{ marginBottom: 0 }}>
                        <label>Max Tables</label>
                        <select
                          className="select"
                          value={tablesMax}
                          onChange={(e) => setTablesMax(Number(e.target.value))}
                        >
                          {[1, 2, 3, 4, 5].map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    {visualElements.includes("charts") && (
                      <div className="field" style={{ marginBottom: 0 }}>
                        <label>Max Charts / Graphs</label>
                        <select
                          className="select"
                          value={chartsMax}
                          onChange={(e) => setChartsMax(Number(e.target.value))}
                        >
                          {[1, 2, 3, 4, 5].map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <span className="hint" style={{ gridColumn: "1 / -1" }}>
                      Hard limits, set independently. The AI may use fewer than either max if it doesn't find
                      that many worth including.
                    </span>
                  </div>
                )}
              </div>

              <div className="field">
                <label>Output Format</label>
                <select
                  className="select"
                  value={outputFormat}
                  onChange={(e) => setOutputFormat(e.target.value)}
                >
                  <option value="docx">Word (.docx)</option>
                  <option value="pdf">PDF</option>
                </select>
              </div>
            </>
          )}

          <div className="two-col" style={{ marginTop: 12 }}>
            {step > 1 ? (
              <button type="button" className="btn btn-secondary" onClick={goBack}>
                Back
              </button>
            ) : (
              <span />
            )}
            {step < 3 ? (
              <button type="button" className="btn btn-primary" onClick={goNext}>
                Next
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                disabled={loadingOutlines}
                onClick={handleGenerateOutlines}
              >
                {loadingOutlines ? "Planning outline options..." : "See Outline Options"}
              </button>
            )}
          </div>
        </form>

        <div className="dev-skip-bar">
          <DevSkipButton
            label={step < 3 ? "Dev skip to next step" : "Dev skip to outline options"}
            onClick={handleDevSkip}
          />
        </div>
      </div>
    </AppLayout>
  );
}
