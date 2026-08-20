import { useState } from "react";
import { ArrowLeftIcon, ChevronRightIcon, StarIcon } from "./icons.jsx";

const TESTIMONIALS = [
  {
    quote:
      "I picked the outline before a single paragraph got written, so the structure was already right when the draft came back.",
    name: "Priya N.",
    role: "Undergraduate, Psychology",
    rating: 5,
  },
  {
    quote:
      "The draft actually sounded like me, not generic AI text. I still edited it, but I wasn't fighting the tone the whole way through.",
    name: "Marcus T.",
    role: "Graduate, Business",
    rating: 5,
  },
  {
    quote:
      "Citations came in already formatted the way my professor wants them. That's usually the part I lose the most time on.",
    name: "Daniela R.",
    role: "Undergraduate, Law",
    rating: 5,
  },
  {
    quote:
      "Exporting straight to Word with the right font, spacing, and margins meant zero formatting cleanup before I submitted.",
    name: "Owen K.",
    role: "Undergraduate, Computer Science",
    rating: 4,
  },
  {
    quote:
      "Nothing gets exported until I've actually reviewed it. It feels like a drafting aid, not a shortcut.",
    name: "Aisha B.",
    role: "Graduate, Engineering",
    rating: 5,
  },
  {
    quote:
      "I was stuck on where to even start. Approving an outline first meant the draft that came back actually matched what I needed.",
    name: "Lucas F.",
    role: "Undergraduate, History",
    rating: 5,
  },
];

// Placeholder aggregate — swap for a real average once student reviews are
// actually collected; the layout stays the same either way.
const AVERAGE_RATING = 4.8;

function Stars({ count }) {
  return (
    <div className="testimonial-stars" role="img" aria-label={`${count} out of 5 stars`}>
      {Array.from({ length: 5 }).map((_, i) => (
        <StarIcon key={i} className={i < count ? "star-filled" : "star-empty"} />
      ))}
    </div>
  );
}

export default function Testimonials() {
  const [start, setStart] = useState(0);
  const total = TESTIMONIALS.length;
  const visible = [0, 1, 2].map((offset) => TESTIMONIALS[(start + offset) % total]);

  const goTo = (i) => setStart((i + total) % total);
  const prev = () => goTo(start - 1);
  const next = () => goTo(start + 1);

  return (
    <div className="testimonial-carousel-wrap">
      <div className="testimonial-rating-summary">
        <Stars count={Math.round(AVERAGE_RATING)} />
        <span>{AVERAGE_RATING.toFixed(1)} average from Assignya students</span>
      </div>

      <div className="testimonial-track" key={start}>
        {visible.map((t, i) => (
          <div className="testimonial-card" key={`${start}-${i}`}>
            <Stars count={t.rating} />
            <p className="testimonial-quote">&ldquo;{t.quote}&rdquo;</p>
            <div className="testimonial-author">
              <span className="testimonial-avatar">{t.name.charAt(0)}</span>
              <div>
                <div className="testimonial-name">{t.name}</div>
                <div className="testimonial-role">{t.role}</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="testimonial-controls">
        <button className="testimonial-nav" onClick={prev} aria-label="Previous testimonials">
          <ArrowLeftIcon />
        </button>
        <div className="testimonial-dots">
          {TESTIMONIALS.map((t, i) => (
            <button
              key={t.name}
              className={`testimonial-dot ${i === start ? "active" : ""}`}
              onClick={() => goTo(i)}
              aria-label={`Go to testimonial ${i + 1}`}
            />
          ))}
        </div>
        <button className="testimonial-nav" onClick={next} aria-label="Next testimonials">
          <ChevronRightIcon />
        </button>
      </div>
    </div>
  );
}
