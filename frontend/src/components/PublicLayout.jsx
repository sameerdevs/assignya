import { useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTheme } from "../context/ThemeContext.jsx";

// An in-page-section link (About, How it works, Pricing) that actually
// works from anywhere: a plain same-page anchor click when already on the
// landing page (native smooth-scroll, no navigation), or a route change to
// "/" followed by a scroll-into-view once the landing page has mounted,
// when clicked from privacy/terms/contact/etc.
function SectionLink({ id, children }) {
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
    <a href={`/#${id}`} className="nav-link" onClick={handleClick}>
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

  return (
    <div className="public-shell">
      <div className="public-topbar">
        <Link to="/" className="brand" style={{ textDecoration: "none" }}>
          <img src="/assignya-wordmark.png" alt="Assignya" className="brand-wordmark-img" />
        </Link>

        <div className="public-nav-center">
          <SectionLink id="about">About</SectionLink>
          <SectionLink id="how-it-works">How it works</SectionLink>
          <SectionLink id="pricing">Pricing</SectionLink>
          <SectionLink id="contact">Contact</SectionLink>
          <Link to="/faq" target="_blank" rel="noopener noreferrer" className="nav-link">
            FAQ
          </Link>
        </div>

        <div className="public-nav-actions">
          <Link to="/login" className="nav-link">
            Log in
          </Link>
          <Link to="/signup" className="btn btn-primary">
            Sign up
          </Link>
        </div>
      </div>

      {children}

      <footer className="public-footer">
        <div className="public-footer-inner">
          <div className="public-footer-brand">
            <img src="/assignya-wordmark-dark.png" alt="Assignya" className="public-footer-logo" />
            <p>An AI-assisted drafting tool for students. Every draft is reviewed and edited before export.</p>
          </div>
          <div className="public-footer-links">
            <div>
              <h4>Product</h4>
              <Link to="/#about">About</Link>
              <Link to="/#how-it-works">How it works</Link>
              <Link to="/#pricing">Pricing</Link>
              <Link to="/signup">Sign up</Link>
            </div>
            <div>
              <h4>Company</h4>
              <Link to="/#contact">Contact</Link>
              <Link to="/faq" target="_blank" rel="noopener noreferrer">
                FAQ
              </Link>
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
