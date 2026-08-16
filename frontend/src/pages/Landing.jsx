import { Fragment, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Seo from "../components/Seo.jsx";
import PublicLayout from "../components/PublicLayout.jsx";
import Reveal from "../components/Reveal.jsx";
import ContactForm from "../components/ContactForm.jsx";
import NewsletterForm from "../components/NewsletterForm.jsx";
import Testimonials from "../components/Testimonials.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { api } from "../api/client.js";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  CompassIcon,
  DocumentPenIcon,
  EditIcon,
  GlobeIcon,
  GraduationCapIcon,
  GraduationCapFilledIcon,
  ShieldIcon,
  SparkleIcon,
  StarIcon,
  TargetIcon,
  UsersIcon,
} from "../components/icons.jsx";
import { LANGUAGE_OPTIONS } from "../constants/languages.js";
import { PLAN_CARDS, PLAN_FEATURE_ROWS } from "../data/plans.js";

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


const CONTACT_BENEFITS = [
  { icon: ClockIcon, title: "Quick Responses", body: "Most emails receive a reply within one business day." },
  { icon: UsersIcon, title: "Talk to the Team", body: "Every message is read by someone from the Assignya team." },
  { icon: ShieldIcon, title: "Email Us Directly", body: "Reach us anytime at info@assignya.com." },
];

export default function Landing() {
  const [activeLanguage, setActiveLanguage] = useState(0);
  const preview = LANGUAGE_PREVIEWS[activeLanguage];
  const { user } = useAuth();
  const navigate = useNavigate();
  const [checkoutPlanId, setCheckoutPlanId] = useState(null);
  const [checkoutError, setCheckoutError] = useState(null);

  // Signed-in visitors picking a paid plan straight from the landing page
  // used to get bounced to /signup, which PublicOnlyRoute then redirects
  // to /dashboard for an already-authenticated user — losing the ?plan=
  // param and the whole point of clicking the card. Send them to Stripe
  // Checkout directly instead. Logged-out visitors are unaffected: they
  // still need to create an account first, so /signup?plan= is unchanged.
  const handlePaidPlanClick = async (planId) => {
    setCheckoutError(null);
    setCheckoutPlanId(planId);
    try {
      const { pending, checkoutUrl } = await api.checkoutPlan(planId, "/plans");
      if (checkoutUrl) {
        window.location.href = checkoutUrl;
        return;
      }
      if (pending) {
        // Already on a paid plan — Stripe applied the change in place with
        // nothing to check out. Usage & Plans reflects it once loaded.
        navigate("/plans");
        return;
      }
      setCheckoutPlanId(null);
    } catch (err) {
      setCheckoutError(err.message || "Couldn't start checkout. Please try again.");
      setCheckoutPlanId(null);
    }
  };

  // Mobile-only swipeable pricing carousel: CSS handles the actual
  // scroll-snap swiping, this just tracks which card is currently centered
  // so the dot indicator below can highlight it. Harmless on desktop, where
  // the cards render as a static grid and the dots are hidden entirely.
  const [activePlan, setActivePlan] = useState(0);
  const pricingTrackRef = useRef(null);
  const pricingCardRefs = useRef([]);

  useEffect(() => {
    const track = pricingTrackRef.current;
    if (!track) return;
    const cards = pricingCardRefs.current.filter(Boolean);
    if (cards.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const mostVisible = entries.reduce((a, b) => (b.intersectionRatio > a.intersectionRatio ? b : a));
        if (mostVisible.intersectionRatio > 0.5) {
          setActivePlan(cards.indexOf(mostVisible.target));
        }
      },
      { root: track, threshold: [0.5, 0.75, 1] }
    );
    cards.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const scrollToPlan = (index) => {
    pricingCardRefs.current[index]?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  };

  return (
    <>
      <Seo
        title="Assignya - AI-Assisted Academic Draft Assistant for Students"
        description="Turn your assignment brief into a structured, style-matched first draft in minutes. Pick an outline, review every section, then export to Word or PDF."
        path="/"
      />
      <PublicLayout>
      <section className="landing-hero">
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
            <div className="hero-demo-gif">
              <video
                src="/assignya-demo.mp4"
                className="hero-demo-video"
                autoPlay
                loop
                muted
                playsInline
                aria-label="Assignya turning an assignment brief into a formatted first draft"
              />
            </div>
          </div>
        </div>
      </section>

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

      <section className="landing-section">
        <div className="landing-section-inner landing-languages-grid">
          <Reveal as="div" className="landing-languages-intro">
            <span className="landing-label">
              <GlobeIcon width={16} height={16} /> Write Your Way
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

          <div className="landing-divider landing-divider-full" aria-hidden="true">
            <span className="landing-divider-dot" />
          </div>

          <Reveal as="div" className="landing-humanizer-blurb">
            <span className="landing-label">Assignya Humanizer&trade;</span>
            <p className="landing-section-lede landing-languages-lede">
              Export your draft as it is, or refine it with Assignya Humanizer&trade;. Our
              proprietary writing engine enhances flow, vocabulary, and sentence structure to
              create more natural, polished academic writing while preserving your original ideas
              and writing style.
            </p>
            <p className="landing-section-lede landing-languages-lede">
              Designed to produce more natural writing that performs well across many widely used
              AI detection tools, including Turnitin, GPTZero, Originality.ai, Copyleaks, ZeroGPT,
              Sapling, and Content at Scale. Continuously refined to keep pace with the latest AI
              detection technologies.
            </p>
          </Reveal>

          <Reveal as="div" delay={100} className="landing-humanizer-preview">
            <div className="card outline-plan-main">
              <div className="outline-plan-icon">
                <GraduationCapFilledIcon width={22} height={22} />
              </div>
              <h4>Humanizing Your Draft</h4>
              <p className="outline-plan-message">
                Running your draft through Assignya Humanizer&trade; to smooth flow and vocabulary
                before export.
              </p>
              <div className="progress-bar-track outline-plan-bar-track">
                <div className="progress-bar-fill" style={{ width: "35%" }} />
              </div>
              <div className="draft-gen-steps">
                <div className="progress-step done">
                  <span className="progress-step-marker">
                    <CheckIcon />
                  </span>
                  <span>Queued</span>
                </div>
                <div className="progress-step active">
                  <span className="progress-step-marker">2</span>
                  <span>Submitting to Assignya Humanizer&trade;</span>
                </div>
                <div className="progress-step">
                  <span className="progress-step-marker">3</span>
                  <span>Rewriting your draft, section by section</span>
                </div>
                <div className="progress-step">
                  <span className="progress-step-marker">4</span>
                  <span>Finalizing your document</span>
                </div>
              </div>
            </div>

            <div className="card outline-plan-card draft-preview-card">
              <h4>Live Draft Preview</h4>
              <div className="draft-preview-sections">
                <div className="draft-preview-section writing">
                  <div className="draft-preview-heading">
                    Contextual Background: The Emergence of AI Pair Programming in Industry
                  </div>
                  <span className="draft-preview-writing">Humanizing...</span>
                </div>
                <div className="draft-preview-section pending">
                  <div className="draft-preview-heading">
                    Problem Definition: Aligning Academic Assessment with Professional Reality
                  </div>
                  <span className="draft-preview-pending">Pending</span>
                </div>
                <div className="draft-preview-section pending">
                  <div className="draft-preview-heading">
                    Framework for Responsible Innovation and AI Literacy
                  </div>
                  <span className="draft-preview-pending">Pending</span>
                </div>
              </div>
              <div className="draft-preview-stats">
                <div className="draft-preview-stat">
                  <div className="draft-preview-stat-value">277</div>
                  <div className="draft-preview-stat-label">Words humanized</div>
                </div>
                <div className="draft-preview-stat">
                  <div className="draft-preview-stat-value">0 / 6</div>
                  <div className="draft-preview-stat-label">Sections completed</div>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="landing-section landing-section-about">
        <Reveal as="div" className="landing-section-inner centered">
          <span className="landing-label">Benefits</span>
          <h2>Why Students Choose Assignya</h2>
        </Reveal>
        <div className="landing-section-inner">
          <div className="landing-benefits">
            {BENEFITS.map((b, i) => (
              <Reveal as="div" delay={(i % 3) * 80} className="landing-benefit" key={b.title}>
                <h3>{b.title}</h3>
                <p>{b.body}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="landing-section">
        <Reveal as="div" className="landing-section-inner centered">
          <span className="landing-label">Student Stories</span>
          <h2>What Students Are Saying</h2>
        </Reveal>
        <Reveal as="div" delay={100} className="landing-section-inner">
          <Testimonials />
        </Reveal>
      </section>

      <section className="landing-section landing-section-dark" id="pricing">
        <Reveal as="div" className="landing-section-inner centered">
          <span className="landing-label">Pricing</span>
          <h2>Simple Pricing, Built for Students.</h2>
          <p className="landing-section-lede">Start free, upgrade whenever your workload does.</p>
        </Reveal>
        <Reveal as="div" delay={100} className="landing-section-inner">
          {checkoutError && (
            <div className="error-banner" style={{ marginBottom: 20 }}>
              {checkoutError}
            </div>
          )}
          <div className="landing-pricing-carousel">
            <button
              type="button"
              className="landing-pricing-edge-nav prev"
              onClick={() => scrollToPlan(Math.max(0, activePlan - 1))}
              disabled={activePlan === 0}
              aria-label="Previous plan"
            >
              <ArrowLeftIcon />
            </button>
            <button
              type="button"
              className="landing-pricing-edge-nav next"
              onClick={() => scrollToPlan(Math.min(PLAN_CARDS.length - 1, activePlan + 1))}
              disabled={activePlan === PLAN_CARDS.length - 1}
              aria-label="Next plan"
            >
              <ChevronRightIcon />
            </button>
            <div className="landing-pricing-cards" ref={pricingTrackRef}>
            {PLAN_CARDS.map((plan, planIndex) => (
              <div
                key={plan.id}
                ref={(el) => (pricingCardRefs.current[planIndex] = el)}
                className={`landing-pricing-card ${plan.highlighted ? "highlighted" : ""}`}
              >
                {plan.highlighted && (
                  <span className="landing-pricing-card-badge">
                    <StarIcon width={12} height={12} /> Most Popular
                  </span>
                )}
                <h3>{plan.name}</h3>
                <p className="landing-pricing-card-tagline">{plan.tagline}</p>
                <div className="landing-pricing-card-price">
                  {plan.priceLabel}
                  <span>/mo</span>
                </div>
                <div className="landing-pricing-card-words">
                  <span className="landing-pricing-card-words-value">{plan.wordsLabel}</span>
                  <span className="landing-pricing-card-words-label">{plan.id === "free" ? "words" : "words/month"}</span>
                </div>
                {user && plan.id !== "free" ? (
                  <button
                    type="button"
                    onClick={() => handlePaidPlanClick(plan.id)}
                    disabled={checkoutPlanId === plan.id}
                    className={`landing-pricing-card-cta ${plan.highlighted ? "highlighted" : ""}`}
                  >
                    {checkoutPlanId === plan.id ? "Redirecting..." : plan.cta}
                  </button>
                ) : (
                  <Link
                    to={plan.id === "free" ? "/signup" : `/signup?plan=${plan.id}`}
                    className={`landing-pricing-card-cta ${plan.highlighted ? "highlighted" : ""}`}
                  >
                    {plan.cta}
                  </Link>
                )}
                <ul className="landing-pricing-card-features">
                  {PLAN_FEATURE_ROWS.map((row) => {
                    const value = row.values[planIndex];
                    const unavailable = value === false || value === "—";
                    return (
                      <li key={row.label} className={unavailable ? "unavailable" : ""}>
                        {unavailable ? (
                          <span className="landing-pricing-card-x">✕</span>
                        ) : (
                          <CheckIcon width={14} height={14} />
                        )}
                        <span>
                          {row.label}
                          {typeof value === "string" && value !== "—" ? `: ${value}` : ""}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <div className="landing-pricing-card-extra">
                  <span>Extra words</span>
                  <span>{plan.extraWordsLabel}</span>
                </div>
              </div>
            ))}
            </div>
          </div>
          <div className="landing-pricing-controls">
            <div className="landing-pricing-dots">
              {PLAN_CARDS.map((plan, i) => (
                <button
                  key={plan.id}
                  type="button"
                  className={`landing-pricing-dot${i === activePlan ? " active" : ""}`}
                  onClick={() => scrollToPlan(i)}
                  aria-label={`Show ${plan.name} plan`}
                />
              ))}
            </div>
          </div>
        </Reveal>
      </section>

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

      <section className="landing-section">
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
