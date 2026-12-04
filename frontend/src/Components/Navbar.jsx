import { NavLink, useNavigate } from "react-router-dom";
import { useApp } from "../Context/AppContext";
import LogoMark from "./LogoMark";

export default function Navbar() {
  const { user, signOut } = useApp();
  const navigate = useNavigate();
  const links = [
    { to: "/", label: "Overview", icon: "⌂", end: true },
    { to: "/doctors", label: "Find a doctor", icon: "＋" },
    user?.role === "patient" || !user
      ? { to: "/my-appointment", label: "My appointments", icon: "▣" }
      : { to: "/dashboard", label: "Dashboard", icon: "▦" },
  ];

  const logout = () => {
    signOut();
    navigate("/");
  };

  return (
    <>
      <aside className="sidebar">
        <NavLink className="brand" to="/" aria-label="MediBook home">
          <LogoMark className="brand-mark" />
          <span className="brand-name">medibook<span>care</span></span>
        </NavLink>
        <div className="sidebar-label">MENU</div>
        <nav className="side-links" aria-label="Main navigation">
          {links.map(({ to, label, icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `side-link${isActive ? " active" : ""}`}>
              <span className="side-icon" aria-hidden="true">{icon}</span>{label}
              {label === "My appointments" && user && <span className="nav-dot" />}
            </NavLink>
          ))}
          <NavLink to="/about" className={({ isActive }) => `side-link${isActive ? " active" : ""}`}>
            <span className="side-icon" aria-hidden="true">✦</span>About us
          </NavLink>
          <NavLink to="/emergency" className={({ isActive }) => `side-link emergency-link${isActive ? " active" : ""}`}>
            <span className="side-icon" aria-hidden="true">!</span>Emergency
          </NavLink>
          {user && <NavLink to="/profile" className={({ isActive }) => `side-link${isActive ? " active" : ""}`}>
            <span className="side-icon" aria-hidden="true">◎</span>My profile
          </NavLink>}
        </nav>
        <div className="sidebar-spacer" />
        <div className="sidebar-help">
          <div className="help-icon">?</div>
          <strong>Need a hand?</strong>
          <p>Our care team is here for you.</p>
          <NavLink to="/contact">Contact support <span>→</span></NavLink>
        </div>
        {user && (
          <button className="side-link signout-link" onClick={logout}>
            <span className="side-icon" aria-hidden="true">↪</span>Sign out
          </button>
        )}
        <div className="sidebar-foot">© 2025 MediBook Health</div>
      </aside>
      <nav className="mobile-nav" aria-label="Mobile navigation">
        {links.slice(0, 3).map(({ to, label, icon, end }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => `mobile-link${isActive ? " active" : ""}`}>
            <span aria-hidden="true">{icon}</span>{label.replace("Find a ", "").replace("My ", "")}
          </NavLink>
        ))}
      </nav>
    </>
  );
}
