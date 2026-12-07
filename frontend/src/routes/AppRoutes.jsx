import { lazy, Suspense } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import About from "../pages/About";
import Appointment from "../pages/Appointment";
import AppointmentCalendar from "../pages/AppointmentCalendar";
import AssistantPage from "../pages/AssistantPage";
import BedManagement from "../pages/BedManagement";
import Contact from "../pages/Contact";
import Cookies from "../pages/Cookies";
import Doctors from "../pages/Doctors";
import Emergency from "../pages/Emergency";
import Faq from "../pages/Faq";
import Home from "../pages/Home";
import Hospitals from "../pages/Hospitals";
import Login from "../pages/Login";
import MyAppointment from "../pages/MyAppointment";
import NotificationsPage from "../pages/NotificationsPage";
import PatientDashboard from "../pages/PatientDashboard";
import PatientRecords from "../pages/PatientRecords";
import PaymentHistory from "../pages/PaymentHistory";
import Privacy from "../pages/Privacy";
import Profile from "../pages/Profile";
import ReceptionistDashboard from "../pages/ReceptionistDashboard";
import StaffDashboard from "../pages/StaffDashboard";
import Terms from "../pages/Terms";
import { useApp } from "../contexts/AppContext";
import { getRoleDashboard, isAdminRole } from "../services/roleRouting";
import PortalPageShell from "../components/PortalPageShell";
import AdminDepartments from "../pages/AdminDepartments";
import AdminDoctors from "../pages/AdminDoctors";

const DoctorDashboard = lazy(() => import("../pages/DoctorDashboard"));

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
  reception: "Reception desk",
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
  beds: "Bed management",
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

export default function AppRoutes({ isDoctorDashboard }) {
  const { user } = useApp();
  const isReceptionist = user?.role === "receptionist";
  const isAdmin = isAdminRole(user?.role);
  const location = useLocation();
  const portalRoutes = new Set([
    "/admin", "/dashboard", "/patient", "/reception", "/beds",
    "/my-appointment", "/calendar", "/profile", "/medical-records",
    "/prescriptions", "/payments", "/notifications", "/assistant",
  ]);

  const moduleShell = (portal, title, description, children, targetId) => (
    <PortalPageShell portal={portal} title={title} description={description} eyebrow={`${portal} module`} targetId={targetId}>
      {children}
    </PortalPageShell>
  );

  const adminOnly = (element) => user && isAdmin ? element : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />;
  const doctorOnly = (element) => user?.role === "doctor" ? element : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />;
  const patientOnly = (element) => user?.role === "patient" ? element : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />;
  const receptionistOnly = (element) => isReceptionist ? element : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />;

  return <>
    {user && portalRoutes.has(location.pathname)
      ? null
      : <PageBreadcrumbs pathname={location.pathname} />}
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/doctors" element={<Doctors />} />
      <Route path="/doctors/:speciality" element={<Doctors />} />
      <Route path="/login" element={user ? <Navigate to={getRoleDashboard(user.role)} replace /> : <Login />} />
      <Route path="/admin/login" element={user ? <Navigate to={getRoleDashboard(user.role)} replace /> : <Navigate to="/login?mode=admin" replace />} />
      <Route path="/hospitals" element={<Hospitals />} />
      <Route path="/about" element={<About />} />
      <Route path="/contact" element={<Contact />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/terms" element={<Terms />} />
      <Route path="/cookies" element={<Cookies />} />
      <Route path="/faq" element={<Faq />} />
      <Route path="/emergency" element={<Emergency />} />
      <Route path="/beds" element={user && (isAdmin || isReceptionist) ? <BedManagement /> : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />} />
      <Route path="/profile" element={user ? <Profile /> : <Navigate to="/login" replace />} />
      <Route path="/patient" element={user?.role === "patient" ? <PatientDashboard /> : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />} />
      <Route path="/calendar" element={user?.role === "patient" ? <AppointmentCalendar /> : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />} />
      <Route path="/appointment/:docId" element={<Appointment />} />
      <Route path="/my-appointment" element={user?.role === "patient" ? <MyAppointment /> : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />} />
      <Route path="/medical-records" element={user?.role === "patient" ? <PatientRecords /> : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />} />
      <Route path="/prescriptions" element={user?.role === "patient" ? <PatientRecords /> : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />} />
      <Route path="/payments" element={user?.role === "patient" ? <PaymentHistory /> : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />} />
      <Route path="/notifications" element={user?.role === "patient" ? <NotificationsPage /> : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />} />
      <Route path="/assistant" element={user?.role === "patient" ? <AssistantPage /> : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />} />
      <Route path="/dashboard" element={user?.role === "doctor" ? <Suspense fallback={<div className="loading-line page-loading">Preparing your doctor dashboard…</div>}><DoctorDashboard /></Suspense> : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />} />
      <Route path="/admin" element={user && isAdmin ? <StaffDashboard /> : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />} />
      <Route path="/reception" element={receptionistOnly(moduleShell("Receptionist", "Reception Dashboard", "Manage arrivals, appointments, queues, and cash collections.", <ReceptionistDashboard />))} />
      <Route path="/reception/dashboard" element={receptionistOnly(moduleShell("Receptionist", "Reception Dashboard", "Today's reception operations and hospital activity.", <ReceptionistDashboard />, "reception-overview"))} />
      <Route path="/reception/register" element={receptionistOnly(moduleShell("Receptionist", "Patient Registration", "Register a patient and create the initial appointment record.", <ReceptionistDashboard />, "reception-check-in"))} />
      <Route path="/reception/patients" element={receptionistOnly(moduleShell("Receptionist", "Patient Directory", "Search and review patients registered at this hospital.", <ReceptionistDashboard />, "reception-appointments"))} />
      <Route path="/reception/book" element={receptionistOnly(moduleShell("Receptionist", "Book Appointment", "Create or assign an appointment with an available clinician.", <ReceptionistDashboard />, "reception-appointments"))} />
      <Route path="/reception/appointments" element={receptionistOnly(moduleShell("Receptionist", "Manage Appointments", "Review today's visits and update reception workflow.", <ReceptionistDashboard />, "reception-appointments"))} />
      <Route path="/reception/availability" element={receptionistOnly(moduleShell("Receptionist", "Doctor Availability", "Review clinician availability and today's openings.", <Doctors />))} />
      <Route path="/reception/check-in" element={receptionistOnly(moduleShell("Receptionist", "Patient Check-in", "Verify an appointment and register patient arrival.", <ReceptionistDashboard />, "reception-check-in"))} />
      <Route path="/reception/queue" element={receptionistOnly(moduleShell("Receptionist", "Live Queue", "Monitor live tokens and waiting patients.", <ReceptionistDashboard />, "reception-queue"))} />
      <Route path="/reception/tokens" element={receptionistOnly(moduleShell("Receptionist", "Token Management", "Track queue numbers and patient serving status.", <ReceptionistDashboard />, "reception-queue"))} />
      <Route path="/reception/billing" element={receptionistOnly(moduleShell("Receptionist", "Billing", "Review appointment billing status.", <ReceptionistDashboard />, "reception-cash"))} />
      <Route path="/reception/payments" element={receptionistOnly(moduleShell("Receptionist", "Payment Collection", "Collect verified cash payments from patients.", <ReceptionistDashboard />, "reception-cash"))} />
      <Route path="/reception/receipts" element={receptionistOnly(moduleShell("Receptionist", "Receipts", "Review payment receipts and collection records.", <ReceptionistDashboard />, "reception-cash"))} />
      <Route path="/reception/emergency" element={receptionistOnly(moduleShell("Receptionist", "Emergency Registration", "Register and coordinate urgent care arrivals.", <Emergency />))} />
      <Route path="/reception/notifications" element={receptionistOnly(moduleShell("Receptionist", "Notifications", "Review reception alerts and queue updates.", <ReceptionistDashboard />))} />

      <Route path="/admin/dashboard" element={adminOnly(moduleShell("Admin", "Dashboard", "Hospital operations, care teams, appointments, and payments.", <StaffDashboard />, "admin-overview"))} />
      <Route path="/admin/doctors" element={adminOnly(moduleShell("Admin", "Doctor Directory", "Create, edit, search, and manage clinicians assigned to this hospital.", <AdminDoctors />))} />
      <Route path="/admin/staff" element={adminOnly(moduleShell("Admin", "Staff Management", "Manage receptionists, administrators, assignments, and account access.", <StaffDashboard />, "admin-locations"))} />
      <Route path="/admin/patients" element={adminOnly(moduleShell("Admin", "Patients", "Search patient accounts, records, and account status.", <StaffDashboard />, "admin-patients"))} />
      <Route path="/admin/departments" element={adminOnly(moduleShell("Admin", "Departments & Specialties", "Create departments, manage specialties, and assign multiple doctors.", <AdminDepartments />))} />
      <Route path="/admin/appointments" element={adminOnly(moduleShell("Admin", "Appointments", "Search, manage, reschedule, export, and complete hospital appointments.", <StaffDashboard />, "admin-appointments"))} />
      <Route path="/admin/schedules" element={adminOnly(moduleShell("Admin", "Doctor Schedules", "Review clinician availability and appointment slots.", <StaffDashboard />, "admin-locations"))} />
      <Route path="/admin/queue" element={adminOnly(moduleShell("Admin", "Live Queue", "Monitor real-time clinic token flow and waiting patients.", <StaffDashboard />, "admin-queues"))} />
      <Route path="/admin/beds" element={adminOnly(moduleShell("Admin", "Bed Management", "Manage individual beds and occupancy status.", <BedManagement />))} />
      <Route path="/admin/rooms" element={adminOnly(moduleShell("Admin", "Room Management", "Review bed rooms and hospital bed capacity.", <BedManagement />))} />
      <Route path="/admin/pharmacy" element={adminOnly(moduleShell("Admin", "Pharmacy", "Review prescription and medication service activity.", <StaffDashboard />, "admin-appointments"))} />
      <Route path="/admin/laboratory" element={adminOnly(moduleShell("Admin", "Laboratory", "Review laboratory reports and clinical document activity.", <StaffDashboard />, "admin-medical-records"))} />
      <Route path="/admin/ambulance" element={adminOnly(moduleShell("Admin", "Ambulance", "Monitor ambulance and emergency transport requests.", <StaffDashboard />, "admin-emergencies"))} />
      <Route path="/admin/emergency" element={adminOnly(moduleShell("Admin", "Emergency Management", "Monitor emergency and ambulance requests.", <StaffDashboard />, "admin-emergencies"))} />
      <Route path="/admin/billing" element={adminOnly(moduleShell("Admin", "Billing", "Review payment charges and billing records.", <StaffDashboard />, "admin-payments"))} />
      <Route path="/admin/payments" element={adminOnly(moduleShell("Admin", "Payments", "Verify collections, cash payments, and refunds.", <StaffDashboard />, "admin-payments"))} />
      <Route path="/admin/reports" element={adminOnly(moduleShell("Admin", "Reports", "Review analytics, demand, and hospital performance.", <StaffDashboard />, "admin-analytics"))} />
      <Route path="/admin/audit" element={adminOnly(moduleShell("Admin", "Audit Logs", "Audit records are written for administrative actions and exports.", <StaffDashboard />, "admin-overview"))} />
      <Route path="/admin/notifications" element={adminOnly(moduleShell("Admin", "Notifications", "Review hospital operations and account alerts.", <NotificationsPage />))} />
      <Route path="/admin/settings" element={adminOnly(moduleShell("Admin", "Settings", "Configure hospital contacts, bed totals, and portal operations.", <StaffDashboard />, "admin-settings"))} />

      <Route path="/doctor/profile" element={doctorOnly(moduleShell("Doctor", "My Profile", "Review and update your clinician profile.", <Profile />))} />
      <Route path="/doctor/schedule" element={doctorOnly(moduleShell("Doctor", "My Schedule", "Publish appointment times and manage availability.", <DoctorDashboard />, "doctor-availability"))} />
      <Route path="/doctor/appointments" element={doctorOnly(moduleShell("Doctor", "Appointments", "Manage your visit requests and scheduled care.", <DoctorDashboard />, "doctor-appointments"))} />
      <Route path="/doctor/queue" element={doctorOnly(moduleShell("Doctor", "Patient Queue", "Track live tokens and patient flow.", <DoctorDashboard />, "doctor-queue"))} />
      <Route path="/doctor/patients" element={doctorOnly(moduleShell("Doctor", "Patient Records", "Review patients from your clinical history.", <DoctorDashboard />, "doctor-patients"))} />
      <Route path="/doctor/consultations" element={doctorOnly(moduleShell("Doctor", "Consultations", "Review and conduct upcoming and completed consultations.", <DoctorDashboard />, "doctor-appointments"))} />
      <Route path="/doctor/diagnosis" element={doctorOnly(moduleShell("Doctor", "Diagnosis", "Review diagnoses and clinical notes attached to consultations.", <DoctorDashboard />, "doctor-records"))} />
      <Route path="/doctor/prescriptions" element={doctorOnly(moduleShell("Doctor", "Prescriptions", "Create and review secure prescription records.", <DoctorDashboard />, "doctor-prescriptions"))} />
      <Route path="/doctor/lab" element={doctorOnly(moduleShell("Doctor", "Laboratory Requests", "Review laboratory-result files and clinical notes.", <DoctorDashboard />, "doctor-records"))} />
      <Route path="/doctor/reports" element={doctorOnly(moduleShell("Doctor", "Medical Reports", "Review scan reports and uploaded patient documents.", <DoctorDashboard />, "doctor-records"))} />
      <Route path="/doctor/follow-ups" element={doctorOnly(moduleShell("Doctor", "Follow-ups", "Track follow-up visits and recent appointment status.", <DoctorDashboard />, "doctor-appointments"))} />
      <Route path="/doctor/emergency" element={doctorOnly(moduleShell("Doctor", "Emergency Cases", "Review and coordinate urgent patient requests.", <Emergency />))} />
      <Route path="/doctor/notifications" element={doctorOnly(moduleShell("Doctor", "Notifications", "Review clinician alerts and appointment updates.", <NotificationsPage />))} />

      <Route path="/patient/hospitals" element={patientOnly(moduleShell("Patient", "Find Hospitals", "Browse verified care locations.", <Hospitals />))} />
      <Route path="/patient/doctors" element={patientOnly(moduleShell("Patient", "Find Doctors", "Find an available clinician and book care.", <Doctors />))} />
      <Route path="/patient/departments" element={patientOnly(moduleShell("Patient", "Departments", "Explore hospital departments and specialties.", <Hospitals />))} />
      <Route path="/patient/reports" element={patientOnly(moduleShell("Patient", "Medical Reports", "View and manage medical-report files.", <PatientRecords />))} />
      <Route path="/patient/notifications" element={patientOnly(moduleShell("Patient", "Notifications", "Review appointment and account notifications.", <NotificationsPage />))} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </>;
}
