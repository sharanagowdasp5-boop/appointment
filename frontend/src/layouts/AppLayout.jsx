import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import Chatbot from "../Components/Chatbot";
import Footer from "../Components/Footer";
import LogoMark from "../Components/LogoMark";
import Navbar from "../Components/Navbar";
import NotificationBell from "../Components/NotificationBell";
import { useApp } from "../contexts/AppContext";
import { isAdminRole, isPlatformAdminRole } from "../services/roleRouting";
import AppRoutes from "../routes/AppRoutes";

export default function AppLayout() {
  const { user, signOut } = useApp();
  const isReceptionist = user?.role === "receptionist";
  const isAdmin = isAdminRole(user?.role);
  const isPlatformAdmin = isPlatformAdminRole(user?.role);
  const navigate = useNavigate();
  const location = useLocation();
  const [adminSidebarOpen, setAdminSidebarOpen] = useState(false);
  const adminSidebarToggleRef = useRef(null);
  const [responsiveSidebarOpen, setResponsiveSidebarOpen] = useState(false);
  const responsiveSidebarToggleRef = useRef(null);

  const closeAdminSidebar = () => {
    setAdminSidebarOpen(false);
    if (window.matchMedia("(max-width: 1024px)").matches) {
      requestAnimationFrame(() => adminSidebarToggleRef.current?.focus());
    }
  };

  const closeResponsiveSidebar = () => {
    setResponsiveSidebarOpen(false);
    if (window.matchMedia("(max-width: 1024px)").matches) {
      requestAnimationFrame(() => responsiveSidebarToggleRef.current?.focus());
    }
  };

  useEffect(() => {
    const handleExpiredSession = () => {
      signOut();
      navigate("/login", { replace: true, state: { sessionExpired: true } });
    };
    window.addEventListener("medibook:session-expired", handleExpiredSession);
    return () => window.removeEventListener("medibook:session-expired", handleExpiredSession);
  }, [navigate, signOut]);

  useEffect(() => {
    setAdminSidebarOpen(false);
    setResponsiveSidebarOpen(false);
    if (!location.hash) window.scrollTo({ top: 0, behavior: "auto" });
  }, [location.pathname, location.hash]);

  useEffect(() => {
    if (!adminSidebarOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") {
        setAdminSidebarOpen(false);
        requestAnimationFrame(() => adminSidebarToggleRef.current?.focus());
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [adminSidebarOpen]);

  useEffect(() => {
    if (!responsiveSidebarOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") closeResponsiveSidebar();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [responsiveSidebarOpen]);

  const isAuthPage = location.pathname === "/login";
  const isDoctorDashboard = user?.role === "doctor" && location.pathname === "/dashboard";
  const compactFooter = isAuthPage || (Boolean(user) && ["/admin", "/admin/dashboard", "/hospital-admin/dashboard", "/admin/hospitals", "/beds", "/reception", "/dashboard", "/patient", "/my-appointment", "/calendar", "/profile", "/medical-records", "/prescriptions", "/payments", "/notifications", "/assistant"].includes(location.pathname));
  const portalVariant = !user ? "brand" : isAdmin || isReceptionist ? "admin" : user.role === "doctor" ? "doctor" : "patient";
  const portalLabel = !user ? "YOUR HEALTH, IN GOOD HANDS" : isReceptionist ? "RECEPTION DESK" : isAdmin ? (isPlatformAdmin ? "SUPER ADMIN" : "HOSPITAL ADMIN") : user.role === "doctor" ? "DOCTOR PORTAL" : "PATIENT PORTAL";
  const portalMessage = user ? `Welcome back, ${user.name || "there"}.` : "Care that fits your life.";

  return (
    <div className={`app-shell${!user ? " public-app-shell" : ""}${user?.role === "patient" ? " patient-app-shell" : ""}${isReceptionist ? " receptionist-app-shell" : ""}${isAuthPage ? " auth-app-shell" : ""}${isDoctorDashboard ? " doctor-dashboard-app" : ""}`}>
      {!isAuthPage && <Navbar
        adminSidebarOpen={adminSidebarOpen}
        adminSidebarToggleRef={adminSidebarToggleRef}
        onToggleAdminSidebar={() => setAdminSidebarOpen((open) => !open)}
        onCloseAdminSidebar={closeAdminSidebar}
        responsiveSidebarOpen={responsiveSidebarOpen}
        onCloseResponsiveSidebar={closeResponsiveSidebar}
      />}
      <div className={`page-shell${isAuthPage ? " auth-shell" : ""}${isDoctorDashboard ? " doctor-dashboard-shell" : ""}`}>
        {user && !isAuthPage && !isDoctorDashboard && <header className={`topbar${isAdmin ? " admin-topbar" : ""}`}>
          <div className="topbar-copy">
            <LogoMark className="topbar-brand-mark" variant={portalVariant} />
            <div className="topbar-copy-text">
              <span className="eyebrow">{portalLabel}</span>
              <p>{portalMessage}</p>
            </div>
          </div>
          <div className="topbar-actions">
            {!isAdmin && !isDoctorDashboard && <button
              ref={responsiveSidebarToggleRef}
              type="button"
              className="responsive-sidebar-toggle"
              aria-label={responsiveSidebarOpen ? "Close navigation" : "Open navigation"}
              aria-controls="portal-sidebar"
              aria-expanded={responsiveSidebarOpen}
              onClick={() => setResponsiveSidebarOpen((open) => !open)}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                {responsiveSidebarOpen ? <path d="m6 6 12 12M18 6 6 18" /> : <path d="M4 6h16M4 12h16M4 18h16" />}
              </svg>
            </button>}
            <Link className="topbar-search button button-outline button-small" to="/doctors" aria-label="Search doctors">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="10.8" cy="10.8" r="6.8" />
                <path d="m16 16 4.5 4.5" />
              </svg>
              <span>Search doctors</span>
            </Link>
            <span className="secure-label"><span /> {isReceptionist ? "Secure reception portal" : isAdmin ? (isPlatformAdmin ? "Secure platform access" : "Secure hospital access") : user?.role === "doctor" ? "Secure doctor portal" : "Secure patient portal"}</span>
            {user ? (
              <>
                <NotificationBell user={user} />
                <button className="avatar-button" onClick={() => navigate("/profile")} aria-label="Edit your profile">
                  {(user.name || "P").slice(0, 1).toUpperCase()}
                </button>
              </>
            ) : (
              <Link className="button button-outline button-small topbar-signin" to="/login">Sign in</Link>
            )}
          </div>
        </header>}
        <main className={`main-content${isAuthPage ? " auth-main-content" : ""}`}>
          <AppRoutes isDoctorDashboard={isDoctorDashboard} />
        </main>
        <Footer compact={compactFooter} />
        {!["/assistant", "/login", "/reception", "/beds", "/admin", "/admin/dashboard", "/hospital-admin/dashboard", "/admin/hospitals", "/dashboard", "/patient", "/my-appointment", "/calendar", "/profile", "/medical-records", "/prescriptions", "/payments", "/notifications"].includes(location.pathname) && <Chatbot />}
      </div>
    </div>
  );
}
