import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { useTheme } from "../context/ThemeContext.jsx";
import { GearIcon, HelpIcon, GlobeIcon, MenuIcon, CloseIcon } from "./icons.jsx";
import EmailVerificationBanner from "./EmailVerificationBanner.jsx";

export default function AppLayout({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { theme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const firstName = user?.name?.split(" ")[0] || "there";
  const initial = user?.name?.trim()?.[0]?.toUpperCase() || "?";
  const wordmarkSrc = theme === "dark" ? "/assignya-wordmark-dark.png" : "/assignya-wordmark.png";

  return (
    <div className="app-shell">
      {menuOpen && <div className="sidebar-overlay" onClick={() => setMenuOpen(false)} />}
      <aside className={`sidebar${menuOpen ? " menu-open" : ""}`}>
        <div className="sidebar-top-row">
          <Link
            to="/dashboard"
            className="sidebar-brand"
            style={{ textDecoration: "none" }}
            onClick={() => setMenuOpen(false)}
          >
            <img src={wordmarkSrc} alt="Assignya" className="sidebar-brand-img" />
          </Link>
          <button
            type="button"
            className="sidebar-menu-toggle"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
          >
            {menuOpen ? <CloseIcon /> : <MenuIcon />}
          </button>
        </div>

        <div className="sidebar-panel">
          <nav className="sidebar-nav">
            <NavLink
              to="/dashboard"
              end
              className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}
              onClick={() => setMenuOpen(false)}
            >
              <span className="sidebar-dot" />
              Dashboard
            </NavLink>
            <NavLink
              to="/generate"
              className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}
              onClick={() => setMenuOpen(false)}
            >
              <span className="sidebar-dot" />
              New Project
            </NavLink>
            <NavLink
              to="/plans"
              className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}
              onClick={() => setMenuOpen(false)}
            >
              <span className="sidebar-dot" />
              Usage &amp; Plans
            </NavLink>
          </nav>

          <div className="sidebar-bottom">
            <div className="sidebar-user-box">
              <span className="sidebar-avatar">{initial}</span>
              <span className="sidebar-user-name">{firstName}</span>
              <Link
                to="/account"
                className="sidebar-gear-btn"
                title="Account settings"
                aria-label="Account settings"
                onClick={() => setMenuOpen(false)}
              >
                <GearIcon />
              </Link>
            </div>
            <Link to="/contact" target="_blank" rel="noopener noreferrer" className="sidebar-help-btn">
              <HelpIcon width={16} height={16} />
              <span>Help / Support</span>
            </Link>
            <button
              className="sidebar-signout-btn"
              onClick={() => {
                logout();
                navigate("/login");
              }}
            >
              Sign Out
            </button>
            <Link to="/" className="sidebar-help-btn" onClick={() => setMenuOpen(false)}>
              <GlobeIcon width={16} height={16} />
              <span>Visit Website</span>
            </Link>
          </div>
        </div>
      </aside>

      <main className="app-main">
        <EmailVerificationBanner />
        {children}
      </main>
    </div>
  );
}
