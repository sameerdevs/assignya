import { Fragment, useState } from "react";
import { Link } from "react-router-dom";
import Seo from "../components/Seo.jsx";
import PublicLayout from "../components/PublicLayout.jsx";
import Reveal from "../components/Reveal.jsx";
import ContactForm from "../components/ContactForm.jsx";
import NewsletterForm from "../components/NewsletterForm.jsx";
import Testimonials from "../components/Testimonials.jsx";
import {
  ArrowRightIcon,
  CheckIcon,
  ClockIcon,
  CompassIcon,
  DocumentPenIcon,
  EditIcon,
  GlobeIcon,
  GraduationCapIcon,
  ShieldIcon,
  SparkleIcon,
  TargetIcon,
  UsersIcon,
} from "../components/icons.jsx";
import { LANGUAGE_OPTIONS } from "../constants/languages.js";

const STEPS = [
  {
    icon: EditIcon,
    title: "Describe Your Assignment",
    body: "Paste the task requirements, pick your subject and assignment type, and set formatting preferences: citation style, length, font, and more.",
  },
  {
    icon: CompassIcon,
    title: "Pick a Structure",
    body: "We propose three outline options first. Choose the one closest to what you want before any writing gets done.",
  },
  {
    icon: DocumentPenIcon,
    title: "Review and Export",
    body: "Get a full first draft matched to your writing style. Edit it, ask for section rewrites, then export to Word or PDF.",
  },
];

const PILLARS = [
  { icon: TargetIcon, title: "Built for Real Deadlines", body: "When time is running out, Assignya delivers a polished first draft in minutes, not hours." },
  { icon: ShieldIcon, title: "Smart Source Integration", body: "Relevant academic sources are incorporated into your draft, complete with properly formatted citations." },
  { icon: UsersIcon, title: "You're Always in Control", body: "Review, edit, and approve every draft before exporting. Nothing is final until you say it is." },
  { icon: GraduationCapIcon, title: "Understands Your Requirements", body: "Every draft is generated around your assignment instructions, formatting requirements, and expectations." },
];

// Short, well-established translations only — decorative preview text, not
// a claim about full document translation quality.
const LANGUAGE_PREVIEWS = [
  { name: "English", heading: "Climate Change and Global Policy", section: "Abstract" },
  { name: "Spanish", heading: "Cambio Climático y Política Global", section: "Resumen" },
  { name: "French", heading: "Changement Climatique et Politique Mondiale", section: "Résumé" },
  { name: "German", heading: "Klimawandel und Globale Politik", section: "Zusammenfassung" },
  { name: "Arabic", heading: "تغير المناخ والسياسة العالمية", section: "الملخص", rtl: true },
  { name: "Japanese", heading: "気候変動と国際政策", section: "要旨" },
];

const PREVIEWED_LANGUAGE_NAMES = new Set(LANGUAGE_PREVIEWS.map((l) => l.name));
const MORE_LANGUAGES = LANGUAGE_OPTIONS.filter((name) => !PREVIEWED_LANGUAGE_NAMES.has(name));

const BENEFITS = [
  {
    title: "Save Hours, Not Minutes",
    body: "Go from assignment brief to a polished first draft in minutes, even when the deadline is close.",
  },
  {
    title: "Sounds Like You",
    body: "Every draft reflects your writing style, vocabulary, and tone for a natural result.",
  },
  {
    title: "Understands Your Requirements",
    body: "Your assignment instructions guide every section, structure, and formatting decision.",
  },
  {
    title: "Ready to Submit",
    body: "Generate polished drafts that are ready for your final review instead of starting from scratch.",
  },
  {
    title: "Real Citations Only",
    body: "Every source is traceable, properly cited, and included where it belongs.",
  },
  {
    title: "Export-Ready Formatting",
    body: "Word or PDF, already set to your font, spacing, margins, and citation style, no cleanup needed.",
  },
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

const CONTACT_BENEFITS = [
  { icon: ClockIcon, title: "Quick Responses", body: "Most emails receive a reply within one business day." },
  { icon: UsersIcon, title: "Talk to the Team", body: "Every message is read by someone from the Assignya team." },
  { icon: ShieldIcon, title: "Email Us Directly", body: "Reach us anytime at info@assignya.com." },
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
  const [activeLanguage, setActiveLanguage] = useState(0);
  const preview = LANGUAGE_PREVIEWS[activeLanguage];

  return (
    <>
      <Seo
        title="Assignya - AI-Assisted Academic Draft Assistant for Students"
        description="Turn your assignment brief into a structured, style-matched first draft in minutes. Pick an outline, review every section, then export to Word or PDF."
        path="/"
      />
      <PublicLayout>
      <section className="landing-hero">
        <div className="landing-hero-glow" aria-hidden="true" />
        <div className="landing-hero-grid">
          <div>
            <span className="landing-eyebrow">
              <SparkleIcon />
              <span className="landing-eyebrow-text">Turn deadlines into done.</span>
            </span>
            <h1>
              A first draft that already sounds like <em>you</em> wrote it.
            </h1>
            <p className="landing-hero-lede">
              Assignya turns your assignment brief into a structured, formatted first draft in
              minutes, matched to your own writing style, built from an outline you
              approve, and always reviewed by you before anything gets exported.
            </p>
            <p className="landing-hero-deadline-note">
              <span className="landing-hero-deadline-note-icon">&#9203;</span> Your deadline
              won&rsquo;t wait. Neither does Assignya.
            </p>
            <div className="landing-hero-actions">
              <Link to="/signup" className="btn btn-primary btn-lg">
                Get Started
              </Link>
              <a href="#how-it-works" className="btn btn-ghost btn-lg">
                See How It Works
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
              <CheckIcon /> Draft Ready
            </span>
            <span className="hero-mockup-badge hero-mockup-badge-ai">
              <SparkleIcon /> Matched to Your Style
            </span>
          </div>
        </div>
      </section>

      <SectionDivider />

      <section className="landing-section" id="how-it-works">
        <Reveal as="div" className="landing-section-inner centered">
          <span className="landing-label">How It Works</span>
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
            <h2 style={{ textAlign: "left" }}>Built for deadlines. Designed for students.</h2>
            <div className="landing-about-copy">
              <p>
                Assignya produces a polished, structured first draft that's designed to be
                submission-ready after your review. Instead of spending hours researching,
                structuring, formatting, and writing, you'll have a professionally organized draft
                in minutes.
              </p>
            </div>
          </Reveal>
          <div className="landing-about-pillars">
            {PILLARS.map((p, i) => (
              <Reveal as="div" delay={i * 100} className="landing-about-pillar" key={p.title}>
                <span className="landing-about-pillar-icon">
                  <p.icon />
                </span>
                <h3>{p.title}</h3>
                <p>{p.body}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <SectionDivider />

      <section className="landing-section landing-section-alt">
        <div className="landing-section-inner landing-languages-grid">
          <Reveal as="div">
            <span className="landing-label">
              <GlobeIcon width={16} height={16} /> Multiple Languages
            </span>
            <h2>Write in Your Preferred Language</h2>
            <p className="landing-section-lede landing-languages-lede">
              Produce professionally structured academic documents in your preferred language
              while maintaining consistent formatting, citations, and writing quality.
            </p>
            <p className="landing-section-lede landing-languages-lede">
              New languages are added regularly. If yours isn&rsquo;t available yet, let us know
              and we&rsquo;ll prioritize it.
            </p>
          </Reveal>

          <Reveal as="div" delay={100} className="landing-languages-demo">
            <div className="landing-languages-chips">
              {LANGUAGE_PREVIEWS.map((lang, i) => (
                <button
                  type="button"
                  key={lang.name}
                  className={`landing-language-chip ${i === activeLanguage ? "active" : ""}`}
                  onMouseEnter={() => setActiveLanguage(i)}
                  onFocus={() => setActiveLanguage(i)}
                >
                  {lang.name}
                  <ArrowRightIcon width={14} height={14} />
                </button>
              ))}
              <span className="landing-language-more" title={MORE_LANGUAGES.join(", ")}>
                + {MORE_LANGUAGES.length} more
              </span>
            </div>
            <div className="landing-languages-preview" dir={preview.rtl ? "rtl" : "ltr"}>
              <div className="hero-mockup-header">
                <span className="hero-mockup-dot" />
                <span className="hero-mockup-dot" />
                <span className="hero-mockup-dot" />
              </div>
              <span className="landing-languages-preview-section">{preview.section}</span>
              <p className="landing-languages-preview-title">{preview.heading}</p>
              <div className="hero-mockup-line" style={{ width: "92%" }} />
              <div className="hero-mockup-line" style={{ width: "78%" }} />
              <div className="hero-mockup-line" style={{ width: "85%" }} />
              <div className="hero-mockup-line" style={{ width: "60%" }} />
            </div>
          </Reveal>
        </div>
      </section>

      <SectionDivider />

      <section className="landing-section">
        <div className="landing-section-inner landing-benefits-grid">
          <Reveal as="div">
            <div className="landing-benefit-preview" aria-hidden="true">
              <div className="hero-mockup-header">
                <span className="hero-mockup-dot" />
                <span className="hero-mockup-dot" />
                <span className="hero-mockup-dot" />
              </div>
              <span className="landing-benefit-preview-tag">APA &middot; 12pt &middot; Double-spaced</span>
              <div className="hero-mockup-line" style={{ width: "94%" }} />
              <div className="hero-mockup-line" style={{ width: "88%" }} />
              <div className="landing-benefit-preview-citation">
                Smith, J. (2023). <em>Climate policy and global governance</em>. Journal of Policy
                Studies.
              </div>
              <div className="hero-mockup-line" style={{ width: "82%" }} />
              <div className="hero-mockup-line" style={{ width: "70%" }} />
            </div>
          </Reveal>
          <Reveal as="div" delay={100}>
            <span className="landing-label">Benefits</span>
            <h2 style={{ textAlign: "left" }}>Why Students Choose Assignya</h2>
            <div className="landing-benefits">
              {BENEFITS.map((b) => (
                <div className="landing-benefit" key={b.title}>
                  <h3>{b.title}</h3>
                  <p>{b.body}</p>
                </div>
              ))}
            </div>
          </Reveal>
        </div>
      </section>

      <SectionDivider />

      <section className="landing-section landing-section-alt">
        <Reveal as="div" className="landing-section-inner centered">
          <span className="landing-label">Student Stories</span>
          <h2>What Students Are Saying</h2>
        </Reveal>
        <Reveal as="div" delay={100} className="landing-section-inner">
          <Testimonials />
        </Reveal>
      </section>

      <SectionDivider />

      <section className="landing-section landing-section-dark" id="pricing">
        <Reveal as="div" className="landing-section-inner centered">
          <span className="landing-label">Pricing</span>
          <h2>Simple Pricing, Coming Soon.</h2>
          <p className="landing-section-lede">Final pricing is being finalized. Here's the shape of it.</p>
        </Reveal>
        <Reveal as="div" delay={100} className="landing-section-inner">
          <div className="landing-pricing">
            {PRICING_TIERS.map((tier) => (
              <div
                key={tier.name}
                className={`card card-padded landing-pricing-card ${tier.highlighted ? "highlighted" : ""}`}
              >
                {tier.highlighted && <span className="landing-pricing-badge">Most Popular</span>}
                <h3>{tier.name}</h3>
                <p className="landing-pricing-tagline">{tier.tagline}</p>
                <div className="landing-pricing-price">{tier.price}</div>
                <ul>
                  {tier.features.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
                <Link to="/signup" className={`btn ${tier.highlighted ? "btn-primary" : "btn-ghost"} btn-block`}>
                  Sign Up
                </Link>
              </div>
            ))}
          </div>
        </Reveal>
      </section>

      <SectionDivider />

      <section className="landing-section" id="contact">
        <div className="landing-section-inner landing-contact-grid">
          <Reveal as="div" className="landing-contact-info">
            <span className="landing-label">Contact</span>
            <h2 style={{ textAlign: "left" }}>We Are Here to Help</h2>
            <p className="landing-contact-lede">
              Have a question, found a bug, or need help? Send us a message and we&rsquo;ll get back to
              you.
            </p>
            <div className="landing-contact-benefits">
              {CONTACT_BENEFITS.map((b) => (
                <div className="landing-contact-benefit" key={b.title}>
                  <span className="landing-contact-benefit-icon">
                    <b.icon />
                  </span>
                  <div>
                    <h3>{b.title}</h3>
                    <p>{b.body}</p>
                  </div>
                </div>
              ))}
            </div>
          </Reveal>
          <Reveal as="div" delay={120}>
            <ContactForm />
          </Reveal>
        </div>
      </section>

      <section className="landing-cta">
        <Reveal as="div" className="landing-cta-inner">
          <h2>Ready to start your next draft?</h2>
          <Link to="/signup" className="btn btn-primary btn-lg">
            Create Your Account
          </Link>
        </Reveal>
      </section>

      <section className="landing-section landing-section-alt">
        <Reveal as="div" className="landing-section-inner" style={{ textAlign: "center", maxWidth: 560, margin: "0 auto" }}>
          <span className="landing-label">Newsletter</span>
          <h2 style={{ marginBottom: 8 }}>Stay in the Loop</h2>
          <p style={{ marginBottom: 20 }}>
            Be the first to know about new features, and get <strong>exclusive discounts and promotions</strong>{" "}
            sent straight to your inbox. No spam, unsubscribe anytime.
          </p>
          <div style={{ display: "flex", justifyContent: "center" }}>
            <NewsletterForm />
          </div>
        </Reveal>
      </section>
      </PublicLayout>
    </>
  );
}
