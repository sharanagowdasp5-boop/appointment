import { NavLink, useNavigate } from "react-router-dom";
import { useApp } from "../Context/AppContext";
import LogoMark from "./LogoMark";

export default function Navbar() {
  const { user, signOut } = useApp();
  const navigate = useNavigate();
  const isAdmin = ["staff_admin", "admin", "super_admin", "hospital_admin", "receptionist"].includes(user?.role);
  const portal = isAdmin
    ? { variant: "admin", label: "admin portal" }
    : user?.role === "doctor"
      ? { variant: "doctor", label: "doctor portal" }
      : user?.role === "patient"
        ? { variant: "patient", label: "patient portal" }
        : { variant: "brand", label: "care" };
  const homeLink = { to: "/", label: "Overview", mobileLabel: "Home", icon: "⌂", end: true };
  const doctorLink = { to: "/doctors", label: "Find a doctor", mobileLabel: "Doctors", icon: "＋" };
  const appointmentLink = user?.role === "patient" || !user
    ? { to: "/my-appointment", label: "My appointments", mobileLabel: "Appointments", icon: "▣" }
    : { to: "/dashboard", label: "Dashboard", mobileLabel: "Dashboard", icon: "▦" };
  const calendarLink = { to: "/calendar", label: "Calendar", mobileLabel: "Calendar", icon: "▦" };
  const profileLink = { to: "/profile", label: "My profile", mobileLabel: "Profile", icon: "◎" };
  const signInLink = { to: "/login", label: "Login", mobileLabel: "Login", icon: "⇥" };
  const links = [
    homeLink,
    doctorLink,
    appointmentLink,
    ...(user?.role === "patient" ? [calendarLink] : []),
  ];
  const mobileLinks = user?.role === "patient"
    ? [homeLink, appointmentLink, calendarLink, profileLink]
    : user
      ? [homeLink, appointmentLink, profileLink]
      : [homeLink, doctorLink, signInLink];

  const logout = () => {
    signOut();
    navigate("/", { replace: true });
  };

  return (
    <>
      <aside className="sidebar">
        <NavLink className="brand" to="/" aria-label="MediBook home">
          <LogoMark className="brand-mark" variant={portal.variant} />
          <span className="brand-name">medibook<span>{portal.label}</span></span>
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
          <NavLink to="/contact">Contact support <span className="arrow-inline" aria-hidden="true">→</span></NavLink>
        </div>
        {user && (
          <button className="side-link signout-link" onClick={logout}>
            <span className="side-icon" aria-hidden="true">↪</span>Log out
          </button>
        )}
        <div className="sidebar-foot">© 2025 MediBook Health</div>
      </aside>
      <nav className="mobile-nav" aria-label="Mobile navigation">
        {mobileLinks.map(({ to, mobileLabel, icon, end }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => `mobile-link${isActive ? " active" : ""}`}>
            <span aria-hidden="true">{icon}</span>{mobileLabel}
          </NavLink>
        ))}
        {user?.role !== "patient" && <NavLink to="/emergency" className={({ isActive }) => `mobile-link emergency-mobile-link${isActive ? " active" : ""}`}>
          <span aria-hidden="true">!</span>Emergency
        </NavLink>}
        {user && (
          <button type="button" className="mobile-link mobile-signout-link" onClick={logout}>
            <span aria-hidden="true">↪</span>Log out
          </button>
        )}
      </nav>
    </>
  );
}
