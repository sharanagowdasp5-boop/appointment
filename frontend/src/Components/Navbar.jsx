import { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useApp } from "../Context/AppContext";
import LogoMark from "./LogoMark";

const iconPaths = {
  home: <><path d="m3 10 9-7 9 7" /><path d="M5 9v12h14V9M9 21v-7h6v7" /></>,
  doctors: <><circle cx="10" cy="8" r="4" /><path d="M3 21v-2a7 7 0 0 1 12-4.9M18 14v7M14.5 17.5h7" /></>,
  appointments: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4M17 3v4M3 10h18M8 15h3M8 18h6" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4M17 3v4M3 10h18M8 14h2M14 14h2M8 18h2M14 18h2" /></>,
  dashboard: <><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="5" rx="1.5" /><rect x="13" y="10" width="8" height="11" rx="1.5" /><rect x="3" y="13" width="8" height="8" rx="1.5" /></>,
  emergency: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" /><path d="M12 8v8M8 12h8" /></>,
  patients: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="10" cy="7" r="4" /><path d="M20 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" /></>,
  hospital: <><path d="M3 21h18M5 21V5l7-3v19M12 8h7v13M8 7h1M8 11h1M8 15h1M15 12h1M15 16h1" /></>,
  nearby: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
  payments: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18m-13 5h4" /><path d="M12 7v1m0 8v1" /></>,
  assistant: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z" /><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z" /></>,
  analytics: <><path d="M3 3v18h18M8 15l4-4 3 3 6-7" /><path d="M17 7h4v4" /></>,
  notifications: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.7-1.4-2.4L7.3 15a8 8 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.7 1.4 2.4-1.4 1.1a8 8 0 0 1-.1 2Z" /></>,
  records: <><path d="M5 3h10l4 4v14H5z" /><path d="M14 3v5h5M8 12h8M8 16h8" /></>,
  star: <><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z" /></>,
  about: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>,
  contact: <><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 3.9a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z" /></>,
  profile: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  login: <><path d="M10 17l5-5-5-5M15 12H3" /><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" /></>,
  logout: <><path d="M14 7l5 5-5 5M19 12H9" /><path d="M12 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h6" /></>,
  more: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
  menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
  close: <><path d="m6 6 12 12M18 6 6 18" /></>,
};

const adminSidebarLinks = [
  { target: "admin-overview", label: "Dashboard", icon: "dashboard" },
  { target: "admin-patients", label: "Patients", icon: "patients" },
  { target: "admin-locations", label: "Doctors & Hospitals", icon: "hospital" },
  { target: "admin-appointments", label: "Appointments", icon: "appointments" },
  { target: "admin-emergencies", label: "Emergency requests", icon: "emergency", emergency: true },
  { target: "admin-analytics", label: "Reports & Analytics", icon: "analytics" },
  { target: "admin-medical-records", label: "Medical-record storage", icon: "records" },
  { target: "notifications", label: "Notifications", icon: "notifications" },
  { target: "admin-beds", label: "Bed availability", icon: "hospital" },
  { target: "admin-settings", label: "Hospital settings", icon: "settings" },
];

const doctorSidebarLinks = [
  { to: "/dashboard#doctor-overview", target: "doctor-overview", label: "Dashboard", icon: "dashboard" },
  { to: "/dashboard#doctor-appointments", target: "doctor-appointments", label: "Appointments", icon: "appointments", mobileLabel: "Appointments" },
  { to: "/dashboard#doctor-patients", target: "doctor-patients", label: "My patients", icon: "patients", mobileLabel: "Patients" },
  { to: "/dashboard#doctor-queue", target: "doctor-queue", label: "Patient queue", icon: "calendar", mobileLabel: "Queue" },
  { to: "/dashboard#doctor-availability", target: "doctor-availability", label: "Schedule & availability", icon: "calendar", mobileLabel: "Schedule" },
  { to: "/dashboard#doctor-prescriptions", target: "doctor-prescriptions", label: "Prescriptions", icon: "records" },
  { to: "/dashboard#doctor-records", target: "doctor-records", label: "Medical records", icon: "records", mobileLabel: "Records" },
  { to: "/dashboard#doctor-payments", target: "doctor-payments", label: "Earnings & payments", icon: "analytics", mobileLabel: "Earnings" },
  { to: "/dashboard#doctor-reviews", target: "doctor-reviews", label: "Reviews & ratings", icon: "star", mobileLabel: "Reviews" },
  { to: "/dashboard#notifications", target: "notifications", label: "Notifications", icon: "notifications" },
  { to: "/profile", label: "My profile", icon: "profile" },
  { to: "/profile#account-settings", label: "Settings", icon: "settings" },
];

const patientSidebarLinks = [
  { to: "/patient", label: "Dashboard", icon: "dashboard", end: true },
  { to: "/doctors", label: "Find doctors", icon: "doctors", mobileLabel: "Doctors" },
  { to: "/hospitals", label: "Find hospitals", icon: "hospital", mobileLabel: "Hospitals" },
  { to: "/my-appointment", label: "My appointments", icon: "appointments", mobileLabel: "Appointments" },
  { to: "/medical-records", label: "Medical records", icon: "records", mobileLabel: "Records" },
  { to: "/prescriptions", label: "My prescriptions", icon: "records" },
  { to: "/payments", label: "Payments & bills", icon: "payments" },
  { to: "/my-appointment#nearby-care", label: "Nearby hospitals", icon: "nearby", anchor: true },
  { to: "/emergency", label: "Emergency & ambulance", mobileLabel: "Emergency", icon: "emergency", emergency: true },
  { to: "/assistant", label: "AI care assistant", icon: "assistant" },
  { to: "/notifications", label: "Notifications", icon: "notifications" },
  { to: "/profile#profile-details", label: "My profile", icon: "profile", anchor: true },
  { to: "/profile#account-settings", label: "Settings", icon: "settings", anchor: true },
];

const doctorNavigationGroups = [
  { label: "Your workspace", links: [doctorSidebarLinks[0], doctorSidebarLinks[1], doctorSidebarLinks[2], doctorSidebarLinks[3]] },
  { label: "Clinical tools", links: [doctorSidebarLinks[4], doctorSidebarLinks[5], doctorSidebarLinks[6]] },
  { label: "Practice", links: [doctorSidebarLinks[7], doctorSidebarLinks[8], doctorSidebarLinks[9], doctorSidebarLinks[10], doctorSidebarLinks[11]] },
];

const patientNavigationGroups = [
  { label: "Overview", links: [patientSidebarLinks[0]] },
  { label: "Appointments", links: [patientSidebarLinks[1], patientSidebarLinks[2], patientSidebarLinks[3]] },
  { label: "Your health", links: [patientSidebarLinks[4], patientSidebarLinks[5], patientSidebarLinks[6]] },
  { label: "Support", links: patientSidebarLinks.slice(7) },
];

function NavigationIcon({ name, className = "" }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {iconPaths[name]}
    </svg>
  );
}

function NavigationLink({ item, mobile = false, onNavigate }) {
  const location = useLocation();
  const doctorAnchor = Boolean(item.target && item.to.startsWith("/dashboard#"));
  const doctorActive = doctorAnchor
    && location.pathname === "/dashboard"
    && (location.hash.slice(1) || "doctor-overview") === item.target;
  const className = (active) => [
    mobile ? "mobile-link" : "side-link",
    active ? "active" : "",
    item.emergency ? (mobile ? "emergency-mobile-link" : "emergency-link") : "",
  ].filter(Boolean).join(" ");
  const content = <>
    <NavigationIcon name={item.icon} className={mobile ? "mobile-nav-icon" : "side-icon"} />
    <span>{mobile ? item.mobileLabel || item.label : item.label}</span>
  </>;
  const onClick = (event) => {
    if (doctorAnchor) event.preventDefault();
    onNavigate?.(event);
  };
  if (doctorAnchor) {
    return <Link to={item.to} className={className(doctorActive)} aria-current={doctorActive ? "page" : undefined} onClick={onClick}>{content}</Link>;
  }
  if (item.anchor) {
    const [pathname, hash] = item.to.split("#");
    const active = location.pathname === pathname && location.hash === `#${hash}`;
    return <Link to={item.to} className={className(active)} aria-current={active ? "page" : undefined} onClick={onClick}>{content}</Link>;
  }
  return <NavLink to={item.to} end={item.end} onClick={onClick} className={({ isActive }) => className(isActive)}>{content}</NavLink>;
}

export default function Navbar() {
  const { user, signOut } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const [doctorMenuOpen, setDoctorMenuOpen] = useState(false);
  const isAdmin = ["staff_admin", "admin", "super_admin", "hospital_admin", "receptionist"].includes(user?.role);
  const isDoctor = user?.role === "doctor";
  const isDoctorDashboard = isDoctor && location.pathname === "/dashboard";
  const isPatient = user?.role === "patient";
  const portal = isAdmin
    ? { variant: "admin", label: "Admin portal" }
    : isDoctor
      ? { variant: "doctor", label: "Doctor portal" }
      : user
        ? { variant: "patient", label: "Patient portal" }
        : { variant: "brand", label: "Care" };

  const homeLink = { to: "/", label: "Home", icon: "home", end: true };
  const doctorLink = { to: "/doctors", label: "Find a doctor", mobileLabel: "Doctors", icon: "doctors" };
  const appointmentLink = { to: "/my-appointment", label: "My appointments", mobileLabel: "Appointments", icon: "appointments" };
  const calendarLink = { to: "/calendar", label: "Calendar", icon: "calendar" };
  const dashboardLink = isAdmin
    ? { to: "/admin", label: "Admin dashboard", mobileLabel: "Dashboard", icon: "dashboard" }
    : isDoctor
      ? { to: "/dashboard", label: "Dashboard", mobileLabel: "Dashboard", icon: "dashboard" }
      : { to: "/patient", label: "Dashboard", mobileLabel: "Dashboard", icon: "dashboard", end: true };
  const profileLink = { to: "/profile", label: "My profile", mobileLabel: "Profile", icon: "profile" };
  const emergencyLink = { to: "/emergency", label: "Emergency assistance", mobileLabel: "Emergency", icon: "emergency", emergency: true };
  const aboutLink = { to: "/about", label: "About MediBook", icon: "about" };
  const contactLink = { to: "/contact", label: "Contact support", icon: "contact" };
  const loginLink = { to: "/login", label: "Sign in", mobileLabel: "Sign in", icon: "login" };
  const activeAdminTarget = location.hash.slice(1) || "admin-overview";

  const openAdminSection = (item) => {
    setMoreOpen(false);
    const destination = `/admin#${item.target}`;
    if (location.pathname !== "/admin") {
      navigate(destination);
      return;
    }
    navigate(destination, { preventScrollReset: true });
    requestAnimationFrame(() => {
      document.getElementById(item.target)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const openDoctorSection = (item) => {
    setMoreOpen(false);
    setDoctorMenuOpen(false);
    if (location.pathname !== "/dashboard") {
      navigate(item.to);
      return;
    }
    navigate(item.to, { preventScrollReset: true });
    requestAnimationFrame(() => {
      (document.getElementById(item.target) || document.getElementById("doctor-overview"))?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const primaryLinks = isAdmin
    ? [dashboardLink, doctorLink]
    : isDoctor
      ? [homeLink, dashboardLink]
      : isPatient
        ? [dashboardLink, doctorLink, appointmentLink, calendarLink]
        : [homeLink, doctorLink];
  const mobileLinks = isAdmin
    ? [dashboardLink, doctorLink, emergencyLink, profileLink]
    : isDoctor
      ? [doctorSidebarLinks[0], doctorSidebarLinks[1], doctorSidebarLinks[4], doctorSidebarLinks[10]]
      : isPatient
        ? [dashboardLink, doctorLink, appointmentLink, emergencyLink]
        : [homeLink, doctorLink, emergencyLink, loginLink];
  const moreLinks = isPatient
    ? patientSidebarLinks.filter((item) => !mobileLinks.some((mobileItem) => mobileItem.to === item.to))
    : isDoctor
      ? [...doctorSidebarLinks.filter((item) => ![doctorSidebarLinks[0], doctorSidebarLinks[1], doctorSidebarLinks[4], doctorSidebarLinks[10]].includes(item)), aboutLink, contactLink]
    : [
    ...(user && !mobileLinks.some((item) => item.to === profileLink.to) ? [profileLink] : []),
    ...(user?.role === "patient" ? [calendarLink] : []),
    aboutLink,
    contactLink,
    ...(!user && !mobileLinks.some((item) => item.to === loginLink.to) ? [loginLink] : []),
  ];

  useEffect(() => {
    setMoreOpen(false);
    setDoctorMenuOpen(false);
  }, [location.pathname, location.hash]);

  useEffect(() => {
    if (!moreOpen && !doctorMenuOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") {
        setMoreOpen(false);
        setDoctorMenuOpen(false);
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [doctorMenuOpen, moreOpen]);

  const logout = () => {
    setMoreOpen(false);
    signOut();
    navigate("/", { replace: true });
  };

  return (
    <>
      {isDoctorDashboard && <button
        type="button"
        className="doctor-drawer-toggle"
        aria-label={doctorMenuOpen ? "Close doctor navigation" : "Open doctor navigation"}
        aria-expanded={doctorMenuOpen}
        aria-controls="doctor-sidebar"
        onClick={() => setDoctorMenuOpen((open) => !open)}
      >
        <NavigationIcon name={doctorMenuOpen ? "close" : "menu"} />
      </button>}
      {isDoctorDashboard && doctorMenuOpen && <button
        type="button"
        className="doctor-sidebar-backdrop"
        aria-label="Close doctor navigation"
        onClick={() => setDoctorMenuOpen(false)}
      />}
      <aside id={isDoctorDashboard ? "doctor-sidebar" : undefined} className={`sidebar${isAdmin ? " sidebar-admin" : isDoctor ? ` sidebar-doctor${isDoctorDashboard && doctorMenuOpen ? " mobile-open" : ""}` : isPatient ? " sidebar-patient" : ""}`}>
        {isAdmin ? (
          <>
            <div className="admin-sidebar-header">
              <Link to="/admin" className="admin-sidebar-brand" aria-label="MediBook admin dashboard">
                <LogoMark className="admin-sidebar-logo" variant="admin" />
                <strong>MEDIBOOK ADMIN</strong>
              </Link>
              <span className="admin-online-badge"><span />Active</span>
            </div>
            <nav className="sidebar-navigation admin-sidebar-navigation" aria-label="Admin navigation">
              <span className="sidebar-label">ADMIN MENU</span>
              <div className="side-links">
                {adminSidebarLinks.filter((item) => user?.role !== "receptionist" || item.target !== "admin-medical-records").map((item) => {
                  const active = location.pathname === "/admin" && activeAdminTarget === item.target;
                  return (
                    <Link
                      key={item.target}
                      to={`/admin#${item.target}`}
                      className={`side-link admin-side-link${active ? " active" : ""}${item.emergency ? " admin-emergency-link" : ""}`}
                      aria-current={active ? "page" : undefined}
                      onClick={(event) => {
                        event.preventDefault();
                        openAdminSection(item);
                      }}
                    >
                      <NavigationIcon name={item.icon} className="side-icon" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </nav>
          </>
        ) : isDoctor ? (
          <>
            <div className="doctor-sidebar-header">
              <Link to="/dashboard#doctor-overview" className="doctor-sidebar-brand" aria-label="MediBook doctor dashboard">
                <LogoMark className="doctor-sidebar-logo" variant="doctor" />
                <span><strong>MediBook</strong><small>Doctor workspace</small></span>
              </Link>
              <span className="doctor-sidebar-status"><i />Doctor account</span>
            </div>
            <nav className="sidebar-navigation doctor-sidebar-navigation" aria-label="Doctor navigation">
              {doctorNavigationGroups.map((group) => (
                <div className="sidebar-section" key={group.label}>
                  <span className="sidebar-label">{group.label}</span>
                  <div className="side-links">
                    {group.links.map((item) => <NavigationLink key={item.to} item={item} onNavigate={(event) => {
                      if (item.target) {
                        event?.preventDefault();
                        openDoctorSection(item);
                      }
                    }} />)}
                  </div>
                </div>
              ))}
            </nav>
          </>
        ) : isPatient ? (
          <>
            <div className="patient-sidebar-header">
              <Link to="/patient" className="patient-sidebar-brand" aria-label="MediBook patient dashboard">
                <LogoMark className="patient-sidebar-logo" variant="patient" />
                <span><strong>MediBook</strong><small>Patient care</small></span>
              </Link>
              <span className="patient-sidebar-status"><i />Patient account</span>
            </div>
            <nav className="sidebar-navigation patient-sidebar-navigation" aria-label="Patient navigation">
              {patientNavigationGroups.map((group) => (
                <div className="sidebar-section" key={group.label}>
                  <span className="sidebar-label">{group.label}</span>
                  <div className="side-links">
                    {group.links.map((item) => <NavigationLink item={item} key={item.to} />)}
                  </div>
                </div>
              ))}
            </nav>
          </>
        ) : (
          <>
            <Link className="brand" to="/" aria-label="MediBook home">
              <LogoMark className="brand-mark" variant={portal.variant} />
              <span className="brand-name">medibook<span>{portal.label}</span></span>
            </Link>
            <nav className="sidebar-navigation" aria-label="Main navigation">
              <div className="sidebar-section">
                <span className="sidebar-label">YOUR CARE</span>
                <div className="side-links">
                  {primaryLinks.map((item) => <NavigationLink item={item} key={item.to} />)}
                </div>
              </div>
              <div className="sidebar-section">
                <span className="sidebar-label">SUPPORT</span>
                <div className="side-links">
                  <NavigationLink item={emergencyLink} />
                  {user && <NavigationLink item={profileLink} />}
                  <NavigationLink item={aboutLink} />
                  <NavigationLink item={contactLink} />
                </div>
              </div>
            </nav>
          </>
        )}

        <div className="sidebar-footer">
          {user ? (
            <>
              <div className="sidebar-account">
                <span className="sidebar-avatar">{(user.name || "M").slice(0, 1).toUpperCase()}</span>
                <span><strong>{user.name || "MediBook user"}</strong><small>{portal.label}</small></span>
              </div>
              <button type="button" className="side-link signout-link" onClick={logout}>
                <NavigationIcon name="logout" className="side-icon" />Sign out
              </button>
            </>
          ) : (
            <Link className="sidebar-signin" to={loginLink.to}>
              <NavigationIcon name={loginLink.icon} className="side-icon" />
              <span><strong>Welcome to MediBook</strong><small>Sign in or create an account</small></span>
              <span className="sidebar-signin-arrow" aria-hidden="true">→</span>
            </Link>
          )}
          <div className="sidebar-foot">© 2025 MediBook Health</div>
        </div>
      </aside>

      {!isDoctorDashboard && <nav className="mobile-nav" aria-label="Mobile navigation">
        {mobileLinks.map((item) => <NavigationLink item={item} mobile key={item.to} onNavigate={(event) => {
          if (isDoctor && item.target) {
            event?.preventDefault();
            openDoctorSection(item);
          } else setMoreOpen(false);
        }} />)}
        <div className="mobile-more-wrap">
          <button
            type="button"
            className={`mobile-link mobile-more-button${moreOpen ? " active" : ""}`}
            aria-expanded={moreOpen}
            aria-controls="mobile-more-menu"
            onClick={() => setMoreOpen((open) => !open)}
          >
            <NavigationIcon name="more" className="mobile-nav-icon" />
            <span>Menu</span>
          </button>
          {moreOpen && (
            <div className="mobile-more-menu" id="mobile-more-menu">
              {moreLinks.map((item) => <NavigationLink item={item} key={item.to} mobile onNavigate={(event) => {
                if (isDoctor && item.target) {
                  event?.preventDefault();
                  openDoctorSection(item);
                } else setMoreOpen(false);
              }} />)}
              {user && (
                <button type="button" className="mobile-link mobile-more-action" onClick={logout}>
                  <NavigationIcon name="logout" className="mobile-nav-icon" />
                  <span>Sign out</span>
                </button>
              )}
            </div>
          )}
        </div>
      </nav>}
    </>
  );
}
