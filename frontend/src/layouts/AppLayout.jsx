import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import Chatbot from "../Components/Chatbot";
import Footer from "../Components/Footer";
import LogoMark from "../Components/LogoMark";
import Navbar from "../Components/Navbar";
import NotificationBell from "../Components/NotificationBell";
import ThemeToggleButton from "../Components/ThemeToggleButton";
import { useApp } from "../contexts/AppContext";
import { isAdminRole, isPlatformAdminRole } from "../services/roleRouting";
import AppRoutes from "../routes/AppRoutes";

export default function AppLayout() {
  const { user, signOut } = useApp();
  const isReceptionist = user?.role === "receptionist";
  const isDoctor = user?.role === "doctor";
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
  const isNurse = user?.role === "nurse";
  const compactFooter = isAuthPage || (Boolean(user) && ["/admin", "/admin/dashboard", "/hospital-admin/dashboard", "/admin/hospitals", "/beds", "/reception", "/dashboard", "/patient", "/nurse/dashboard", "/my-appointment", "/calendar", "/profile", "/medical-records", "/prescriptions", "/payments", "/notifications", "/assistant", "/iot-monitoring", "/doctor/ai-copilot"].includes(location.pathname));
  const portalVariant = !user ? "brand" : isAdmin || isReceptionist ? "admin" : isDoctor || isNurse ? "doctor" : "patient";
  const portalLabel = !user ? "YOUR HEALTH, IN GOOD HANDS" : isReceptionist ? "RECEPTION DESK" : isNurse ? "NURSE STATION" : isAdmin ? (isPlatformAdmin ? "SUPER ADMIN" : "HOSPITAL ADMIN") : isDoctor ? "DOCTOR PORTAL" : "PATIENT PORTAL";
  const portalMessage = user ? `Welcome back, ${user.name || "there"}.` : "Care that fits your life.";

  return (
    <div className={`app-shell${!user ? " public-app-shell" : ""}${user?.role === "patient" ? " patient-app-shell" : ""}${isReceptionist ? " receptionist-app-shell" : ""}${isNurse ? " nurse-app-shell" : ""}${isAuthPage ? " auth-app-shell" : ""}${isDoctorDashboard ? " doctor-dashboard-app" : ""}`}>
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
          <div className="topbar-copy min-w-0">
            <LogoMark className="topbar-brand-mark shrink-0" variant={portalVariant} />
            <div className="topbar-copy-text min-w-0">
              <span className="eyebrow">{portalLabel}</span>
              <p className="truncate">{portalMessage}</p>
            </div>
          </div>
          <div className="topbar-actions flex shrink-0 items-center gap-2.5 sm:gap-3">
            {!isAdmin && !isDoctorDashboard && <button
              ref={responsiveSidebarToggleRef}
              type="button"
              className="responsive-sidebar-toggle min-h-[40px] min-w-[40px]"
              aria-label={responsiveSidebarOpen ? "Close navigation" : "Open navigation"}
              aria-controls="portal-sidebar"
              aria-expanded={responsiveSidebarOpen}
              onClick={() => setResponsiveSidebarOpen((open) => !open)}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                {responsiveSidebarOpen ? <path d="m6 6 12 12M18 6 6 18" /> : <path d="M4 6h16M4 12h16M4 18h16" />}
              </svg>
            </button>}
            <Link className="hidden h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:border-blue-300 hover:text-blue-600 md:inline-flex dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-blue-500" to="/doctors" aria-label="Search doctors">
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="10.8" cy="10.8" r="6.8" />
                <path d="m16 16 4.5 4.5" />
              </svg>
              <span>Search doctors</span>
            </Link>
            <ThemeToggleButton />
            {user ? (
              <>
                <NotificationBell user={user} />
                <button className="avatar-button shrink-0" onClick={() => navigate("/profile")} aria-label="Edit your profile">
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
