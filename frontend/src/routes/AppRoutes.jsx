import { lazy, Suspense } from "react";
import { m } from "framer-motion";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import About from "../Pages/About";
import Appointment from "../Pages/Appointment";
import AppointmentCalendar from "../Pages/AppointmentCalendar";
import AssistantPage from "../Pages/AssistantPage";
import BedManagement from "../Pages/BedManagement";
import AdmissionManagement from "../Pages/AdmissionManagement";
import Contact from "../Pages/Contact";
import Cookies from "../Pages/Cookies";
import Doctors from "../Pages/Doctors";
import Emergency from "../Pages/Emergency";
import Faq from "../Pages/Faq";
import Home from "../Pages/Home";
import Hospitals from "../Pages/Hospitals";
import Login from "../Pages/Login";
import MyAppointment from "../Pages/MyAppointment";
import NotificationsPage from "../Pages/NotificationsPage";
import PatientDashboard from "../Pages/PatientDashboard";
import PatientRecords from "../Pages/PatientRecords";
import PaymentHistory from "../Pages/PaymentHistory";
import PatientAdmissions from "../Pages/PatientAdmissions";
import Privacy from "../Pages/Privacy";
import Profile from "../Pages/Profile";
import ReceptionistDashboard from "../Pages/ReceptionistDashboard";
import StaffDashboard from "../Pages/StaffDashboard";
import Sitemap from "../Pages/Sitemap";
import Terms from "../Pages/Terms";
import { useApp } from "../contexts/AppContext";
import { getRoleDashboard, isAdminRole, isPlatformAdminRole } from "../services/roleRouting";
import PortalPageShell from "../Components/PortalPageShell";
import AdminDepartments from "../Pages/AdminDepartments";
import AdminDoctors from "../Pages/AdminDoctors";
import AdminHospitals from "../Pages/AdminHospitals";
import AdminHospitalDetails from "../Pages/AdminHospitalDetails";
import HospitalRegistrationWizard from "../Components/HospitalRegistrationWizard";
import ActivateHospitalAdmin from "../Pages/ActivateHospitalAdmin";
import RoomManagement from "../Pages/RoomManagement";
import HospitalAdminDashboard from "../Pages/HospitalAdminDashboard";
import AdminAuditLogs from "../Pages/AdminAuditLogs";
import AdminRolesPermissions from "../Pages/AdminRolesPermissions";
import AdminDoctorSchedules from "../Pages/AdminDoctorSchedules";
import DoctorSchedulePortal from "../Pages/DoctorSchedulePortal";
import NurseDashboard from "../Pages/NurseDashboard";
import NurseEmergencyQueue from "../Pages/NurseEmergencyQueue";
import IotMonitoringDashboard from "../Pages/IotMonitoringDashboard";
import DoctorAiWorkspace from "../Pages/DoctorAiWorkspace";
import GuestBookingPage from "../Pages/GuestBookingPage";

const DoctorDashboard = lazy(() => import("../Pages/DoctorDashboard"));

const pageTitles = {
  about: "About MediBook",
  contact: "Contact",
  privacy: "Privacy",
  terms: "Terms",
  cookies: "Cookies",
  sitemap: "Sitemap",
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
  "iot-monitoring": "Live IoT monitoring",
  "guest-booking": "Guest booking & QR pass",
  "qr-check-in": "QR check-in",
  doctor: "Doctor workspace",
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

export default function AppRoutes({ isDoctorDashboard: _isDoctorDashboard }) {
  const { user } = useApp();
  const isReceptionist = user?.role === "receptionist";
  const isNurse = user?.role === "nurse";
  const isAdmin = isAdminRole(user?.role);
  const isPlatformAdmin = isPlatformAdminRole(user?.role);
  const isHospitalAdmin = user?.role === "hospital_admin";
  const isClinicalStaff = Boolean(user && (isAdmin || isNurse || isReceptionist || user.role === "doctor"));
  const location = useLocation();
  const portalRoutes = new Set([
    "/admin", "/admin/dashboard", "/hospital-admin/dashboard", "/dashboard", "/patient", "/reception", "/beds",
    "/admin/hospitals", "/admin/rooms", "/admin/admissions", "/reception/admissions",
    "/admin/doctors", "/admin/staff", "/admin/patients", "/admin/departments", "/admin/appointments",
    "/admin/schedules", "/admin/queue", "/admin/emergency", "/admin/ambulance", "/admin/payments",
    "/admin/reports", "/admin/audit", "/admin/roles", "/admin/notifications", "/admin/settings",
    "/patient/hospitals", "/patient/beds", "/patient/rooms", "/patient/facilities",
    "/patient/quick-book", "/patient/bookings", "/patient/history",
    "/my-appointment", "/calendar", "/profile", "/medical-records",
    "/nurse/dashboard", "/nurse/appointments", "/nurse/admissions", "/nurse/beds", "/nurse/emergency",
    "/prescriptions", "/payments", "/notifications", "/assistant",
    "/iot-monitoring", "/doctor/ai-copilot",
  ]);

  const moduleShell = (portal, title, description, children, targetId) => (
    <PortalPageShell portal={portal} title={title} description={description} eyebrow={`${portal} module`} targetId={targetId}>
      {children}
    </PortalPageShell>
  );

  const adminOnly = (element) => user && isPlatformAdmin ? element : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />;
  const adminForHospital = (element) => user && isAdmin ? element : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />;
  const hospitalAdminOnly = (element) => isHospitalAdmin ? element : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />;
  const doctorOnly = (element) => user?.role === "doctor" ? element : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />;
  const patientOnly = (element) => user?.role === "patient" ? element : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />;
  const receptionistOnly = (element) => isReceptionist ? element : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />;
  const nurseOnly = (element) => isNurse ? element : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />;

  const isPortalRoute = portalRoutes.has(location.pathname) || location.pathname.startsWith("/admin/hospitals/");
  const routeTransitionKey = location.pathname.startsWith("/doctors")
    ? "/doctors"
    : location.pathname.startsWith("/appointment")
      ? "/appointment"
      : location.pathname;

  return <>
    {user && isPortalRoute
      ? null
      : <PageBreadcrumbs pathname={location.pathname} />}
    <m.div
      key={routeTransitionKey}
      className="route-transition-frame"
      initial={{ opacity: 0.96, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
    >
      <Routes location={location}>
          <Route path="/" element={<Home />} />
          <Route path="/doctors" element={<Doctors />} />
          <Route path="/doctors/:speciality" element={<Doctors />} />
          <Route path="/login" element={user ? <Navigate to={getRoleDashboard(user.role)} replace /> : <Login />} />
          <Route path="/activate-hospital-admin" element={<ActivateHospitalAdmin />} />
          <Route path="/admin/login" element={user ? <Navigate to={getRoleDashboard(user.role)} replace /> : <Navigate to="/login?mode=admin" replace />} />
          <Route path="/hospitals" element={<Hospitals />} />
          <Route path="/about" element={<About />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/cookies" element={<Cookies />} />
          <Route path="/sitemap" element={<Sitemap />} />
          <Route path="/faq" element={<Faq />} />
          <Route path="/emergency" element={<Emergency />} />
          <Route path="/beds" element={user && (isAdmin || isReceptionist || isNurse) ? <BedManagement /> : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />} />
          <Route path="/profile" element={user ? <Profile /> : <Navigate to="/login" replace />} />
          <Route path="/patient" element={user?.role === "patient" ? <PatientDashboard /> : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />} />
          <Route path="/calendar" element={user?.role === "patient" ? <AppointmentCalendar /> : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />} />
          <Route path="/appointment" element={<Appointment />} />
          <Route path="/appointment/:docId" element={<Appointment />} />
          <Route path="/guest-booking" element={<GuestBookingPage />} />
          <Route path="/qr-check-in" element={<GuestBookingPage />} />
          <Route path="/iot-monitoring" element={isClinicalStaff ? <IotMonitoringDashboard /> : <Navigate to={user ? getRoleDashboard(user.role) : "/login?mode=admin"} replace state={!user ? { from: "/iot-monitoring" } : undefined} />} />
          <Route path="/doctor/ai-copilot" element={user && (user.role === "doctor" || isAdmin) ? <DoctorAiWorkspace /> : <DoctorAiWorkspace />} />
          <Route path="/my-appointment" element={user?.role === "patient" ? <MyAppointment /> : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />} />
          <Route path="/medical-records" element={user?.role === "patient" ? <PatientRecords /> : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />} />
          <Route path="/prescriptions" element={user?.role === "patient" ? <PatientRecords /> : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />} />
          <Route path="/payments" element={user?.role === "patient" ? <PaymentHistory /> : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />} />
          <Route path="/notifications" element={user?.role === "patient" ? <NotificationsPage /> : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />} />
          <Route path="/assistant" element={user?.role === "patient" ? <AssistantPage /> : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />} />
          <Route path="/dashboard" element={user?.role === "doctor" ? <Suspense fallback={<div className="loading-line page-loading">Preparing your doctor dashboard…</div>}><DoctorDashboard /></Suspense> : <Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />} />
          <Route path="/admin" element={<Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />} />
          <Route path="/hospital-admin" element={<Navigate to={user ? getRoleDashboard(user.role) : "/login"} replace />} />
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
          <Route path="/reception/admissions" element={receptionistOnly(moduleShell("Receptionist", "Admission Requests", "Verify admission requests, allocate beds, and record discharges.", <AdmissionManagement />))} />
          <Route path="/nurse/dashboard" element={nurseOnly(moduleShell("Nurse", "Nurse Dashboard", "Hospital operations scoped to your assigned hospital.", <NurseDashboard />))} />
          <Route path="/nurse/appointments" element={nurseOnly(moduleShell("Nurse", "Appointments", "Review scheduled visits at your assigned hospital.", <HospitalAdminDashboard mode="appointments" readOnly />))} />
          <Route path="/nurse/admissions" element={nurseOnly(moduleShell("Nurse", "Admission Requests", "Review admission requests and update operational status.", <AdmissionManagement />))} />
          <Route path="/nurse/beds" element={nurseOnly(moduleShell("Nurse", "Bed Availability", "Review assigned-hospital bed inventory and record assignments.", <BedManagement />))} />
          <Route path="/nurse/emergency" element={nurseOnly(moduleShell("Nurse", "Emergency Queue", "Review emergency requests for your assigned hospital.", <NurseEmergencyQueue />))} />

          <Route path="/admin/dashboard" element={isHospitalAdmin
            ? <Navigate to="/hospital-admin/dashboard" replace />
            : adminOnly(moduleShell("Super Admin", "Platform Dashboard", "A platform-wide view of hospitals, care teams, appointments, and payments.", <StaffDashboard />, "admin-overview"))} />
          <Route path="/hospital-admin/dashboard" element={hospitalAdminOnly(moduleShell("Hospital Admin", "Hospital Dashboard", "Your assigned hospital’s care teams, appointments, and capacity.", <HospitalAdminDashboard />))} />
          <Route path="/admin/hospitals" element={adminForHospital(moduleShell(isPlatformAdmin ? "Super Admin" : "Hospital Admin", isHospitalAdmin ? "Hospital Profile" : "Hospital Management", isHospitalAdmin ? "Review your assigned hospital registration details and capacity." : "Register hospitals, verify compliance documents, and manage hospital onboarding.", <AdminHospitals />))} />
          <Route path="/admin/hospitals/new" element={adminOnly(moduleShell("Super Admin", "Register New Hospital", "Complete the multi-step registration form and upload hospital compliance documents.", <HospitalRegistrationWizard />))} />
          <Route path="/admin/hospitals/:hospitalId/edit" element={adminOnly(moduleShell("Super Admin", "Edit Hospital Registration", "Update registration information, capacity, hours, and supporting documents.", <HospitalRegistrationWizard />))} />
          <Route path="/admin/hospitals/:hospitalId" element={adminForHospital(moduleShell(isPlatformAdmin ? "Super Admin" : "Hospital Admin", "Hospital Registration Details", "Review verification status, facility details, capacity, documents, and hospital admins.", <AdminHospitalDetails />))} />
          <Route path="/admin/doctors" element={adminForHospital(moduleShell(isPlatformAdmin ? "Super Admin" : "Hospital Admin", "Doctor Directory", "Manage doctors and specialties for the hospitals you are authorized to access.", <AdminDoctors />))} />
          <Route path="/admin/staff" element={isHospitalAdmin
            ? adminForHospital(moduleShell("Hospital Admin", "Hospital Staff", "Manage receptionist and nurse accounts assigned to your hospital.", <HospitalAdminDashboard mode="staff" />))
            : adminOnly(moduleShell("Super Admin", "Staff Management", "Manage hospital administrators, receptionists, nurses, assignments, and account access.", <StaffDashboard />, "admin-locations"))} />
          <Route path="/admin/patients" element={isHospitalAdmin
            ? adminForHospital(moduleShell("Hospital Admin", "Patients", "View patient profiles and appointments linked to your hospital.", <HospitalAdminDashboard mode="patients" />))
            : adminOnly(moduleShell("Super Admin", "Patients", "Search patient accounts and account status across the platform.", <StaffDashboard />, "admin-patients"))} />
          <Route path="/admin/departments" element={adminForHospital(moduleShell(isPlatformAdmin ? "Super Admin" : "Hospital Admin", "Departments & Specialties", "Create departments, manage specialties, and assign doctors.", <AdminDepartments />))} />
          <Route path="/admin/appointments" element={isHospitalAdmin
            ? adminForHospital(moduleShell("Hospital Admin", "Appointments", "Review and manage appointments at your assigned hospital.", <HospitalAdminDashboard mode="appointments" />))
            : adminOnly(moduleShell("Super Admin", "All Appointments", "Search, manage, reschedule, and export platform appointments.", <StaffDashboard />, "admin-appointments"))} />
          <Route path="/admin/schedules" element={adminForHospital(moduleShell(isPlatformAdmin ? "Super Admin" : "Hospital Admin", "Doctor Schedules & Leave Management", isHospitalAdmin ? "Manage doctor shifts, leaves, and holidays for your assigned hospital." : "Monitor hospital schedules, doctor availability, leaves, and scheduling conflicts.", <AdminDoctorSchedules />))} />
          <Route path="/admin/queue" element={isHospitalAdmin
            ? adminForHospital(moduleShell("Hospital Admin", "Live Queue", "Monitor clinic queues at your assigned hospital.", <HospitalAdminDashboard mode="queue" />))
            : adminOnly(moduleShell("Super Admin", "Live Queue", "Monitor clinic token flow and waiting patients across the platform.", <StaffDashboard />, "admin-queues"))} />
          <Route path="/admin/beds" element={adminForHospital(moduleShell(isPlatformAdmin ? "Super Admin" : "Hospital Admin", "Bed Management", "Manage bed capacity and occupancy at your authorized hospitals.", <BedManagement />))} />
          <Route path="/admin/rooms" element={adminForHospital(moduleShell(isPlatformAdmin ? "Super Admin" : "Hospital Admin", "Room Management", "Configure room types, rates, facilities, and images.", <RoomManagement />))} />
          <Route path="/admin/admissions" element={adminForHospital(moduleShell(isPlatformAdmin ? "Super Admin" : "Hospital Admin", "Admission Requests", "Review requests, allocate available beds, and manage admissions.", <AdmissionManagement />))} />
          <Route path="/admin/emergency" element={isHospitalAdmin
            ? adminForHospital(moduleShell("Hospital Admin", "Emergency Management", "Review emergency requests assigned to your hospital.", <Emergency />))
            : adminOnly(moduleShell("Super Admin", "Emergency Management", "Monitor emergency and ambulance requests across the platform.", <Emergency />))} />
          <Route path="/admin/ambulance" element={adminForHospital(moduleShell(isPlatformAdmin ? "Super Admin" : "Hospital Admin", "Ambulance Availability", "Review ambulance availability for your authorized hospitals.", <Emergency />))} />
          <Route path="/admin/payments" element={isHospitalAdmin
            ? adminForHospital(moduleShell("Hospital Admin", "Payments", "Review payments associated with your hospital.", <HospitalAdminDashboard mode="payments" />))
            : adminOnly(moduleShell("Super Admin", "Payments & Reports", "Review payments, cash collections, and refunds across the platform.", <StaffDashboard />, "admin-payments"))} />
          <Route path="/admin/reports" element={isHospitalAdmin
            ? adminForHospital(moduleShell("Hospital Admin", "Hospital Reports", "Review activity and performance for your assigned hospital.", <HospitalAdminDashboard mode="reports" />))
            : adminOnly(moduleShell("Super Admin", "Platform Reports", "Review demand and performance across the platform.", <StaffDashboard />, "admin-analytics"))} />
          <Route path="/admin/audit" element={adminOnly(moduleShell("Super Admin", "Audit Logs", "Review platform-wide administrative actions.", <AdminAuditLogs />))} />
          <Route path="/admin/roles" element={adminForHospital(moduleShell(isPlatformAdmin ? "Super Admin" : "Hospital Admin", "Roles & Permissions", "Configure role defaults or scoped hospital staff access.", <AdminRolesPermissions />))} />
          <Route path="/admin/notifications" element={adminForHospital(moduleShell(isPlatformAdmin ? "Super Admin" : "Hospital Admin", "Notifications", "Review alerts for your account.", <NotificationsPage />))} />
          <Route path="/admin/settings" element={adminOnly(moduleShell("Super Admin", "Platform Settings", "Configure platform-level settings and operations.", <StaffDashboard />, "admin-settings"))} />

          <Route path="/doctor/profile" element={doctorOnly(moduleShell("Doctor", "My Profile", "Review and update your clinician profile.", <Profile />))} />
          <Route path="/doctor/schedule" element={doctorOnly(moduleShell("Doctor", "My Schedule & Leave", "Inspect your duty calendar, assigned shifts, and leave requests.", <DoctorSchedulePortal />))} />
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

          <Route path="/patient/hospitals" element={patientOnly(moduleShell("Patient", "Find Hospitals", "Search verified hospitals, specialties, clinicians, and current availability.", <Hospitals />))} />
          <Route path="/patient/beds" element={patientOnly(moduleShell("Patient", "Bed Availability", "Review current hospital bed capacity by category.", <PatientAdmissions mode="beds" />))} />
          <Route path="/patient/rooms" element={patientOnly(moduleShell("Patient", "Room Availability", "Compare room categories, capacity, and estimated rates.", <PatientAdmissions mode="rooms" />))} />
          <Route path="/patient/facilities" element={patientOnly(moduleShell("Patient", "Hospital Facilities", "Compare hospital facilities and services.", <PatientAdmissions mode="facilities" />))} />
          <Route path="/patient/quick-book" element={patientOnly(moduleShell("Patient", "Quick Booking", "Find a nearby hospital and send a simple admission request.", <PatientAdmissions mode="quick" />))} />
          <Route path="/patient/bookings" element={patientOnly(moduleShell("Patient", "My Bookings", "Track and manage your active admission requests.", <PatientAdmissions mode="bookings" />))} />
          <Route path="/patient/history" element={patientOnly(moduleShell("Patient", "Admission History", "Review completed and closed admission requests.", <PatientAdmissions mode="history" />))} />
          <Route path="/patient/doctors" element={patientOnly(moduleShell("Patient", "Find Doctors", "Find an available clinician and book care.", <Doctors />))} />
          <Route path="/patient/departments" element={patientOnly(moduleShell("Patient", "Departments", "Explore hospital departments and specialties.", <Hospitals />))} />
          <Route path="/patient/reports" element={patientOnly(moduleShell("Patient", "Medical Reports", "View and manage medical-report files.", <PatientRecords />))} />
          <Route path="/patient/notifications" element={patientOnly(moduleShell("Patient", "Notifications", "Review appointment and account notifications.", <NotificationsPage />))} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    </m.div>
  </>;
}
