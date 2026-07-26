import { Fragment } from "react";
import { Link } from "react-router-dom";
import PublicLayout from "../components/PublicLayout.jsx";
import Reveal from "../components/Reveal.jsx";
import {
  ArrowRightIcon,
  CheckIcon,
  ChevronDownIcon,
  CompassIcon,
  DocumentPenIcon,
  EditIcon,
  GraduationCapIcon,
  HeartHandIcon,
  LayersIcon,
  ShieldIcon,
  SparkleIcon,
  TargetIcon,
  UsersIcon,
} from "../components/icons.jsx";

const STEPS = [
  {
    icon: EditIcon,
    title: "Describe your assignment",
    body: "Paste the brief, pick your subject and assignment type, and set formatting preferences — citation style, length, font, and more.",
  },
  {
    icon: CompassIcon,
    title: "Pick a structure",
    body: "We propose three outline options first. Choose the one closest to what you want before any prose gets written.",
  },
  {
    icon: DocumentPenIcon,
    title: "Review and export",
    body: "Get a full first draft matched to your writing style. Edit it, ask for section rewrites, then export to Word or PDF.",
  },
];

const PILLARS = [
  { icon: TargetIcon, title: "Built for real deadlines", body: "Designed around the actual crunch of a due date, not a hypothetical writing workflow." },
  { icon: ShieldIcon, title: "Transparent by default", body: "Every export carries a built-in AI-disclosure marker. Nothing pretends to be unaided work." },
  { icon: UsersIcon, title: "Reviewed by you, always", body: "A draft only ever ships after you've read, edited, and approved it — never a one-click submission." },
  { icon: GraduationCapIcon, title: "A drafting aid, not a shortcut", body: "The goal is a stronger starting point for your own work, not a replacement for it." },
];

const FEATURES = [
  { icon: EditIcon, title: "You review everything", body: "Nothing exports until you explicitly approve it. Edit directly or ask for section rewrites." },
  { icon: SparkleIcon, title: "Matched to your voice", body: "Learns your sentence length, vocabulary, and tone from a writing sample — not generic AI phrasing." },
  { icon: ShieldIcon, title: "Transparent by default", body: "Every export is marked as AI-assisted, consistent with EU AI Act Article 50(2) disclosure requirements." },
  { icon: LayersIcon, title: "Tables & charts, if you want them", body: "Opt into AI-placed tables and charts where they genuinely help — never forced in, always capped." },
  { icon: CompassIcon, title: "Structure before prose", body: "Approve an outline first, so a wrong direction is cheap to fix instead of a full rewrite." },
  { icon: HeartHandIcon, title: "Built with students in mind", body: "Every design decision is checked against one question: does this actually help under deadline pressure?" },
];

// Placeholder tiers — swap in real pricing once it's decided; the
// section id (#pricing) and layout stay the same either way.
const PRICING_TIERS = [
  {
    name: "Starter",
    price: "TBD",
    tagline: "For a single assignment.",
    features: ["1 document export", "Style-matched drafts", "Word & PDF export"],
  },
  {
    name: "Student",
    price: "TBD",
    tagline: "For a full semester.",
    features: ["Unlimited generations", "Priority generation queue", "Tables & charts support"],
    highlighted: true,
  },
  {
    name: "Cohort",
    price: "TBD",
    tagline: "For study groups.",
    features: ["Everything in Student", "Shared style profiles", "Priority support"],
  },
];

const FAQ = [
  {
    q: "Is this cheating?",
    a: "Assignya is a drafting aid, not a submission generator. Every export carries a built-in AI-disclosure marker, and you're expected to review, edit, and fact-check before submitting anything — the same way you would with a tutor's notes or a grammar checker. You're responsible for following your institution's academic integrity policy.",
  },
  {
    q: "What if I don't like the draft?",
    a: "You can ask for a full regeneration with an adjusted tone, or rewrite individual sections with specific instructions — you're not stuck with the first result.",
  },
  {
    q: "What file formats can I export?",
    a: "Word (.docx) and PDF, both formatted to your specified font, spacing, margins, and citation style.",
  },
  {
    q: "Is my data safe?",
    a: "Passwords are hashed, never stored in plain text, and payment details are handled directly by Stripe — we never see or store your card details. See our Privacy Policy for the full breakdown.",
  },
  {
    q: "Can I cancel anytime?",
    a: "Yes — manage or cancel your plan anytime from your account settings.",
  },
  {
    q: "Which subjects does it support?",
    a: "Essays, reports, case studies, literature reviews, lab reports, research proposals, and more, across most academic subjects and levels.",
  },
];

// A short decorative rule between major sections — explicit visual
// segmentation (as opposed to relying on alternating background tints
// alone) so the page reads as distinct chapters, not one continuous scroll.
function SectionDivider() {
  return (
    <div className="section-divider" aria-hidden="true">
      <span className="section-divider-line" />
      <span className="section-divider-dot" />
      <span className="section-divider-line" />
    </div>
  );
}

export default function Landing() {
  return (
    <PublicLayout>
      <section className="landing-hero">
        <div className="landing-hero-glow" aria-hidden="true" />
        <div className="landing-hero-grid">
          <div>
            <span className="landing-eyebrow">
              <SparkleIcon /> AI-assisted academic drafting
            </span>
            <h1>
              A first draft that already sounds like <em>you</em> wrote it.
            </h1>
            <p className="landing-hero-lede">
              Assignya turns your assignment brief into a structured, formatted first draft in
              minutes &mdash; matched to your own writing style, built from an outline you
              approve, and always reviewed by you before anything gets exported.
            </p>
            <div className="landing-hero-actions">
              <Link to="/signup" className="btn btn-primary btn-lg">
                Get started
              </Link>
              <a href="#how-it-works" className="btn btn-ghost btn-lg">
                See how it works
              </a>
            </div>
          </div>

          <div className="hero-mockup-wrap">
            <div className="hero-mockup" aria-hidden="true">
              <div className="hero-mockup-header">
                <span className="hero-mockup-dot" />
                <span className="hero-mockup-dot" />
                <span className="hero-mockup-dot" />
                <span className="hero-mockup-title" />
              </div>
              <div className="hero-mockup-line" style={{ width: "92%" }} />
              <div className="hero-mockup-line" style={{ width: "78%" }} />
              <div className="hero-mockup-line" style={{ width: "85%" }} />
              <div className="hero-mockup-line" style={{ width: "60%" }} />
              <div className="hero-mockup-line" style={{ width: "88%", marginTop: 20 }} />
              <div className="hero-mockup-line" style={{ width: "70%" }} />
              <div className="hero-mockup-line" style={{ width: "80%" }} />
            </div>
            <span className="hero-mockup-badge hero-mockup-badge-check">
              <CheckIcon /> Draft ready
            </span>
            <span className="hero-mockup-badge hero-mockup-badge-ai">
              <SparkleIcon /> Matched to your style
            </span>
          </div>
        </div>
      </section>

      <SectionDivider />

      <section className="landing-section" id="how-it-works">
        <Reveal as="div" className="landing-section-inner centered">
          <span className="landing-label">How it works</span>
          <h2>Three steps, always with you in control.</h2>
        </Reveal>
        <div className="landing-section-inner">
          <div className="landing-flowchart">
            {STEPS.map((step, i) => (
              <Fragment key={step.title}>
                <Reveal as="div" delay={i * 140} className="landing-flow-step">
                  <span className="landing-flow-icon">
                    <step.icon />
                  </span>
                  <span className="landing-flow-num">{`0${i + 1}`}</span>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                </Reveal>
                {i < STEPS.length - 1 && (
                  <span className="landing-flow-arrow" aria-hidden="true">
                    <ArrowRightIcon />
                  </span>
                )}
              </Fragment>
            ))}
          </div>
        </div>
      </section>

      <SectionDivider />

      <section className="landing-section landing-section-about" id="about">
        <div className="landing-section-inner landing-about-grid">
          <Reveal as="div">
            <span className="landing-label">
              <GraduationCapIcon width={16} height={16} /> About Assignya
            </span>
            <h2 style={{ textAlign: "left" }}>Not a shortcut. A starting point.</h2>
            <div className="landing-about-copy">
              <p>
                Assignya exists because the hardest part of most assignments isn't the thinking
                &mdash; it's turning that thinking into a structured first draft under deadline
                pressure. A blank page is the biggest obstacle between a student and a good grade,
                more often than the actual material is.
              </p>
              <p>
                So we built a tool that does the part machines are actually good at &mdash;
                turning a brief and an approved outline into a well-formatted, style-matched
                draft &mdash; and leaves the part that matters most, judgment, editing, and final
                responsibility, with the student. Every draft is a starting point you review and
                make your own, not a finished submission.
              </p>
            </div>
          </Reveal>
          <div className="landing-about-pillars">
            {PILLARS.map((p, i) => (
              <Reveal as="div" delay={i * 100} className="landing-about-pillar" key={p.title}>
                <span className="landing-about-pillar-icon">
                  <p.icon />
                </span>
                <h4>{p.title}</h4>
                <p>{p.body}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <SectionDivider />

      <section className="landing-section">
        <Reveal as="div" className="landing-section-inner centered">
          <span className="landing-label">Built for real academic work</span>
          <h2>What you actually get</h2>
        </Reveal>
        <div className="landing-section-inner">
          <div className="landing-features">
            {FEATURES.map((f, i) => (
              <Reveal as="div" delay={(i % 3) * 100} className="landing-feature" key={f.title}>
                <span className="landing-feature-icon">
                  <f.icon />
                </span>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <SectionDivider />

      <section className="landing-section landing-section-dark" id="pricing">
        <Reveal as="div" className="landing-section-inner centered">
          <span className="landing-label">Pricing</span>
          <h2>Simple pricing, coming soon.</h2>
          <p className="landing-section-lede">Final pricing is being finalized &mdash; here's the shape of it.</p>
        </Reveal>
        <Reveal as="div" delay={100} className="landing-section-inner">
          <div className="landing-pricing">
            {PRICING_TIERS.map((tier) => (
              <div
                key={tier.name}
                className={`card card-padded landing-pricing-card ${tier.highlighted ? "highlighted" : ""}`}
              >
                {tier.highlighted && <span className="landing-pricing-badge">Most popular</span>}
                <h3>{tier.name}</h3>
                <p className="landing-pricing-tagline">{tier.tagline}</p>
                <div className="landing-pricing-price">{tier.price}</div>
                <ul>
                  {tier.features.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
                <Link to="/signup" className={`btn ${tier.highlighted ? "btn-primary" : "btn-ghost"} btn-block`}>
                  Sign up
                </Link>
              </div>
            ))}
          </div>
        </Reveal>
      </section>

      <SectionDivider />

      <section className="landing-section">
        <Reveal as="div" className="landing-section-inner centered">
          <span className="landing-label">FAQ</span>
          <h2>Questions students actually ask</h2>
        </Reveal>
        <Reveal as="div" delay={100} className="landing-faq">
          {FAQ.map((item) => (
            <details className="landing-faq-item" key={item.q}>
              <summary>
                {item.q}
                <ChevronDownIcon />
              </summary>
              <p>{item.a}</p>
            </details>
          ))}
        </Reveal>
      </section>

      <section className="landing-cta">
        <Reveal as="div" className="landing-cta-inner">
          <h2>Ready to start your next draft?</h2>
          <Link to="/signup" className="btn btn-primary btn-lg">
            Create your account
          </Link>
        </Reveal>
      </section>
    </PublicLayout>
  );
}
