import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { useTheme } from "../context/ThemeContext.jsx";
import { GearIcon, HelpIcon } from "./icons.jsx";

export default function AppLayout({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { theme } = useTheme();
  const firstName = user?.name?.split(" ")[0] || "there";
  const initial = user?.name?.trim()?.[0]?.toUpperCase() || "?";
  const wordmarkSrc = theme === "dark" ? "/assignya-wordmark-dark.png" : "/assignya-wordmark.png";

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link to="/dashboard" className="sidebar-brand" style={{ textDecoration: "none" }}>
          <img src={wordmarkSrc} alt="Assignya" className="sidebar-brand-img" />
        </Link>

        <nav className="sidebar-nav">
          <NavLink to="/dashboard" end className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}>
            <span className="sidebar-dot" />
            Dashboard
          </NavLink>
          <NavLink to="/generate" className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}>
            <span className="sidebar-dot" />
            New Project
          </NavLink>
          {/* TEMPORARY pre-launch link — remove before launch (see routes/admin.js's
              ADMIN_EMAILS gate; a 403 for non-admins is expected, not a bug). */}
          <NavLink to="/admin/usage" className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}>
            <span className="sidebar-dot" />
            Usage &amp; Cost
          </NavLink>
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-user-box">
            <span className="sidebar-avatar">{initial}</span>
            <span className="sidebar-user-name">{firstName}</span>
            <Link to="/account" className="sidebar-gear-btn" title="Account settings" aria-label="Account settings">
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
        </div>
      </aside>

      <main className="app-main">{children}</main>
    </div>
  );
}
