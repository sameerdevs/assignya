import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTheme } from "../context/ThemeContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";

const SECTION_IDS = ["about", "how-it-works", "pricing", "contact"];

// An in-page-section link (About, How It Works, Pricing) that actually
// works from anywhere: a plain same-page anchor click when already on the
// landing page (native smooth-scroll, no navigation), or a route change to
// "/" followed by a scroll-into-view once the landing page has mounted,
// when clicked from privacy/terms/contact/etc. `active` (whichever section
// is currently in view — see PublicLayout's scroll-spy effect) highlights
// it the same way the app's own sidebar highlights the current page.
function SectionLink({ id, active, children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const onLandingPage = location.pathname === "/";

  const handleClick = (e) => {
    if (onLandingPage) {
      e.preventDefault();
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      e.preventDefault();
      navigate(`/#${id}`);
    }
  };

  return (
    <a href={`/#${id}`} className={`nav-link${active ? " active" : ""}`} onClick={handleClick}>
      {children}
    </a>
  );
}

// Header/footer shell for logged-out, public-facing pages (landing,
// privacy, terms, contact) — deliberately separate from AppLayout, which
// assumes an authenticated user and renders the product nav (Dashboard,
// New project, Account, Sign out). Public pages instead point at
// Login/Sign up.
export default function PublicLayout({ children }) {
  const location = useLocation();
  const { theme } = useTheme();
  const { user } = useAuth();
  const firstName = user?.name?.split(" ")[0] || "there";
  const [activeSection, setActiveSection] = useState(null);

  // The public marketing site is locked to light, regardless of whatever
  // theme is stored for the actual app (Login/Account/Dashboard) — it's not
  // just "the default", there's no toggle here at all to switch back. Force
  // the shared <html data-theme> attribute to "light" while any public page
  // is mounted, and put back the real app theme on unmount so Login/Account
  // etc. still render correctly.
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", "light");
    return () => {
      document.documentElement.setAttribute("data-theme", theme);
    };
  }, [theme]);

  // Landing on "/#about" etc. directly (or arriving via SectionLink's
  // navigate) needs to scroll to that section once the page has actually
  // rendered — the browser's own hash-scroll only works on the very first
  // paint, not on a client-side route change to an already-mounted route.
  useEffect(() => {
    if (location.pathname === "/" && location.hash) {
      const id = location.hash.slice(1);
      const el = document.getElementById(id);
      if (el) {
        // Wait a tick so layout (fonts, images) has settled before measuring.
        requestAnimationFrame(() => el.scrollIntoView({ behavior: "smooth", block: "start" }));
      }
    }
  }, [location.pathname, location.hash]);

  // Scroll-spy: highlight whichever section's nearest to the top of the
  // viewport as the user scrolls, the same way the app sidebar highlights
  // the current page. Only runs on the landing page — the sections these
  // ids refer to don't exist on any other route.
  useEffect(() => {
    if (location.pathname !== "/") {
      setActiveSection(null);
      return;
    }
    const elements = SECTION_IDS.map((id) => document.getElementById(id)).filter(Boolean);
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        // Multiple sections can be "intersecting" at once near a boundary —
        // pick whichever is closest to the top of the viewport, so the nav
        // switches right as a section's heading crosses into view rather
        // than lagging behind by half a screen.
        const visible = entries.filter((e) => e.isIntersecting);
        if (visible.length === 0) return;
        const top = visible.reduce((a, b) => (a.boundingClientRect.top < b.boundingClientRect.top ? a : b));
        setActiveSection(top.target.id);
      },
      { rootMargin: "-15% 0px -70% 0px", threshold: 0 }
    );
    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [location.pathname]);

  return (
    <div className="public-shell">
      <div className="public-topbar">
        <Link to="/" className="brand" style={{ textDecoration: "none" }}>
          <img src="/assignya-wordmark.png" alt="Assignya" className="brand-wordmark-img" width="1578" height="393" />
        </Link>

        <div className="public-nav-center">
          <SectionLink id="how-it-works" active={activeSection === "how-it-works"}>How It Works</SectionLink>
          <SectionLink id="about" active={activeSection === "about"}>About</SectionLink>
          <SectionLink id="pricing" active={activeSection === "pricing"}>Pricing</SectionLink>
          <SectionLink id="contact" active={activeSection === "contact"}>Contact</SectionLink>
          <Link to="/faq" className="nav-link">
            FAQ
          </Link>
        </div>

        <div className="public-nav-actions">
          {user ? (
            <Link to="/dashboard" className="btn btn-primary">
              {firstName}
            </Link>
          ) : (
            <>
              <Link to="/login" className="nav-link">
                Log In
              </Link>
              <Link to="/signup" className="btn btn-primary">
                Sign Up
              </Link>
            </>
          )}
        </div>
      </div>

      {children}

      <footer className="public-footer">
        <div className="public-footer-inner">
          <div className="public-footer-brand">
            <img src="/assignya-wordmark-dark.png" alt="Assignya" className="public-footer-logo" width="320" height="74" />
            <p>Turn deadlines into done.</p>
          </div>
          <div className="public-footer-links">
            <div>
              <h2>Product</h2>
              <Link to="/#about">About</Link>
              <Link to="/#how-it-works">How It Works</Link>
              <Link to="/#pricing">Pricing</Link>
              <Link to="/signup">Sign Up</Link>
            </div>
            <div>
              <h2>Company</h2>
              <Link to="/#contact">Contact</Link>
              <Link to="/faq">FAQ</Link>
              <Link to="/privacy">Privacy Policy</Link>
              <Link to="/terms">Terms &amp; Conditions</Link>
            </div>
          </div>
        </div>
        <div className="public-footer-bottom">
          &copy; {new Date().getFullYear()} Assignya. All rights reserved.
        </div>
      </footer>
    </div>
  );
}
