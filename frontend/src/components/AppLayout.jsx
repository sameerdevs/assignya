import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";

export default function AppLayout({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link to="/dashboard" className="sidebar-brand" style={{ textDecoration: "none" }}>
          <img src="/assignya-wordmark.png" alt="Assignya" className="sidebar-brand-img" />
        </Link>

        <nav className="sidebar-nav">
          <NavLink to="/dashboard" end className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}>
            <span className="sidebar-dot" />
            Dashboard
          </NavLink>
          <NavLink to="/generate" className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}>
            <span className="sidebar-dot" />
            New project
          </NavLink>
          <NavLink to="/account" className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}>
            <span className="sidebar-dot" />
            Account
          </NavLink>
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-user-box">
            <span className="sidebar-status-dot" />
            {user?.name ? `Signed in as ${user.name.split(" ")[0]}` : "Signed in"}
          </div>
          <button
            className="sidebar-signout-btn"
            onClick={() => {
              logout();
              navigate("/login");
            }}
          >
            Sign out
          </button>
        </div>
      </aside>

      <main className="app-main">{children}</main>
    </div>
  );
}
