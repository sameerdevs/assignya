import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";

export default function AppLayout({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <div>
      <div className="topbar">
        <div className="brand">
          <img src="/assignya-mark.png" alt="Assignya" className="brand-mark-img" />
          <span>
            <span className="brand-word-assign">Assign</span>
            <span className="brand-word-ya">ya</span>
          </span>
        </div>
        <div className="nav-links">
          <NavLink to="/" end className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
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
