import { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useApp } from "../contexts/AppContext";
import LogoMark from "./LogoMark";
import ThemeToggleButton from "./ThemeToggleButton";

const iconPaths = {
  home: <><path d="m3 10 9-7 9 7" /><path d="M5 9v12h14V9M9 21v-7h6v7" /></>,
  doctors: <><circle cx="10" cy="8" r="4" /><path d="M3 21v-2a7 7 0 0 1 12-4.9M18 14v7M14.5 17.5h7" /></>,
  appointments: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4M17 3v4M3 10h18M8 15h3M8 18h6" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4M17 3v4M3 10h18M8 14h2M14 14h2M8 18h2M14 18h2" /></>,
  dashboard: <><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="5" rx="1.5" /><rect x="13" y="10" width="8" height="11" rx="1.5" /><rect x="3" y="13" width="8" height="8" rx="1.5" /></>,
  emergency: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" /><path d="M12 8v8M8 12h8" /></>,
  patients: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="10" cy="7" r="4" /><path d="M20 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" /></>,
  hospital: <><path d="M3 21h18M5 21V5l7-3v19M12 8h7v13M8 7h1M8 11h1M8 15h1M15 12h1M15 16h1" /></>,
  beds: <><path d="M3 19V5m0 9h18v5M3 14h18m-14-4V8a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v2" /></>,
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

const platformAdminNavigationGroups = [
  { label: "Overview", links: [{ to: "/admin/dashboard", label: "Platform dashboard", icon: "dashboard", end: true }] },
  { label: "Care network", links: [
    { to: "/admin/hospitals", label: "Hospitals", icon: "hospital" },
    { to: "/admin/departments", label: "Departments", icon: "hospital" },
    { to: "/admin/doctors", label: "Doctor directory", icon: "doctors" },
    { to: "/admin/staff", label: "Admins & receptionists", icon: "patients" },
    { to: "/admin/patients", label: "Patients", icon: "patients" },
  ] },
  { label: "Operations", links: [
    { to: "/admin/appointments", label: "All appointments", icon: "appointments" },
    { to: "/admin/schedules", label: "Doctor schedules", icon: "calendar" },
    { to: "/admin/queue", label: "Live queues", icon: "calendar" },
    { to: "/admin/beds", label: "Bed management", icon: "beds" },
    { to: "/iot-monitoring", label: "Live IoT vitals", icon: "analytics" },
    { to: "/admin/rooms", label: "Room management", icon: "hospital" },
    { to: "/admin/admissions", label: "Admissions", icon: "records" },
    { to: "/admin/emergency", label: "Emergency requests", icon: "emergency", emergency: true },
  ] },
  { label: "Platform", links: [
    { to: "/admin/payments", label: "Payments", icon: "payments" },
    { to: "/admin/reports", label: "Reports", icon: "analytics" },
    { to: "/admin/audit", label: "Audit logs", icon: "records" },
    { to: "/admin/roles", label: "Roles & permissions", icon: "settings" },
    { to: "/admin/notifications", label: "Notifications", icon: "notifications" },
    { to: "/admin/settings", label: "Platform settings", icon: "settings" },
  ] },
];

const hospitalAdminNavigationGroups = [
  { label: "Workspace", links: [{ to: "/hospital-admin/dashboard", label: "Hospital dashboard", icon: "dashboard", end: true }] },
  { label: "Manage hospital", links: [
    { to: "/admin/hospitals", label: "Hospital profile", icon: "hospital" },
    { to: "/admin/departments", label: "Departments", icon: "hospital" },
    { to: "/admin/doctors", label: "Doctors", icon: "doctors" },
    { to: "/admin/schedules", label: "Doctor schedules", icon: "calendar" },
    { to: "/admin/staff", label: "Reception team", icon: "patients" },
    { to: "/admin/patients", label: "Patients", icon: "patients" },
  ] },
  { label: "Daily operations", links: [
    { to: "/admin/appointments", label: "Appointments", icon: "appointments" },
    { to: "/admin/queue", label: "Live queue", icon: "calendar" },
    { to: "/admin/beds", label: "Beds", icon: "beds" },
    { to: "/iot-monitoring", label: "Live IoT vitals", icon: "analytics" },
    { to: "/admin/rooms", label: "Rooms", icon: "hospital" },
    { to: "/admin/admissions", label: "Admission requests", icon: "records" },
    { to: "/admin/payments", label: "Payments", icon: "payments" },
    { to: "/admin/reports", label: "Hospital reports", icon: "analytics" },
    { to: "/admin/emergency", label: "Emergency requests", icon: "emergency", emergency: true },
    { to: "/admin/notifications", label: "Notifications", icon: "notifications" },
  ] },
];

const receptionistSidebarLinks = [
  { to: "/reception/dashboard", label: "Dashboard", mobileLabel: "Dashboard", icon: "dashboard", end: true },
  { to: "/reception/register", label: "Patient Registration", mobileLabel: "Register", icon: "patients" },
  { to: "/reception/patients", label: "Patient Directory", mobileLabel: "Patients", icon: "patients" },
  { to: "/reception/book", label: "Book Appointment", mobileLabel: "Book", icon: "appointments" },
  { to: "/reception/appointments", label: "Manage Appointments", mobileLabel: "Appointments", icon: "appointments" },
  { to: "/reception/admissions", label: "Admission Requests", mobileLabel: "Admissions", icon: "beds" },
  { to: "/reception/check-in", label: "Patient Check-in", mobileLabel: "Check-in", icon: "calendar" },
  { to: "/reception/queue", label: "Live Queue", mobileLabel: "Queue", icon: "calendar" },
  { to: "/reception/tokens", label: "Token Management", mobileLabel: "Tokens", icon: "records" },
  { to: "/reception/billing", label: "Billing", mobileLabel: "Billing", icon: "payments" },
  { to: "/reception/payments", label: "Payment Collection", mobileLabel: "Payments", icon: "payments" },
  { to: "/reception/receipts", label: "Receipts", mobileLabel: "Receipts", icon: "records" },
  { to: "/reception/emergency", label: "Emergency Registration", mobileLabel: "Emergency", icon: "emergency", emergency: true },
  { to: "/reception/notifications", label: "Notifications", mobileLabel: "Alerts", icon: "notifications" },
];

const doctorSidebarLinks = [
  { to: "/dashboard", label: "Dashboard", icon: "dashboard", end: true },
  { to: "/doctor/profile", label: "My Profile", icon: "profile" },
  { to: "/doctor/schedule", label: "My Schedule", icon: "calendar" },
  { to: "/doctor/appointments", label: "Appointments", icon: "appointments", mobileLabel: "Appointments" },
  { to: "/doctor/queue", label: "Patient Queue", icon: "calendar", mobileLabel: "Queue" },
  { to: "/doctor/patients", label: "Patient Records", icon: "patients", mobileLabel: "Patients" },
  { to: "/doctor/consultations", label: "Consultations", icon: "appointments" },
  { to: "/doctor/prescriptions", label: "Prescriptions", icon: "records" },
  { to: "/doctor/lab", label: "Laboratory Requests", icon: "records" },
  { to: "/doctor/reports", label: "Medical Reports", icon: "records", mobileLabel: "Reports" },
  { to: "/doctor/follow-ups", label: "Follow-ups", icon: "calendar" },
  { to: "/doctor/emergency", label: "Emergency Cases", icon: "emergency", emergency: true },
  { to: "/doctor/notifications", label: "Notifications", icon: "notifications" },
];

const patientSidebarLinks = [
  { to: "/patient", label: "Dashboard", icon: "dashboard", end: true },
  { to: "/patient/hospitals", label: "Find Hospitals", icon: "hospital", mobileLabel: "Hospitals" },
  { to: "/patient/beds", label: "Bed Availability", icon: "beds", mobileLabel: "Beds" },
  { to: "/patient/rooms", label: "Room Availability", icon: "hospital", mobileLabel: "Rooms" },
  { to: "/patient/facilities", label: "Hospital Facilities", icon: "hospital" },
  { to: "/patient/doctors", label: "Find Doctors", icon: "doctors", mobileLabel: "Doctors" },
  { to: "/patient/quick-book", label: "Quick Booking", icon: "appointments", mobileLabel: "Quick book" },
  { to: "/patient/bookings", label: "My Bookings", icon: "calendar", mobileLabel: "Bookings" },
  { to: "/patient/history", label: "Admission History", icon: "records" },
  { to: "/patient/departments", label: "Departments", icon: "hospital" },
  { to: "/appointment", label: "Book Appointment", icon: "appointments", mobileLabel: "Book" },
  { to: "/my-appointment", label: "My Appointments", icon: "appointments", mobileLabel: "Appointments" },
  { to: "/my-appointment#nearby-care", label: "Token Tracking", icon: "nearby", anchor: true },
  { to: "/patient/reports", label: "Medical Reports", icon: "records", mobileLabel: "Reports" },
  { to: "/prescriptions", label: "Prescriptions", icon: "records" },
  { to: "/payments", label: "Payment History", icon: "payments", mobileLabel: "Payments" },
  { to: "/patient/notifications", label: "Notifications", icon: "notifications" },
  { to: "/profile", label: "Profile", icon: "profile" },
];

const doctorNavigationGroups = [
  { label: "Your workspace", links: [doctorSidebarLinks[0], doctorSidebarLinks[1], doctorSidebarLinks[2], doctorSidebarLinks[3]] },
  { label: "MediFlow AI & IoT", links: [
    { to: "/doctor/ai-copilot", label: "AI Copilot & Voice", icon: "assistant" },
    { to: "/iot-monitoring", label: "Live IoT Vitals", icon: "analytics" },
  ] },
  { label: "Clinical tools", links: [doctorSidebarLinks[4], doctorSidebarLinks[5], doctorSidebarLinks[6]] },
  { label: "Practice", links: [doctorSidebarLinks[7], doctorSidebarLinks[8], doctorSidebarLinks[9], doctorSidebarLinks[10], doctorSidebarLinks[11]] },
];

const nurseSidebarLinks = [
  { to: "/nurse/dashboard", label: "Nurse Dashboard", mobileLabel: "Dashboard", icon: "dashboard", end: true },
  { to: "/nurse/appointments", label: "Appointments", mobileLabel: "Appointments", icon: "appointments" },
  { to: "/nurse/admissions", label: "Admission Requests", mobileLabel: "Admissions", icon: "records" },
  { to: "/nurse/beds", label: "Bed Availability", mobileLabel: "Beds", icon: "beds" },
  { to: "/iot-monitoring", label: "Live IoT Vitals", mobileLabel: "Vitals", icon: "analytics" },
  { to: "/nurse/emergency", label: "Emergency Queue", mobileLabel: "Emergency", icon: "emergency", emergency: true },
  { to: "/profile", label: "My Profile", mobileLabel: "Profile", icon: "profile" },
];

const patientNavigationGroups = [
  { label: "Overview", links: [patientSidebarLinks[0]] },
  { label: "Hospitals & admissions", links: patientSidebarLinks.slice(1, 10) },
  { label: "Appointments", links: [patientSidebarLinks[10], patientSidebarLinks[11], patientSidebarLinks[12]] },
  { label: "Your health", links: patientSidebarLinks.slice(13) },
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

function handleAdminNavigationWheel(event) {
  const navigation = event.currentTarget;
  if (navigation.scrollWidth <= navigation.clientWidth) return;

  const delta = event.shiftKey
    ? event.deltaY || event.deltaX
    : event.deltaX || event.deltaY;
  if (!delta) return;

  const multiplier = event.deltaMode === 1
    ? 16
    : event.deltaMode === 2
      ? navigation.clientWidth
      : 1;
  navigation.scrollLeft += delta * multiplier;
  if (event.shiftKey || !event.deltaX) event.preventDefault();
}

export default function Navbar({
  adminSidebarOpen = false,
  adminSidebarToggleRef,
  onToggleAdminSidebar,
  onCloseAdminSidebar,
  responsiveSidebarOpen = false,
  onCloseResponsiveSidebar,
}) {
  const { user, signOut } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const [doctorMenuOpen, setDoctorMenuOpen] = useState(false);
  const [adminSearch, setAdminSearch] = useState("");
  const isReceptionist = user?.role === "receptionist";
  const isNurse = user?.role === "nurse";
  const isAdmin = ["staff_admin", "admin", "super_admin", "hospital_admin"].includes(user?.role);
  const isHospitalAdmin = user?.role === "hospital_admin";
  const adminNavigationGroups = isHospitalAdmin ? hospitalAdminNavigationGroups : platformAdminNavigationGroups;
  const adminSidebarLinks = adminNavigationGroups.flatMap((group) => group.links);
  const isDoctor = user?.role === "doctor";
  const isDoctorDashboard = isDoctor && location.pathname === "/dashboard";
  const isPatient = user?.role === "patient";
  const portal = isReceptionist
    ? { variant: "admin", label: "Reception desk" }
    : isNurse
      ? { variant: "doctor", label: "Nurse station" }
    : isAdmin
      ? { variant: "admin", label: isHospitalAdmin ? "Hospital admin" : "Super Admin" }
    : isDoctor
      ? { variant: "doctor", label: "Doctor portal" }
      : user
        ? { variant: "patient", label: "Patient portal" }
        : { variant: "brand", label: "Care" };

  const homeLink = { to: "/", label: "Home", icon: "home", end: true };
  const doctorLink = { to: "/doctors", label: "Find a doctor", mobileLabel: "Doctors", icon: "doctors" };
  const appointmentLink = { to: "/my-appointment", label: "My appointments", mobileLabel: "Appointments", icon: "appointments" };
  const calendarLink = { to: "/calendar", label: "Calendar", icon: "calendar" };
  const dashboardLink = isReceptionist
    ? { to: "/reception", label: "Reception desk", mobileLabel: "Dashboard", icon: "dashboard", end: true }
    : isNurse
      ? { to: "/nurse/dashboard", label: "Nurse station", mobileLabel: "Dashboard", icon: "dashboard", end: true }
    : isAdmin
      ? { to: isHospitalAdmin ? "/hospital-admin/dashboard" : "/admin/dashboard", label: isHospitalAdmin ? "Hospital dashboard" : "Platform dashboard", mobileLabel: "Dashboard", icon: "dashboard" }
    : isDoctor
      ? { to: "/dashboard", label: "Dashboard", mobileLabel: "Dashboard", icon: "dashboard" }
      : { to: "/patient", label: "Dashboard", mobileLabel: "Dashboard", icon: "dashboard", end: true };
  const bedManagementLink = { to: "/beds", label: "Bed management", mobileLabel: "Beds", icon: "beds" };
  const profileLink = { to: "/profile", label: "My profile", mobileLabel: "Profile", icon: "profile" };
  const emergencyLink = { to: "/emergency", label: "Emergency assistance", mobileLabel: "Emergency", icon: "emergency", emergency: true };
  const aboutLink = { to: "/about", label: "About MediBook", icon: "about" };
  const contactLink = { to: "/contact", label: "Contact support", icon: "contact" };
  const loginLink = { to: "/login", label: "Sign in", mobileLabel: "Sign in", icon: "login" };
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

  const primaryLinks = isReceptionist
    ? receptionistSidebarLinks
    : isNurse
      ? nurseSidebarLinks
    : isAdmin
      ? [dashboardLink, doctorLink]
    : isDoctor
      ? [homeLink, dashboardLink]
      : isPatient
        ? [dashboardLink, doctorLink, appointmentLink, calendarLink]
        : [homeLink, doctorLink];
  const mobileLinks = isReceptionist
    ? [...receptionistSidebarLinks.filter((item) => item.to !== "/beds"), profileLink]
    : isNurse
      ? [nurseSidebarLinks[0], nurseSidebarLinks[3], nurseSidebarLinks[4], nurseSidebarLinks[5]]
    : isAdmin
      ? [dashboardLink, doctorLink, emergencyLink, profileLink]
    : isDoctor
      ? [doctorSidebarLinks[0], doctorSidebarLinks[1], doctorSidebarLinks[4], doctorSidebarLinks[10]]
      : isPatient
        ? [dashboardLink, doctorLink, appointmentLink, emergencyLink]
        : [homeLink, doctorLink, emergencyLink, loginLink];
  const moreLinks = isReceptionist
    ? [bedManagementLink, emergencyLink, aboutLink, contactLink]
    : isNurse
      ? [nurseSidebarLinks[1], nurseSidebarLinks[2], nurseSidebarLinks[6], aboutLink, contactLink]
    : isPatient
    ? patientSidebarLinks.filter((item) => !mobileLinks.some((mobileItem) => mobileItem.to === item.to))
    : isDoctor
      ? [...doctorSidebarLinks.filter((item) => ![doctorSidebarLinks[0], doctorSidebarLinks[1], doctorSidebarLinks[4], doctorSidebarLinks[10]].includes(item)), aboutLink, contactLink]
    : [
      ...(isAdmin ? [bedManagementLink] : []),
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

  if (!user) {
    return (
      <header className="sticky top-0 z-50 border-b border-slate-200/90 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/95">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link className="flex shrink-0 items-center gap-2.5 text-slate-900 dark:text-white" to="/" aria-label="MediBook Care home">
            <LogoMark className="h-9 w-9 shrink-0" />
            <div className="flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-['Plus_Jakarta_Sans',sans-serif] text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                MediBook
              </span>
              <span className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                Care
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-1 lg:flex" aria-label="Main navigation">
            {[
              { to: "/", label: "Home", end: true },
              { to: "/doctors", label: "Doctors" },
              { to: "/hospitals", label: "Hospitals" },
              { to: "/iot-monitoring", label: "Live IoT" },
              { to: "/guest-booking", label: "Guest Pass" },
            ].map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                    : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white"
                }`}
              >
                {item.label}
              </NavLink>
            ))}
            <NavLink
              to="/emergency"
              className={({ isActive }) => `whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                isActive
                  ? "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                  : "text-rose-600 hover:bg-rose-50/80 dark:text-rose-400 dark:hover:bg-rose-950/40"
              }`}
            >
              Emergency
            </NavLink>
          </nav>

          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            <ThemeToggleButton />
            <Link
              className="hidden h-10 shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 sm:inline-flex dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800"
              to="/login"
            >
              Sign in
            </Link>
            <Link
              className="hidden h-10 shrink-0 items-center justify-center whitespace-nowrap rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 sm:inline-flex"
              to="/appointment"
            >
              Book appointment
            </Link>
            <button
              ref={adminSidebarToggleRef}
              type="button"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 lg:hidden dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              aria-label={moreOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={moreOpen}
              aria-controls="public-mobile-menu"
              onClick={() => setMoreOpen((open) => !open)}
            >
              <NavigationIcon name={moreOpen ? "close" : "menu"} className="h-5 w-5" />
            </button>
          </div>
        </div>

        <nav
          className={`${moreOpen ? "grid" : "hidden"} gap-1 border-t border-slate-200 bg-white px-4 py-3 lg:hidden dark:border-slate-800 dark:bg-slate-950`}
          id="public-mobile-menu"
          aria-label="Mobile navigation"
          hidden={!moreOpen}
        >
          {[
            { to: "/", label: "Home", end: true },
            { to: "/doctors", label: "Find Doctors" },
            { to: "/hospitals", label: "Partner Hospitals" },
            { to: "/iot-monitoring", label: "Live IoT Monitoring" },
            { to: "/guest-booking", label: "Guest OTP & QR Pass" },
            { to: "/about", label: "About Us" },
            { to: "/contact", label: "Contact Support" },
          ].map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium ${
                isActive
                  ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                  : "text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-900"
              }`}
            >
              {item.label}
            </NavLink>
          ))}
          <NavLink
            className="flex min-h-[44px] items-center rounded-lg px-3 text-sm font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
            to="/emergency"
          >
            Emergency Assistance
          </NavLink>
          <div className="mt-2 grid grid-cols-2 gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <Link
              to="/login"
              className="flex min-h-[44px] items-center justify-center rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Sign in
            </Link>
            <Link
              className="flex min-h-[44px] items-center justify-center rounded-lg bg-blue-600 px-3 text-sm font-semibold text-white"
              to="/appointment"
            >
              Book visit
            </Link>
          </div>
        </nav>
      </header>
    );
  }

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
      {isAdmin && <header className="admin-top-navbar">
        <button
          type="button"
          className="admin-mobile-sidebar-toggle"
          aria-label={adminSidebarOpen ? "Close admin navigation" : "Open admin navigation"}
          aria-controls="admin-sidebar"
          aria-expanded={adminSidebarOpen}
          onClick={onToggleAdminSidebar}
        >
          <NavigationIcon name={adminSidebarOpen ? "close" : "menu"} />
        </button>
        <Link className="admin-top-brand" to={dashboardLink.to} aria-label={`MediBook ${dashboardLink.label}`}>
          <LogoMark className="admin-top-brand-mark" variant="admin" />
          <span><strong>MediBook</strong><small>{isHospitalAdmin ? "Hospital workspace" : "Platform workspace"}</small></span>
        </Link>
        <nav className="admin-top-links" aria-label="Admin modules" onWheel={handleAdminNavigationWheel}>
          {adminSidebarLinks.map((item) => {
            const active = location.pathname === item.to || (item.to === "/admin/hospitals" && location.pathname.startsWith("/admin/hospitals/"));
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`admin-top-link${active ? " active" : ""}`}
                aria-current={active ? "page" : undefined}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <form className="admin-global-search" role="search" onSubmit={(event) => {
          event.preventDefault();
          const query = adminSearch.trim();
          navigate(query ? `/admin/doctors?search=${encodeURIComponent(query)}` : "/admin/doctors");
        }}>
          <label>
            <span className="sr-only">Search doctors</span>
            <input value={adminSearch} onChange={(event) => setAdminSearch(event.target.value)} placeholder="Search doctors…" />
          </label>
          <button type="submit" aria-label="Search"><NavigationIcon name="nearby" /></button>
        </form>
        <div className="flex items-center gap-2">
          <ThemeToggleButton />
          <button type="button" className="admin-top-signout" onClick={logout}>Sign out</button>
        </div>
      </header>}
      {isAdmin && adminSidebarOpen && <button
        type="button"
        className="admin-sidebar-backdrop"
        aria-label="Close admin navigation"
        onClick={onCloseAdminSidebar}
      />}
      {responsiveSidebarOpen && <button
      type="button"
      className="portal-sidebar-backdrop"
      aria-label="Close navigation"
      onClick={onCloseResponsiveSidebar}
      />}
      <aside
      id={isAdmin ? "admin-sidebar" : isDoctorDashboard ? "doctor-sidebar" : user ? "portal-sidebar" : undefined}
      className={`sidebar${isReceptionist ? ` sidebar-admin sidebar-receptionist${responsiveSidebarOpen ? " responsive-sidebar-open" : ""}` : isAdmin ? ` sidebar-admin sidebar-admin-responsive${adminSidebarOpen ? " sidebar-mobile-open" : ""}` : isDoctor ? ` sidebar-doctor${isDoctorDashboard && doctorMenuOpen ? " mobile-open" : ""}${responsiveSidebarOpen ? " responsive-sidebar-open" : ""}` : isPatient ? ` sidebar-patient${responsiveSidebarOpen ? " responsive-sidebar-open" : ""}` : ""}`}
      >
        {isReceptionist ? (
          <>
            <div className="admin-sidebar-header">
              <Link to="/reception" className="admin-sidebar-brand" aria-label="MediBook reception desk">
                <LogoMark className="admin-sidebar-logo" variant="admin" />
                <strong>MEDIBOOK RECEPTION</strong>
              </Link>
              <span className="admin-online-badge"><span />Active</span>
            </div>
            <nav className="sidebar-navigation admin-sidebar-navigation" aria-label="Reception navigation">
              <span className="sidebar-label">RECEPTION MENU</span>
              <div className="side-links">
                {receptionistSidebarLinks.map((item) => <NavigationLink key={item.to} item={item} onNavigate={onCloseResponsiveSidebar} />)}
              </div>
            </nav>
          </>
        ) : isNurse ? (
          <>
            <div className="doctor-sidebar-header">
              <Link to="/nurse/dashboard" className="doctor-sidebar-brand" aria-label="MediBook nurse station">
                <LogoMark className="doctor-sidebar-logo" variant="doctor" />
                <span><strong>MediBook</strong><small>Nurse station</small></span>
              </Link>
              <span className="doctor-sidebar-status"><i />On duty</span>
            </div>
            <nav className="sidebar-navigation doctor-sidebar-navigation" aria-label="Nurse navigation">
              <div className="sidebar-section">
                <span className="sidebar-label">WARD &amp; CARE</span>
                <div className="side-links">
                  {nurseSidebarLinks.map((item) => <NavigationLink key={item.to} item={item} onNavigate={onCloseResponsiveSidebar} />)}
                </div>
              </div>
            </nav>
          </>
        ) : isAdmin ? (
          <>
            <div className="admin-sidebar-header">
              <Link to={dashboardLink.to} className="admin-sidebar-brand" aria-label={`MediBook ${dashboardLink.label}`}>
                <LogoMark className="admin-sidebar-logo" variant="admin" />
                <strong>{isHospitalAdmin ? "MEDIBOOK HOSPITAL ADMIN" : "MEDIBOOK SUPER ADMIN"}</strong>
              </Link>
              <span className="admin-online-badge" aria-label="Admin status: active" title="Admin status: active"><span />Active</span>
              <button
                type="button"
                className="admin-sidebar-control admin-sidebar-close-control"
                aria-label="Close admin navigation"
                onClick={onCloseAdminSidebar}
              >
                <NavigationIcon name="close" className="side-icon" />
              </button>
            </div>
            <nav className="sidebar-navigation admin-sidebar-navigation" aria-label="Admin navigation">
              {adminNavigationGroups.map((group) => <div className="sidebar-section" key={group.label}>
                <span className="sidebar-label">{group.label}</span>
                <div className="side-links">
                  {group.links.map((item) => {
                    const active = location.pathname === item.to || (item.to === "/admin/hospitals" && location.pathname.startsWith("/admin/hospitals/"));
                    return <Link
                      key={item.to}
                      to={item.to}
                      className={`side-link admin-side-link${active ? " active" : ""}${item.emergency ? " admin-emergency-link" : ""}`}
                      aria-current={active ? "page" : undefined}
                      title={item.label}
                      onClick={() => {
                        setMoreOpen(false);
                        onCloseAdminSidebar?.();
                      }}
                    >
                      <NavigationIcon name={item.icon} className="side-icon" />
                      <span className="admin-side-link-label">{item.label}</span>
                    </Link>;
                  })}
                </div>
              </div>)}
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
                      if (!isDoctorDashboard) onCloseResponsiveSidebar?.();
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
                    {group.links.map((item) => <NavigationLink item={item} key={item.to} onNavigate={onCloseResponsiveSidebar} />)}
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
              <div className="sidebar-account" title={isAdmin ? user.name : undefined}>
                <span className="sidebar-avatar">{(user.name || "M").slice(0, 1).toUpperCase()}</span>
                <span><strong>{user.name || "MediBook user"}</strong><small>{portal.label}</small></span>
              </div>
              <button type="button" className="side-link signout-link" aria-label="Sign out" title="Sign out" onClick={logout}>
                <NavigationIcon name="logout" className="side-icon" /><span className="admin-signout-label">Sign out</span>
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
