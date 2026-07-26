import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";

export default function AppLayout({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <div>
      <div className="topbar">
        <Link to="/dashboard" className="brand" style={{ textDecoration: "none" }}>
          <img src="/assignya-wordmark.png" alt="Assignya" className="brand-wordmark-img" />
        </Link>
        <div className="nav-links">
          <NavLink to="/dashboard" end className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
            Dashboard
          </NavLink>
          <NavLink to="/generate" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
            New project
          </NavLink>
          <NavLink to="/account" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
            Account
          </NavLink>
          <button
            className="btn btn-ghost"
            onClick={() => {
              logout();
              navigate("/login");
            }}
          >
            {user?.name ? `Sign out (${user.name.split(" ")[0]})` : "Sign out"}
          </button>
        </div>
      </div>
      {children}
    </div>
  );
}
