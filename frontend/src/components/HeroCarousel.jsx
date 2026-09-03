// Real product screenshots, in the order the workflow actually happens
// (dashboard -> new project -> outline -> review), replacing the old
// assignya-demo.mp4 recording. Numbered slide-1..slide-13 in
// public/hero-carousel/ purely by filesystem convention, not a prop.
const SLIDE_COUNT = 4;
const SLIDES = Array.from({ length: SLIDE_COUNT }, (_, i) => `/hero-carousel/slide-${i + 1}.png`);

// A continuously scrolling filmstrip (right to left), not a slideshow —
// the track below is the slide list rendered twice back to back, animated
// from translateX(0) to translateX(-50%). Since the second half is an
// identical copy of the first, the moment it finishes sliding out, what's
// on screen is pixel-identical to the starting frame, so the loop point is
// invisible. Pausing on hover is pure CSS (see .hero-marquee:hover in
// components.css) — no JS state needed.
export default function HeroCarousel() {
  const track = [...SLIDES, ...SLIDES];
  return (
    <div className="hero-marquee">
      <div className="hero-marquee-track">
        {track.map((src, i) => (
          <img
            key={i}
            src={src}
            alt={i === 0 ? "Assignya turning an assignment brief into a formatted first draft" : ""}
            aria-hidden={i === 0 ? undefined : true}
            className="hero-marquee-tile"
          />
        ))}
      </div>
    </div>
  );
}
