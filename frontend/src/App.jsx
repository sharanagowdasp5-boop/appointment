import { lazy, Suspense, useEffect } from "react";
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import Navbar from "./Components/Navbar";
import Footer from "./Components/Footer";
import LogoMark from "./Components/LogoMark";
import Home from "./Pages/Home";
import Doctors from "./Pages/Doctors";
import Login from "./Pages/Login";
import About from "./Pages/About";
import Contact from "./Pages/Contact";
import MyAppointment from "./Pages/MyAppointment";
import Appointment from "./Pages/Appointment";
import StaffDashboard from "./Pages/StaffDashboard";
const DoctorDashboard = lazy(() => import("./Pages/DoctorDashboard"));
import Chatbot from "./Components/Chatbot";
import NotificationBell from "./Components/NotificationBell";
import Privacy from "./Pages/Privacy";
import Profile from "./Pages/Profile";
import Faq from "./Pages/Faq";
import Terms from "./Pages/Terms";
import Cookies from "./Pages/Cookies";
import { useApp } from "./Context/AppContext";
import Emergency from "./Pages/Emergency";
import AppointmentCalendar from "./Pages/AppointmentCalendar";
import PatientDashboard from "./Pages/PatientDashboard";
import Hospitals from "./Pages/Hospitals";
import PatientRecords from "./Pages/PatientRecords";
import PaymentHistory from "./Pages/PaymentHistory";
import NotificationsPage from "./Pages/NotificationsPage";
import AssistantPage from "./Pages/AssistantPage";

const pageTitles = {
  about: "About MediBook",
  contact: "Contact",
  privacy: "Privacy",
  terms: "Terms",
  cookies: "Cookies",
  faq: "Help & FAQ",
  emergency: "Emergency assistance",
  profile: "Your profile",
  "my-appointment": "My appointments",
  calendar: "Appointment calendar",
  admin: "Admin dashboard",
  dashboard: "Clinician dashboard",
  patient: "Patient dashboard",
  doctors: "Find a doctor",
  hospitals: "Find hospitals",
  "medical-records": "Medical records",
  prescriptions: "My prescriptions",
  payments: "Payments & bills",
  notifications: "Notifications",
  assistant: "AI care assistant",
  login: "Sign in",
};

function PageBreadcrumbs({ pathname }) {
  if (pathname === "/" || pathname === "/login" || pathname.startsWith("/appointment/")) return null;
  const segments = pathname.split("/").filter(Boolean);
  const section = segments[0];
  if (!section) return null;
  const title = pageTitles[section] || "MediBook";
  let detail = "";
  if (section === "doctors" && segments[1]) {
    try {
      detail = decodeURIComponent(segments[1]);
    } catch {
      detail = "Specialty";
    }
  }
  return (
    <nav className="page-breadcrumbs" aria-label="Breadcrumb">
      <Link to="/">Home</Link><span aria-hidden="true">/</span>
      {detail ? <><Link to="/doctors">{title}</Link><span aria-hidden="true">/</span><span aria-current="page">{detail}</span></> : <span aria-current="page">{title}</span>}
    </nav>
  );
}

function App() {
  const { user, signOut } = useApp();
  const isAdmin = ["staff_admin", "admin", "super_admin", "hospital_admin", "receptionist"].includes(user?.role);
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => {
    const handleExpiredSession = () => {
      signOut();
      navigate("/login", { replace: true, state: { sessionExpired: true } });
    };
    window.addEventListener("medibook:session-expired", handleExpiredSession);
    return () => window.removeEventListener("medibook:session-expired", handleExpiredSession);
  }, [navigate, signOut]);
  const isAuthPage = location.pathname === "/login";
  const isDoctorDashboard = user?.role === "doctor" && location.pathname === "/dashboard";
  const compactFooter = isAuthPage || (Boolean(user) && ["/admin", "/dashboard", "/patient", "/my-appointment", "/calendar", "/profile", "/medical-records", "/prescriptions", "/payments", "/notifications", "/assistant"].includes(location.pathname));
  const portalVariant = !user ? "brand" : isAdmin ? "admin" : user.role === "doctor" ? "doctor" : "patient";
  const portalLabel = !user ? "YOUR HEALTH, IN GOOD HANDS" : isAdmin ? "ADMIN PORTAL" : user.role === "doctor" ? "DOCTOR PORTAL" : "PATIENT PORTAL";
  const portalMessage = user ? `Welcome back, ${user.name || "there"}.` : "Care that fits your life.";

  return (
    <div className={`app-shell${isAuthPage ? " auth-app-shell" : ""}${isDoctorDashboard ? " doctor-dashboard-app" : ""}`}>
      {!isAuthPage && <Navbar />}
      <div className={`page-shell${isAuthPage ? " auth-shell" : ""}${isDoctorDashboard ? " doctor-dashboard-shell" : ""}`}>
        {!isAuthPage && !isDoctorDashboard && <header className="topbar">
          <div className="topbar-copy">
            <LogoMark className="topbar-brand-mark" variant={portalVariant} />
            <div className="topbar-copy-text">
              <span className="eyebrow">{portalLabel}</span>
              <p>{portalMessage}</p>
            </div>
          </div>
          <div className="topbar-actions">
            <Link className="topbar-search button button-outline button-small" to="/doctors" aria-label="Search doctors">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="10.8" cy="10.8" r="6.8" />
                <path d="m16 16 4.5 4.5" />
              </svg>
              <span>Search doctors</span>
            </Link>
            <span className="secure-label"><span /> {isAdmin ? "Secure admin portal" : user?.role === "doctor" ? "Secure doctor portal" : "Secure patient portal"}</span>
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
          {!isDoctorDashboard && <PageBreadcrumbs pathname={location.pathname} />}
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/doctors" element={<Doctors />} />
            <Route path="/doctors/:speciality" element={<Doctors />} />
            <Route path="/login" element={user ? <Navigate to={isAdmin ? "/admin" : user.role === "patient" ? "/patient" : "/dashboard"} replace /> : <Login />} />
            <Route path="/admin/login" element={user ? <Navigate to={isAdmin ? "/admin" : "/dashboard"} replace /> : <Navigate to="/login?mode=admin" replace />} />
            <Route path="/hospitals" element={<Hospitals />} />
            <Route path="/about" element={<About />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/cookies" element={<Cookies />} />
            <Route path="/faq" element={<Faq />} />
            <Route path="/emergency" element={<Emergency />} />
            <Route path="/profile" element={user ? <Profile /> : <Navigate to="/login" replace />} />
            <Route path="/patient" element={user?.role === "patient" ? <PatientDashboard /> : <Navigate to={user ? "/dashboard" : "/login"} replace />} />
            <Route path="/calendar" element={user?.role === "patient" ? <AppointmentCalendar /> : <Navigate to={user ? "/dashboard" : "/login"} replace />} />
            <Route path="/appointment/:docId" element={<Appointment />} />
            <Route path="/my-appointment" element={user?.role === "patient" ? <MyAppointment /> : <Navigate to={user ? "/dashboard" : "/login"} replace />} />
            <Route path="/medical-records" element={user?.role === "patient" ? <PatientRecords /> : <Navigate to={user ? "/dashboard" : "/login"} replace />} />
            <Route path="/prescriptions" element={user?.role === "patient" ? <PatientRecords /> : <Navigate to={user ? "/dashboard" : "/login"} replace />} />
            <Route path="/payments" element={user?.role === "patient" ? <PaymentHistory /> : <Navigate to={user ? "/dashboard" : "/login"} replace />} />
            <Route path="/notifications" element={user?.role === "patient" ? <NotificationsPage /> : <Navigate to={user ? "/dashboard" : "/login"} replace />} />
            <Route path="/assistant" element={user?.role === "patient" ? <AssistantPage /> : <Navigate to={user ? "/dashboard" : "/login"} replace />} />
            <Route path="/dashboard" element={user?.role === "doctor" ? <Suspense fallback={<div className="loading-line page-loading">Preparing your doctor dashboard…</div>}><DoctorDashboard /></Suspense> : isAdmin ? <StaffDashboard /> : <Navigate to={user ? "/patient" : "/login"} replace />} />
            <Route path="/admin" element={user && isAdmin ? <StaffDashboard /> : <Navigate to={user ? "/dashboard" : "/login"} replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <Footer compact={compactFooter} />
        {!["/assistant", "/login"].includes(location.pathname) && <Chatbot />}
      </div>
    </div>
  );
}

export default App;
