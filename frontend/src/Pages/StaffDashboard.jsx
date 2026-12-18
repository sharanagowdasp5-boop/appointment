import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api, downloadFile, formatDate, hospitalDate } from "../api/client";
import { useApp } from "../contexts/AppContext";
import useAppointmentUpdates from "../hooks/useAppointmentUpdates";
import DepartmentManagement from "../Components/DepartmentManagement.jsx";
import SmartHospitalOverviewWidget from "../Components/SmartHospitalOverviewWidget.jsx";
import RaichurSampleSeedCard from "../Components/RaichurSampleSeedCard.jsx";

const AdminEmergencyPanel = lazy(() => import("../Components/AdminEmergencyPanel.jsx"));

const initialHospital = {
  name: "", phone: "", line1: "", city: "", region: "", postalCode: "",
  hospitalType: "general", facilities: "", services: "",
  hasEmergencyDepartment: false,
};
const validateHospitalImage = (file) => {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return "Choose a JPEG, PNG, or WebP hospital image.";
  if (file.size > 5 * 1024 * 1024) return "Hospital images must be 5 MB or smaller.";
  return "";
};
const emptyContactForm = {
  phone: "", emergencyPhone: "", hasEmergencyDepartment: false, email: "", workingHours: "",
  line1: "", line2: "", city: "", region: "", postalCode: "", country: "",
  facebook: "", instagram: "", linkedin: "", contactDetailsVerified: false,
};
const bedInventoryFields = [
  ["totalBeds", "Total beds"],
  ["occupiedBeds", "Occupied beds"],
  ["icuTotalBeds", "ICU beds"],
  ["icuOccupiedBeds", "Occupied ICU beds"],
  ["emergencyTotalBeds", "Emergency beds"],
  ["emergencyOccupiedBeds", "Occupied emergency beds"],
];
const adminSectionLinks = [
  ["admin-overview", "Overview"],
  ["admin-queues", "Live queues"],
  ["admin-payments", "Payments"],
  ["admin-emergencies", "Emergencies"],
  ["admin-beds", "Beds"],
  ["admin-appointments", "Appointments"],
  ["admin-locations", "Care team"],
  ["admin-patients", "Patients"],
  ["admin-medical-records", "Medical-record storage"],
];

function bedFormValues(inventory) {
  return Object.fromEntries(bedInventoryFields.map(([key]) => [key, inventory?.[key] == null ? "" : String(inventory[key])]));
}

function formatBytes(value) {
  if (!Number.isFinite(value) || value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const unit = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
  return `${(value / 1024 ** unit).toFixed(unit ? 1 : 0)} ${units[unit]}`;
}

function BedInventoryEditor({ hospital, saving, busy, onSave }) {
  const [values, setValues] = useState(() => bedFormValues(hospital.bedInventory));

  useEffect(() => {
    setValues(bedFormValues(hospital.bedInventory));
  }, [hospital.bedInventory?.updatedAt]);

  const submit = (event) => {
    event.preventDefault();
    onSave(hospital.id, Object.fromEntries(bedInventoryFields.map(([key]) => [key, Number(values[key])])));
  };

  return (
    <form className="bed-hospital-card" onSubmit={submit}>
      <div className="bed-hospital-heading">
        <div><h3>{hospital.name}</h3><small>{hospital.configured ? (hospital.bedInventory.updatedAt ? `Updated ${new Date(hospital.bedInventory.updatedAt).toLocaleString()}` : "Update time unavailable") : "Bed counts not configured"}</small></div>
        <span className={`status-pill ${hospital.configured ? "status-confirmed" : "status-pending"}`}>{hospital.configured ? "Configured" : "Needs setup"}</span>
      </div>
      {hospital.configured && <div className="bed-availability-details">
        <span>Available <strong>{hospital.bedInventory.availableBeds}</strong></span>
        <span>ICU available <strong>{hospital.bedInventory.icuAvailableBeds}</strong></span>
        <span>Emergency available <strong>{hospital.bedInventory.emergencyAvailableBeds}</strong></span>
      </div>}
      <div className="bed-inventory-fields">
        {bedInventoryFields.map(([key, label]) => (
          <label key={key}>{label}
            <input type="number" min="0" max="100000" step="1" required disabled={busy} value={values[key]} onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.value }))} />
          </label>
        ))}
      </div>
      <button className="button button-outline button-small" disabled={busy}>{saving ? "Saving…" : "Save verified counts"}</button>
    </form>
  );
}

export default function StaffDashboard() {
  const { user } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const isAdmin = ["staff_admin", "admin", "super_admin", "hospital_admin"].includes(user?.role);
  const canUnlockAccounts = ["staff_admin", "admin", "super_admin"].includes(user?.role);
  const canCreateHospitalAdmin = ["staff_admin", "admin", "super_admin"].includes(user?.role);
  const canManageMedicalRecords = ["staff_admin", "admin", "super_admin", "hospital_admin"].includes(user?.role);
  const canManageRefunds = ["staff_admin", "admin", "super_admin", "hospital_admin"].includes(user?.role);
  const [analytics, setAnalytics] = useState(null);
  const [appointments, setAppointments] = useState([]);
  const [doctor, setDoctor] = useState(null);
  const [hospitals, setHospitals] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [specializations, setSpecializations] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [users, setUsers] = useState([]);
  const [patients, setPatients] = useState([]);
  const [patientPage, setPatientPage] = useState({ page: 1, pageSize: 10, total: 0, totalPages: 0 });
  const [patientSearch, setPatientSearch] = useState("");
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [patientDetails, setPatientDetails] = useState(null);
  const [patientForm, setPatientForm] = useState({ name: "", email: "", phone: "", password: "" });
  const [adminAppointments, setAdminAppointments] = useState([]);
  const [adminQueues, setAdminQueues] = useState([]);
  const [adminQueueError, setAdminQueueError] = useState("");
  const [adminQueuesUpdatedAt, setAdminQueuesUpdatedAt] = useState(null);
  const [adminPayments, setAdminPayments] = useState([]);
  const [paymentSummary, setPaymentSummary] = useState(null);
  const [paymentFilter, setPaymentFilter] = useState("");
  const [appointmentPage, setAppointmentPage] = useState({ page: 1, pageSize: 10, total: 0, totalPages: 0 });
  const [appointmentFilters, setAppointmentFilters] = useState({ search: "", status: "", from: "", to: "" });
  const [newsletterSubscriptions, setNewsletterSubscriptions] = useState([]);
  const [hospitalForm, setHospitalForm] = useState(initialHospital);
  const [hospitalImageFile, setHospitalImageFile] = useState(null);
  const [uploadingHospitalImage, setUploadingHospitalImage] = useState("");
  const [contactHospitalId, setContactHospitalId] = useState("");
  const [contactForm, setContactForm] = useState(emptyContactForm);
  const [specializationForm, setSpecializationForm] = useState({ name: "", description: "" });
  const [doctorForm, setDoctorForm] = useState({ name: "", speciality: "", fees: "", hospital: "", email: "", password: "" });
  const [doctorImageFile, setDoctorImageFile] = useState(null);
  const [uploadingDoctorImage, setUploadingDoctorImage] = useState("");
  const [availabilityDate, setAvailabilityDate] = useState("");
  const [availabilitySlots, setAvailabilitySlots] = useState(["09:00", "10:00", "11:00", "13:00", "14:00", "15:00"]);
  const [recordFormFor, setRecordFormFor] = useState("");
  const [recordDraft, setRecordDraft] = useState({ recordType: "note", title: "", content: "" });
  const [savingRecordFor, setSavingRecordFor] = useState("");
  const [userQuery, setUserQuery] = useState("");
  const [receptionistForm, setReceptionistForm] = useState({ name: "", email: "", phone: "", password: "", hospitalId: "" });
  const [hospitalAdminForm, setHospitalAdminForm] = useState({ name: "", email: "", phone: "", password: "", hospitalId: "" });
  const [creatingHospitalAdmin, setCreatingHospitalAdmin] = useState(false);
  const [receptionistHospitalSelection, setReceptionistHospitalSelection] = useState({});
  const [savingReceptionistId, setSavingReceptionistId] = useState("");
  const [unlockingUserId, setUnlockingUserId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [bedSnapshot, setBedSnapshot] = useState(null);
  const [bedError, setBedError] = useState("");
  const [bedCheckedAt, setBedCheckedAt] = useState(null);
  const [savingBedHospital, setSavingBedHospital] = useState("");
  const [medicalRecordOverview, setMedicalRecordOverview] = useState(null);
  const [medicalRecordError, setMedicalRecordError] = useState("");

  const loadBedAvailability = useCallback(async (isCurrent = () => true) => {
    try {
      const snapshot = await api("/admin/bed-availability");
      if (!isCurrent()) return false;
      setBedSnapshot(snapshot);
      setBedCheckedAt(new Date());
      setBedError("");
      return true;
    } catch (requestError) {
      if (isCurrent()) setBedError(requestError.message);
      return false;
    }
  }, []);

  const refresh = async () => {
    setError("");
    try {
      const { appointments: upcoming } = await api("/appointments/me");
      setAppointments(upcoming || []);
      if (isAdmin) {
        const adminRequests = [
          api("/admin/analytics"), api("/admin/hospitals"), api("/admin/departments"), api("/admin/doctors"), api("/admin/users"), api("/admin/specializations"), api("/admin/newsletter"),
          api("/admin/patients?page=1&pageSize=10"), api("/admin/appointments?page=1&pageSize=10"), api("/admin/payments?page=1&pageSize=25"), api("/admin/queues/live").catch((requestError) => ({ error: requestError.message, queues: [] })),
        ];
        if (canManageMedicalRecords) adminRequests.push(api("/admin/medical-records/overview"));
        const [stats, hospitalData, departmentData, doctorData, userData, specializationData, newsletterData, patientData, appointmentData, paymentData, queueData, recordOverview] = await Promise.all(adminRequests);
        setAnalytics(stats);
        setHospitals(hospitalData.hospitals || []);
        setDepartments(departmentData.departments || []);
        setDoctors(doctorData.doctors || []);
        const accountList = userData.users || [];
        setUsers(accountList);
        setReceptionistHospitalSelection(Object.fromEntries(
          accountList.filter((item) => item.role === "receptionist")
            .map((item) => [item._id, item.hospital?._id || item.hospital || ""]),
        ));
        setSpecializations(specializationData.specializations || []);
        setNewsletterSubscriptions(newsletterData.subscriptions || []);
        setPatients(patientData.patients || []);
        setPatientPage({ page: patientData.page, pageSize: patientData.pageSize, total: patientData.total, totalPages: patientData.totalPages });
        setAdminAppointments(appointmentData.appointments || []);
        setAppointmentPage({ page: appointmentData.page, pageSize: appointmentData.pageSize, total: appointmentData.total, totalPages: appointmentData.totalPages });
        setAdminPayments(paymentData.payments || []);
        setPaymentSummary(paymentData.summary || null);
        if (queueData.error) setAdminQueueError(queueData.error);
        else {
          setAdminQueues(queueData.queues || []);
          setAdminQueueError("");
          setAdminQueuesUpdatedAt(new Date());
        }
        if (canManageMedicalRecords) {
          setMedicalRecordOverview(recordOverview);
          setMedicalRecordError("");
        }
      } else {
        const result = await api("/doctors/me");
        setDoctor(result.doctor);
      }
    } catch (requestError) {
      setError(requestError.message);
      if (canManageMedicalRecords) setMedicalRecordError(requestError.message);
    } finally {
      setLoading(false);
    }
  };
  useAppointmentUpdates(() => refresh());

  const setDoctorApproval = async (doctorId, status) => {
    setError("");
    try {
      await api(`/admin/doctors/${doctorId}/approval`, { method: "PATCH", body: JSON.stringify({ status }) });
      setNotice(status === "approved" ? "Doctor registration approved." : "Doctor registration rejected.");
      await refresh();
    } catch (requestError) { setError(requestError.message); }
  };

  const uploadDoctorProfileImage = async (doctorId, event) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Choose a JPEG, PNG, or WebP profile image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Profile images must be 5 MB or smaller.");
      return;
    }
    setError("");
    setUploadingDoctorImage(doctorId);
    try {
      const upload = new FormData();
      upload.append("image", file);
      const result = await api(`/admin/doctors/${doctorId}/image`, { method: "POST", body: upload });
      setDoctors((current) => current.map((item) => item._id === doctorId ? { ...item, image: result.doctor.image } : item));
      setNotice("Doctor profile image updated.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setUploadingDoctorImage("");
    }
  };

  const setAccountStatus = async (item) => {
    setError("");
    try {
      await api(`/admin/users/${item._id}/status`, { method: "PATCH", body: JSON.stringify({ isActive: !item.isActive }) });
      setNotice(`${item.name}'s account is now ${item.isActive ? "deactivated" : "active"}.`);
      await refresh();
    } catch (requestError) { setError(requestError.message); }
  };

  const unlockAccount = async (item) => {
    setError("");
    setUnlockingUserId(item._id);
    try {
      await api(`/admin/users/${item._id}/unlock`, { method: "PATCH" });
      setNotice(`${item.name}'s login lock has been cleared.`);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setUnlockingUserId("");
    }
  };

  const createReceptionist = async (event) => {
    event.preventDefault();
    setError("");
    try {
      await api("/admin/receptionists", {
        method: "POST",
        body: JSON.stringify({
          name: receptionistForm.name,
          email: receptionistForm.email,
          ...(receptionistForm.phone.trim() ? { phone: receptionistForm.phone.trim() } : {}),
          password: receptionistForm.password,
          hospitalId: receptionistForm.hospitalId,
        }),
      });
      setReceptionistForm({ name: "", email: "", phone: "", password: "", hospitalId: "" });
      setNotice("Receptionist account created and assigned to its hospital.");
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const createHospitalAdmin = async (event) => {
    event.preventDefault();
    setError("");
    setCreatingHospitalAdmin(true);
    try {
      await api("/admin/hospital-admins", {
        method: "POST",
        body: JSON.stringify({
          name: hospitalAdminForm.name,
          email: hospitalAdminForm.email,
          ...(hospitalAdminForm.phone.trim() ? { phone: hospitalAdminForm.phone.trim() } : {}),
          password: hospitalAdminForm.password,
          hospitalId: hospitalAdminForm.hospitalId,
        }),
      });
      setHospitalAdminForm({ name: "", email: "", phone: "", password: "", hospitalId: "" });
      setNotice("Hospital Admin account created and assigned to its hospital.");
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setCreatingHospitalAdmin(false);
    }
  };

  const assignReceptionistHospital = async (item) => {
    const hospitalId = receptionistHospitalSelection[item._id] || "";
    if (!hospitalId) {
      setError("Choose an active hospital before saving the receptionist assignment.");
      return;
    }
    setError("");
    setSavingReceptionistId(item._id);
    try {
      await api(`/admin/receptionists/${item._id}/hospital`, {
        method: "PATCH",
        body: JSON.stringify({ hospitalId }),
      });
      setNotice(`${item.name}'s receptionist access was assigned to a hospital.`);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingReceptionistId("");
    }
  };

  const loadPatients = async (page = 1, search = patientSearch) => {
    setError("");
    try {
      const result = await api(`/admin/patients?page=${page}&pageSize=10&search=${encodeURIComponent(search)}`);
      setPatients(result.patients || []);
      setPatientPage({ page: result.page, pageSize: result.pageSize, total: result.total, totalPages: result.totalPages });
    } catch (requestError) { setError(requestError.message); }
  };

  const openPatient = async (patientId) => {
    setError("");
    try {
      const result = await api(`/admin/patients/${patientId}`);
      setSelectedPatient(result.patient);
      setPatientDetails(result);
    } catch (requestError) { setError(requestError.message); }
  };

  const createPatient = async (event) => {
    event.preventDefault();
    setError("");
    try {
      await api("/admin/patients", { method: "POST", body: JSON.stringify(patientForm) });
      setPatientForm({ name: "", email: "", phone: "", password: "" });
      setNotice("Patient account created.");
      await loadPatients(1, patientSearch);
    } catch (requestError) { setError(requestError.message); }
  };

  const updatePatient = async (event) => {
    event.preventDefault();
    if (!selectedPatient) return;
    setError("");
    try {
      const patient = await api(`/admin/patients/${selectedPatient._id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: selectedPatient.user.name,
          email: selectedPatient.user.email,
          phone: selectedPatient.phone || selectedPatient.user.phone,
          dateOfBirth: selectedPatient.dateOfBirth || undefined,
          gender: selectedPatient.gender || undefined,
          address: selectedPatient.address || {},
        }),
      });
      setSelectedPatient(patient.patient);
      setNotice("Patient profile updated.");
      await loadPatients(patientPage.page);
    } catch (requestError) { setError(requestError.message); }
  };

  const loadAdminAppointments = async (page = 1, filters = appointmentFilters) => {
    setError("");
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: "10" });
      Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value); });
      const result = await api(`/admin/appointments?${params.toString()}`);
      setAdminAppointments(result.appointments || []);
      setAppointmentPage({ page: result.page, pageSize: result.pageSize, total: result.total, totalPages: result.totalPages });
    } catch (requestError) { setError(requestError.message); }
  };

  const loadAdminPayments = async (status = paymentFilter) => {
    setError("");
    try {
      const query = new URLSearchParams({ page: "1", pageSize: "25" });
      if (status) query.set("status", status);
      const result = await api(`/admin/payments?${query.toString()}`);
      setAdminPayments(result.payments || []);
      setPaymentSummary(result.summary || null);
    } catch (requestError) { setError(requestError.message); }
  };

  const collectCashPayment = async (paymentId) => {
    if (!window.confirm("Confirm that the full cash amount was received at the hospital reception?")) return;
    setError("");
    try {
      await api(`/admin/payments/${paymentId}/cash-collected`, { method: "PATCH" });
      setNotice("Cash collection recorded and receipt generated.");
      await loadAdminPayments();
    } catch (requestError) { setError(requestError.message); }
  };

  const requestPaymentRefund = async (payment) => {
    const reason = window.prompt("Enter the reason for this refund:");
    if (!reason?.trim()) return;
    setError("");
    try {
      await api(`/payments/${payment.id}/refund`, { method: "POST", body: JSON.stringify({ reason: reason.trim() }) });
      setNotice(payment.paymentMethod === "cash-at-hospital" ? "Cash refund is pending an authorized completion confirmation." : "Refund request submitted to the payment provider.");
      await loadAdminPayments();
    } catch (requestError) { setError(requestError.message); }
  };

  const confirmCashRefund = async (paymentId) => {
    const reason = window.prompt("Confirm the cash refund reason:");
    if (!reason?.trim()) return;
    setError("");
    try {
      await api(`/payments/${paymentId}/refund/confirm`, { method: "PATCH", body: JSON.stringify({ reason: reason.trim() }) });
      setNotice("Cash refund completion recorded.");
      await loadAdminPayments();
    } catch (requestError) { setError(requestError.message); }
  };

  const exportAdminAppointments = async () => {
    const params = new URLSearchParams();
    Object.entries(appointmentFilters).forEach(([key, value]) => { if (value) params.set(key, value); });
    const query = params.toString();
    setError("");
    try {
      await downloadFile(`/admin/appointments/export.csv${query ? `?${query}` : ""}`, "appointments.csv");
      setNotice("Appointment report exported.");
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const setAdminAppointmentStatus = async (appointmentId, status) => {
    setError("");
    try {
      await api(`/admin/appointments/${appointmentId}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
      setNotice(`Appointment status changed to ${status}.`);
      await refresh();
      await loadAdminAppointments(appointmentPage.page);
    } catch (requestError) { setError(requestError.message); }
  };

  const rescheduleAppointment = async (appointmentId, event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setError("");
    try {
      await api(`/admin/appointments/${appointmentId}/reschedule`, {
        method: "PATCH",
        body: JSON.stringify({ date: formData.get("date"), slot: formData.get("slot") }),
      });
      setNotice("Appointment rescheduled.");
      await refresh();
      await loadAdminAppointments(appointmentPage.page);
    } catch (requestError) { setError(requestError.message); }
  };

  const updateAppointmentStatus = async (appointmentId, status) => {
    setError("");
    try {
      await api(`/appointments/${appointmentId}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
      setNotice(status === "confirmed" ? "Appointment accepted." : "Appointment declined and time released.");
      await refresh();
    } catch (requestError) { setError(requestError.message); }
  };

  useEffect(() => { refresh(); }, []);
  useEffect(() => {
    if (loading || location.pathname !== "/admin" || !location.hash) return undefined;
    const targetId = location.hash.slice(1);
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(targetId)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [loading, location.hash, location.pathname]);
  useEffect(() => {
    if (!isAdmin) return undefined;
    let active = true;
    const poll = () => loadBedAvailability(() => active);
    poll();
    const interval = window.setInterval(poll, 30000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [isAdmin, loadBedAvailability]);

  const chartBars = useMemo(() => (analytics?.demand?.daily || []).slice(-14), [analytics]);
  const appointmentTrend = useMemo(() => {
    const dailyCounts = new Map((analytics?.demand?.daily || []).map((item) => [item._id, item.appointments]));
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(today);
      date.setUTCDate(today.getUTCDate() - 6 + index);
      const key = date.toISOString().slice(0, 10);
      return { date: key, appointments: dailyCounts.get(key) || 0 };
    });
  }, [analytics]);
  const trendMax = Math.max(1, ...appointmentTrend.map((item) => item.appointments));
  const trendPoints = appointmentTrend.map((item, index) => ({
    ...item,
    x: 48 + index * 91,
    y: 164 - item.appointments / trendMax * 126,
  }));
  const trendLine = trendPoints.map((point) => `${point.x},${point.y}`).join(" ");
  const trendArea = trendPoints.length
    ? `M ${trendPoints[0].x} 164 L ${trendPoints.map((point) => `${point.x} ${point.y}`).join(" L ")} L ${trendPoints[trendPoints.length - 1].x} 164 Z`
    : "";
  const appointmentsInTrend = appointmentTrend.reduce((total, item) => total + item.appointments, 0);
  const onlinePaid = Number(paymentSummary?.paidOnline ?? 0);
  const cashPaid = Number(paymentSummary?.cashCollected ?? 0);
  const totalCollected = onlinePaid + cashPaid;
  const onlineShare = totalCollected ? onlinePaid / totalCollected * 100 : 0;
  const bedOccupancyPercentage = bedSnapshot?.summary.totalBeds
    ? Math.round(bedSnapshot.summary.occupiedBeds / bedSnapshot.summary.totalBeds * 100)
    : null;
  const visibleUsers = users.filter((item) => `${item.name} ${item.email} ${item.role}`.toLowerCase().includes(userQuery.trim().toLowerCase()));
  const visibleDoctors = [...doctors.filter((item) => item.approvalStatus === "pending"), ...doctors.filter((item) => item.approvalStatus !== "pending").slice(0, 8)];

  const uploadHospitalImage = async (hospitalId, file) => {
    setUploadingHospitalImage(hospitalId);
    try {
      const upload = new FormData();
      upload.append("image", file);
      const { hospital } = await api(`/admin/hospitals/${hospitalId}/image`, { method: "POST", body: upload });
      setHospitals((current) => [
        ...current.filter((item) => item._id !== hospital._id),
        hospital,
      ].sort((first, second) => first.name.localeCompare(second.name)));
      return hospital;
    } finally {
      setUploadingHospitalImage("");
    }
  };

  const uploadHospitalProfileImage = async (hospitalId, event) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    const validationError = validateHospitalImage(file);
    if (validationError) {
      setError(validationError);
      input.value = "";
      return;
    }
    setError("");
    try {
      await uploadHospitalImage(hospitalId, file);
      setNotice("Hospital image updated.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      input.value = "";
    }
  };

  const createHospital = async (event) => {
    event.preventDefault();
    const imageValidationError = hospitalImageFile ? validateHospitalImage(hospitalImageFile) : "";
    if (imageValidationError) {
      setError(imageValidationError);
      return;
    }
    setError("");
    let imageUploadError;
    try {
      const { hospital: createdHospital } = await api("/admin/hospitals", { method: "POST", body: JSON.stringify({
        name: hospitalForm.name,
        hospitalType: hospitalForm.hospitalType,
        facilities: hospitalForm.facilities.split(",").map((item) => item.trim()).filter(Boolean),
        services: hospitalForm.services.split(",").map((item) => item.trim()).filter(Boolean),
        phone: hospitalForm.phone,
        hasEmergencyDepartment: hospitalForm.hasEmergencyDepartment,
        address: {
          line1: hospitalForm.line1,
          city: hospitalForm.city,
          region: hospitalForm.region,
          postalCode: hospitalForm.postalCode,
        },
      }) });
      setHospitals((current) => [
        ...current.filter((item) => item._id !== createdHospital._id),
        createdHospital,
      ].sort((first, second) => first.name.localeCompare(second.name)));
      if (hospitalImageFile) {
        try {
          await uploadHospitalImage(createdHospital._id, hospitalImageFile);
        } catch (requestError) {
          imageUploadError = requestError;
        }
      }
      setHospitalForm(initialHospital);
      setHospitalImageFile(null);
      setNotice("Hospital added.");
      await refresh();
      if (imageUploadError) {
        setNotice("Hospital added, but its image could not be uploaded.");
        setError(imageUploadError.message);
      }
    } catch (requestError) { setError(requestError.message); }
  };

  const selectContactHospital = useCallback((hospitalId) => {
    setContactHospitalId(hospitalId);
    const hospital = hospitals.find((item) => item._id === hospitalId);
    if (!hospital) {
      setContactForm(emptyContactForm);
      return;
    }
    setContactForm({
      phone: hospital.phone || "",
      emergencyPhone: hospital.emergencyPhone || "",
      hasEmergencyDepartment: Boolean(hospital.hasEmergencyDepartment),
      email: hospital.email || "",
      workingHours: hospital.workingHours || "",
      line1: hospital.address?.line1 || "",
      line2: hospital.address?.line2 || "",
      city: hospital.address?.city || "",
      region: hospital.address?.region || "",
      postalCode: hospital.address?.postalCode || "",
      country: hospital.address?.country || "",
      facebook: hospital.socialLinks?.facebook || "",
      instagram: hospital.socialLinks?.instagram || "",
      linkedin: hospital.socialLinks?.linkedin || "",
      contactDetailsVerified: Boolean(hospital.contactDetailsVerified),
    });
  }, [hospitals]);

  const openHospitalContactSettings = (hospitalId) => {
    selectContactHospital(hospitalId);
    document.getElementById("admin-settings")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  useEffect(() => {
    const hospitalId = new URLSearchParams(location.search).get("editHospitalContact");
    if (location.pathname !== "/admin" || !hospitalId || !hospitals.some((item) => item._id === hospitalId)) return;
    selectContactHospital(hospitalId);
    navigate("/admin#admin-settings", { replace: true });
  }, [hospitals, location.pathname, location.search, navigate, selectContactHospital]);

  const updateHospitalContact = async (event) => {
    event.preventDefault();
    if (!contactHospitalId) return;
    setError("");
    try {
      const { hospital } = await api(`/admin/hospitals/${contactHospitalId}`, {
        method: "PATCH",
        body: JSON.stringify({
          phone: contactForm.phone,
          emergencyPhone: contactForm.emergencyPhone,
          hasEmergencyDepartment: contactForm.hasEmergencyDepartment,
          email: contactForm.email,
          workingHours: contactForm.workingHours,
          address: {
            line1: contactForm.line1,
            line2: contactForm.line2,
            city: contactForm.city,
            region: contactForm.region,
            postalCode: contactForm.postalCode,
            country: contactForm.country,
          },
          socialLinks: {
            facebook: contactForm.facebook,
            instagram: contactForm.instagram,
            linkedin: contactForm.linkedin,
          },
          contactDetailsVerified: contactForm.contactDetailsVerified,
        }),
      });
      setHospitals((current) => current.map((item) => item._id === hospital._id ? hospital : item));
      setNotice(contactForm.contactDetailsVerified ? "Verified hospital contact details published." : "Hospital contact settings saved and hidden from public pages.");
    } catch (requestError) { setError(requestError.message); }
  };

  const createSpecialization = async (event) => {
    event.preventDefault();
    setError("");
    try {
      await api("/admin/specializations", { method: "POST", body: JSON.stringify(specializationForm) });
      setSpecializationForm({ name: "", description: "" });
      setNotice("Specialization added.");
      await refresh();
    } catch (requestError) { setError(requestError.message); }
  };

  const toggleSpecialization = async (item) => {
    setError("");
    try {
      await api(`/admin/specializations/${item._id}`, { method: "PATCH", body: JSON.stringify({ isActive: !item.isActive }) });
      setNotice(`${item.name} is now ${item.isActive ? "inactive" : "active"}.`);
      await refresh();
    } catch (requestError) { setError(requestError.message); }
  };

  const createDoctor = async (event) => {
    event.preventDefault();
    setError("");
    if (doctorImageFile && !["image/jpeg", "image/png", "image/webp"].includes(doctorImageFile.type)) {
      setError("Choose a JPEG, PNG, or WebP profile image.");
      return;
    }
    if (doctorImageFile && doctorImageFile.size > 5 * 1024 * 1024) {
      setError("Profile images must be 5 MB or smaller.");
      return;
    }
    let imageUploadError;
    try {
      const { fees, email, password, department, ...fields } = doctorForm;
      const payload = {
        ...fields,
        fees: Number(fees),
        ...(department ? { department } : {}),
        ...(email && password ? { email, password } : {}),
      };
      const { doctor: createdDoctor } = await api("/admin/doctors", { method: "POST", body: JSON.stringify(payload) });
      let savedDoctor = createdDoctor;
      setDoctors((current) => [createdDoctor, ...current.filter((item) => item._id !== createdDoctor._id)]);
      if (doctorImageFile) {
        try {
          const upload = new FormData();
          upload.append("image", doctorImageFile);
          const { doctor: updatedDoctor } = await api(`/admin/doctors/${createdDoctor._id}/image`, { method: "POST", body: upload });
          savedDoctor = updatedDoctor;
          setDoctors((current) => current.map((item) => item._id === updatedDoctor._id ? updatedDoctor : item));
        } catch (requestError) {
          imageUploadError = requestError;
        }
      }
      setDoctorForm({ name: "", speciality: "", fees: "", hospital: "", email: "", password: "" });
      setDoctorImageFile(null);
      await refresh();
      setDoctors((current) => [savedDoctor, ...current.filter((item) => item._id !== savedDoctor._id)]);
      if (imageUploadError) {
        setNotice("Doctor profile was created, but its image could not be uploaded.");
        setError(imageUploadError.message);
      } else {
        setNotice(doctorImageFile ? "Doctor profile and image added." : "Doctor profile added.");
      }
    } catch (requestError) { setError(requestError.message); }
  };

  const toggleDoctor = async (item) => {
    setError("");
    try {
      await api(`/admin/doctors/${item._id}`, { method: "PATCH", body: JSON.stringify({ isActive: !item.isActive }) });
      setNotice(`Dr. ${item.name.replace(/^Dr\.\s*/, "")} is now ${item.isActive ? "hidden from" : "visible in"} the directory.`);
      await refresh();
    } catch (requestError) { setError(requestError.message); }
  };

  const completeAppointment = async (appointmentId) => {
    setError("");
    try {
      await api(`/appointments/${appointmentId}/complete`, { method: "PATCH" });
      setNotice("Appointment marked complete.");
      await refresh();
    } catch (requestError) { setError(requestError.message); }
  };

  const setAvailability = async (event) => {
    event.preventDefault();
    setError("");
    if (!availabilitySlots.length) {
      setError("Choose at least one time slot.");
      return;
    }
    try {
      await api(`/doctors/${doctor._id}/availability`, { method: "POST", body: JSON.stringify({ date: availabilityDate, slots: availabilitySlots }) });
      setNotice("Availability saved for this date.");
    } catch (requestError) { setError(requestError.message); }
  };

  const addMedicalRecord = async (appointmentId, event) => {
    event.preventDefault();
    setError("");
    setSavingRecordFor(appointmentId);
    try {
      await api("/medical-records", { method: "POST", body: JSON.stringify({ appointmentId, ...recordDraft }) });
      setNotice("Private medical record saved for this completed visit.");
      setRecordFormFor("");
      setRecordDraft({ recordType: "note", title: "", content: "" });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingRecordFor("");
    }
  };

  const updateBedInventory = async (hospitalId, inventory) => {
    setBedError("");
    setSavingBedHospital(hospitalId);
    try {
      await api(`/admin/hospitals/${hospitalId}/beds`, { method: "PATCH", body: JSON.stringify(inventory) });
      setNotice("Verified bed inventory saved.");
      await loadBedAvailability();
    } catch (requestError) {
      setBedError(requestError.message);
    } finally {
      setSavingBedHospital("");
    }
  };

  if (loading) return <div className="loading-line page-loading">Preparing your dashboard…</div>;
  return (
    <div className={isAdmin ? "staff-page admin-dashboard-page" : "staff-page"}>
      {isAdmin ? <section className="admin-dashboard-banner">
        <div>
          <span className="admin-dashboard-eyebrow">HOSPITAL OPERATIONS</span>
          <h1>Welcome back, {user?.name || "Admin"}</h1>
          <p>Manage hospital activity, care teams, appointments, and payments.</p>
        </div>
        <div className="admin-dashboard-banner-actions">
          <span>{new Date().toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</span>
          <button type="button" onClick={exportAdminAppointments}>Generate report <span aria-hidden="true">↗</span></button>
        </div>
      </section> : <div className="page-intro"><span className="eyebrow">CLINICIAN PORTAL</span><h1>Welcome, {doctor?.name || user?.name}</h1><p>Review your schedule and manage your appointment availability.</p></div>}
      {isAdmin && <nav className="dashboard-shortcuts" aria-label="Admin dashboard sections">
        {adminSectionLinks.filter(([id]) => canManageMedicalRecords || id !== "admin-medical-records").map(([id, label]) => <a key={id} href={`#${id}`}>{label}<span aria-hidden="true">↓</span></a>)}
      </nav>}
      {error && <div className="inline-error error-banner" role="alert">{error}</div>}
      {notice && <div className="success-banner" role="status"><span>✓</span>{notice}<button onClick={() => setNotice("")} aria-label="Dismiss">×</button></div>}
      {isAdmin && <SmartHospitalOverviewWidget />}
      {canCreateHospitalAdmin && <RaichurSampleSeedCard onSeeded={() => void refresh()} />}
      {isAdmin ? (
        <>
          <div className="admin-dashboard-metrics" id="admin-overview">
            {[
              ["Active hospitals", analytics?.metrics.totalHospitals, "⌂", "admin-locations", "Registered care locations"],
              ["Active doctors", analytics?.metrics.totalDoctors, "✚", "admin-locations", "Approved care professionals"],
              ["Total patients", analytics?.metrics.totalPatients, "▧", "admin-patients", "Registered patient accounts"],
              ["Today's appointments", analytics?.metrics.todayAppointments, "◷", "admin-appointments", "Scheduled today (UTC)"],
              ["Verified available beds", bedSnapshot?.summary.configuredHospitalCount ? bedSnapshot.summary.availableBeds.toLocaleString("en-IN") : "—", "▣", "admin-beds", bedSnapshot ? "Hospital-level verified counts" : "Loading current bed inventory"],
              ["Revenue received", `₹${analytics?.metrics.revenue?.toLocaleString("en-IN") ?? "—"}`, "₹", "admin-payments", "Verified paid transactions"],
            ].map(([label, value, icon, target, description]) => <a className="admin-dashboard-metric" href={`#${target}`} key={label}>
              <span className="admin-dashboard-metric-icon" aria-hidden="true">{icon}</span>
              <small>{label}</small>
              <strong>{value ?? "—"}</strong>
              <span className="admin-dashboard-metric-description">{description}</span>
            </a>)}
          </div>
          <details className="admin-additional-metrics">
            <summary>View additional hospital metrics</summary>
            <div className="admin-secondary-metric-grid">
              {[
                ["Total appointments", analytics?.metrics.totalAppointments],
                ["Pending appointments", analytics?.metrics.pendingAppointments],
                ["Confirmed appointments", analytics?.metrics.confirmedAppointments],
                ["Completed appointments", analytics?.metrics.completedAppointments],
                ["Cancelled appointments", analytics?.metrics.cancelledAppointments],
                ["Pending doctor approvals", analytics?.metrics.pendingDoctorApprovals],
                ["Active emergency requests", analytics?.metrics.activeEmergencyRequests],
                ["Ambulance requests", analytics?.metrics.ambulanceRequests],
              ].map(([label, value]) => <div key={label}><span>{label}</span><strong>{value ?? "—"}</strong></div>)}
            </div>
          </details>
          <div className="admin-overview-primary-grid">
            <section className="admin-overview-card admin-appointment-trend">
              <div className="admin-overview-card-heading">
                <div><h2>Appointments overview</h2><p>Daily booking activity for the last seven days</p></div>
                <span className="admin-overview-period">7 days</span>
              </div>
              <div className="admin-trend-summary"><strong>{analytics ? appointmentsInTrend.toLocaleString("en-IN") : "—"}</strong><span>appointments this week</span></div>
              <svg className="admin-trend-chart" viewBox="0 0 640 215" role="img" aria-label="Appointments booked per day over the last seven days">
                <defs><linearGradient id="admin-trend-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#438af2" stopOpacity=".22" /><stop offset="100%" stopColor="#438af2" stopOpacity="0" /></linearGradient></defs>
                {[38, 101, 164].map((y, index) => <g key={y}>
                  <line x1="42" x2="612" y1={y} y2={y} stroke="#e9eef5" strokeDasharray={index === 2 ? "0" : "4 5"} />
                  <text x="30" y={y + 4} textAnchor="end" fill="#93a0b0" fontSize="10">{index === 0 ? trendMax : index === 1 ? Math.round(trendMax / 2) : 0}</text>
                </g>)}
                <path d={trendArea} fill="url(#admin-trend-fill)" />
                <polyline points={trendLine} fill="none" stroke="#438af2" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                {trendPoints.map((point) => <g key={point.date}>
                  <circle cx={point.x} cy={point.y} r="4" fill="#fff" stroke="#438af2" strokeWidth="2" />
                  <text x={point.x} y="194" textAnchor="middle" fill="#8794a5" fontSize="10">{new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" }).format(new Date(`${point.date}T00:00:00Z`))}</text>
                  <title>{point.date}: {point.appointments} appointments</title>
                </g>)}
              </svg>
              {!analytics ? <p className="admin-overview-empty-note">Appointment data is unavailable.</p> : !appointmentsInTrend && <p className="admin-overview-empty-note">No appointment activity recorded in this period.</p>}
            </section>
            <section className="admin-overview-card admin-hospital-overview">
              <div className="admin-overview-card-heading">
                <div><h2>Hospitals</h2><p>Care locations in your network</p></div>
                <a href="#admin-locations">View all <span aria-hidden="true">→</span></a>
              </div>
              <div className="admin-hospital-preview-list">
                {hospitals.slice(0, 4).map((hospital) => {
                  const doctorCount = doctors.filter((clinician) => String(clinician.hospital?._id || clinician.hospital || "") === String(hospital._id)).length;
                  const isActive = hospital.isActive !== false;
                  return <div className="admin-hospital-preview" key={hospital._id}>
                    <span className="admin-hospital-preview-icon" aria-hidden="true">⌂</span>
                    <span className="admin-hospital-preview-copy"><strong>{hospital.name}</strong><small>{hospital.city || hospital.address?.city || "Location not listed"} · {doctorCount} registered doctors</small></span>
                    <span className={`admin-hospital-status ${isActive ? "is-active" : "is-inactive"}`}>{isActive ? "Active" : "Inactive"}</span>
                  </div>;
                })}
                {!hospitals.length && <p className="admin-overview-empty-note">No hospitals are available yet.</p>}
              </div>
            </section>
          </div>
          <div className="admin-overview-secondary-grid">
            <section className="admin-overview-card admin-recent-appointments">
              <div className="admin-overview-card-heading">
                <div><h2>Recent appointments</h2><p>Latest activity across the hospital</p></div>
                <a href="#admin-appointments">View all <span aria-hidden="true">→</span></a>
              </div>
              <div className="admin-compact-appointment-list">
                {appointments.slice(0, 5).map((item) => <div className="admin-compact-appointment" key={item._id}>
                  <span className="admin-compact-appointment-icon" aria-hidden="true">▣</span>
                  <span className="admin-compact-appointment-copy"><strong>{item.patient?.user?.name || "Patient"}</strong><small>{item.doctor?.name || "Doctor"} · {formatDate(item.date)} · {item.slot}</small></span>
                  <span className={`status-pill status-${item.status}`}>{item.status}</span>
                  {item.status === "pending" && <span className="admin-compact-actions"><button type="button" onClick={() => updateAppointmentStatus(item._id, "confirmed")}>Accept</button><button type="button" onClick={() => updateAppointmentStatus(item._id, "rejected")}>Reject</button></span>}
                  {item.status === "in-consultation" && <button type="button" className="admin-compact-action-button" onClick={() => completeAppointment(item._id)}>Complete</button>}
                </div>)}
                {!appointments.length && <p className="admin-overview-empty-note">No appointments have been booked yet.</p>}
              </div>
            </section>
            <section className="admin-overview-card admin-queue-overview">
              <div className="admin-overview-card-heading">
                <div><h2>Live queues</h2><p>{adminQueueError ? "Queue count unavailable" : `${adminQueues.reduce((total, { queue }) => total + Number(queue.waitingCount || 0), 0)} patients waiting`}</p></div>
                <a href="#admin-queues">Monitor <span aria-hidden="true">→</span></a>
              </div>
              {adminQueueError ? <p className="admin-overview-empty-note">Queue status is temporarily unavailable.</p> : adminQueues.slice(0, 3).map(({ doctor: clinician, queue }) => <div className="admin-queue-preview" key={`${clinician.id}-${queue.date}`}>
                <span className="admin-queue-preview-icon" aria-hidden="true">◷</span>
                <span className="admin-queue-preview-copy"><strong>{clinician.name}</strong><small>{queue.isPaused ? "Queue paused" : `${queue.waitingCount} waiting`} · {queue.currentServing?.queueToken ? `Now serving #${queue.currentServing.queueToken}` : "Not started"}</small></span>
                <span className={`admin-hospital-status ${queue.isPaused ? "is-inactive" : "is-active"}`}>{queue.isPaused ? "Paused" : "Live"}</span>
              </div>)}
              {!adminQueueError && !adminQueues.length && <p className="admin-overview-empty-note">No active clinic queues were found for today.</p>}
            </section>
            <section className="admin-overview-card admin-payment-overview">
              <div className="admin-overview-card-heading">
                <div><h2>Payment summary</h2><p>Verified collections by payment method</p></div>
                <a href="#admin-payments">Details <span aria-hidden="true">→</span></a>
              </div>
              <div className="admin-payment-total"><span>Total collected</span><strong>{paymentSummary ? `₹${totalCollected.toLocaleString("en-IN")}` : "—"}</strong></div>
              <div className="admin-payment-progress" role="img" aria-label="Share of online and cash payments collected">
                <span style={{ width: `${paymentSummary ? onlineShare : 0}%` }} />
              </div>
              <div className="admin-payment-method-row"><span><i className="online-payment-dot" />Online</span><strong>{paymentSummary ? `₹${onlinePaid.toLocaleString("en-IN")}` : "—"}</strong></div>
              <div className="admin-payment-method-row"><span><i className="cash-payment-dot" />Cash</span><strong>{paymentSummary ? `₹${cashPaid.toLocaleString("en-IN")}` : "—"}</strong></div>
              <p className="admin-payment-pending">{paymentSummary ? paymentSummary.pendingCash : "—"} pending cash payments</p>
            </section>
          </div>
          <section className="staff-card live-queue-admin-card" id="admin-queues">
            <div className="staff-section-heading">
              <div><h2>Live clinic queues</h2><p>Current tokens, patient flow, and pause status across active clinics. Last synced {adminQueuesUpdatedAt ? adminQueuesUpdatedAt.toLocaleTimeString() : "not yet"}.</p></div>
              <button type="button" className="subtle-button" onClick={() => refresh()}>Refresh</button>
            </div>
            {adminQueueError && <p className="inline-error" role="alert">Live queues could not be loaded: {adminQueueError}</p>}
            {!adminQueueError && adminQueues.length ? <div className="live-queue-admin-list">
              {adminQueues.map(({ doctor: clinician, queue }) => (
                <article className="live-queue-admin-doctor" key={`${clinician.id}-${queue.date}`}>
                  <div className="live-queue-admin-heading">
                    <span><strong>{clinician.name}</strong><small>{clinician.speciality} · {clinician.hospital}</small></span>
                    <span className={queue.isPaused ? "queue-live-paused" : "queue-live-active"}>{queue.isPaused ? "Paused" : "Active"}</span>
                  </div>
                  <div className="live-queue-admin-stats">
                    <span><small>Now serving</small><strong>{queue.currentServing?.queueToken ? `#${queue.currentServing.queueToken}` : "Not started"}</strong></span>
                    <span><small>Waiting</small><strong>{queue.waitingCount}</strong></span>
                    <span><small>Scheduled</small><strong>{queue.scheduledCount}</strong></span>
                  </div>
                  <div className="live-queue-admin-patients">
                    {queue.appointments.map((item) => <div key={item.appointmentId}>
                      <span><strong>#{item.queueToken ?? "—"} · {item.patientName}</strong><small>{item.slot} · {item.status.replaceAll("-", " ")} · {item.patientsAhead} ahead</small></span>
                      <span>{item.estimatedWaitMinutes == null ? "Paused" : `~${item.estimatedWaitMinutes} min`}</span>
                    </div>)}
                  </div>
                </article>
              ))}
            </div> : !adminQueueError && <p className="muted-copy">No active clinic queues were found for today.</p>}
          </section>
          <section className="staff-card payment-management-card" id="admin-payments">
            <div className="staff-section-heading">
              <div><h2>Payments, cash collection & refunds</h2><p>Online payment states are provider-verified. Cash is marked paid only by authorized reception or admin staff.</p></div>
              <div className="payment-management-tools">
                <label>Status filter<select value={paymentFilter} onChange={(event) => { setPaymentFilter(event.target.value); loadAdminPayments(event.target.value); }}><option value="">All statuses</option><option value="pending">Pending</option><option value="processing">Processing</option><option value="paid">Paid</option><option value="failed">Failed</option><option value="refund-pending">Refund pending</option><option value="refunded">Refunded</option><option value="cancelled">Cancelled</option></select></label>
                <button type="button" className="subtle-button" onClick={() => loadAdminPayments()}>Refresh</button>
              </div>
            </div>
            <div className="staff-metrics payment-admin-metrics">
              <div className="metric-card"><small>Online payments received</small><strong>₹{paymentSummary?.paidOnline?.toLocaleString("en-IN") ?? "—"}</strong></div>
              <div className="metric-card"><small>Cash collected</small><strong>₹{paymentSummary?.cashCollected?.toLocaleString("en-IN") ?? "—"}</strong></div>
              <div className="metric-card"><small>Pending cash payments</small><strong>{paymentSummary?.pendingCash ?? "—"}</strong></div>
              <div className="metric-card"><small>Failed / refund pending</small><strong>{paymentSummary ? `${paymentSummary.failed} / ${paymentSummary.refundPending}` : "—"}</strong></div>
            </div>
            {adminPayments.length ? <div className="payment-management-list">
              {adminPayments.map((payment) => <div className="staff-row payment-management-row" key={payment.id}>
                <span><strong>{payment.patient.name} · ₹{payment.amount.toLocaleString("en-IN")}</strong><small>{payment.paymentMethod === "cash-at-hospital" ? "Cash at Hospital" : "Razorpay"} · {payment.appointment?.doctor || "Appointment"} · {payment.appointment?.date ? `${formatDate(payment.appointment.date)} ${payment.appointment.slot || ""}` : "Appointment details unavailable"}</small></span>
                <span className={`status-pill status-${payment.status}`}>{payment.status.replaceAll("-", " ")}</span>
                <div className="payment-management-actions">
                  {payment.paymentMethod === "cash-at-hospital" && payment.status === "pending" && <button type="button" className="button button-outline button-small" onClick={() => collectCashPayment(payment.id)}>Confirm cash received</button>}
                  {payment.status === "paid" && canManageRefunds && <button type="button" className="subtle-button" onClick={() => requestPaymentRefund(payment)}>Request refund</button>}
                  {payment.paymentMethod === "cash-at-hospital" && payment.status === "refund-pending" && canManageRefunds && <button type="button" className="button button-outline button-small" onClick={() => confirmCashRefund(payment.id)}>Confirm cash refund</button>}
                </div>
                {payment.receiptNumber && <small className="payment-receipt-number">Receipt {payment.receiptNumber}</small>}
              </div>)}
            </div> : <p className="muted-copy">{paymentFilter ? "No payments match this status." : "No payment records yet."}</p>}
            <p className="payment-admin-note">Showing the latest {adminPayments.length} payment records. Provider transaction identifiers are not displayed.</p>
          </section>
          <Suspense fallback={<div className="loading-line">Loading emergency operations…</div>}>
            <AdminEmergencyPanel />
          </Suspense>
          {canManageMedicalRecords && <section className="staff-card medical-record-admin-card" id="admin-medical-records">
            <div className="staff-section-heading">
              <div><h2>Medical-record storage</h2><p>Monitor storage usage and retention without exposing clinical record contents.</p></div>
              <button type="button" className="subtle-button" onClick={() => refresh()}>Refresh</button>
            </div>
            {medicalRecordError && <p className="inline-error" role="alert">{medicalRecordError}</p>}
            <div className="staff-metrics medical-record-admin-metrics">
              <div className="metric-card"><small>Medical records</small><strong>{medicalRecordOverview?.storage.totalRecords ?? "—"}</strong></div>
              <div className="metric-card"><small>Private files</small><strong>{medicalRecordOverview?.storage.privateFiles ?? "—"}</strong></div>
              <div className="metric-card"><small>Storage used</small><strong>{medicalRecordOverview ? formatBytes(medicalRecordOverview.storage.storedBytes) : "—"}</strong></div>
              <div className="metric-card"><small>Upload errors · 7 days</small><strong>{medicalRecordOverview?.uploadFailuresLast7Days ?? "—"}</strong></div>
            </div>
            <div className="medical-record-retention-note"><strong>Retention policy: manual</strong><span>{medicalRecordOverview?.retentionPolicy.description || "No automatic file deletion is configured. Patients can delete files they uploaded."}</span></div>
          </section>}
          <section className="staff-card bed-availability-card" id="admin-beds">
            <div className="staff-section-heading">
              <div><h2>Smart bed availability</h2><p>Hospital staff-maintained counts, refreshed from the database every 30 seconds.</p></div>
              <div className="bed-aggregate-actions"><Link className="subtle-button" to="/beds">Manage individual beds</Link><button type="button" className="subtle-button" onClick={() => loadBedAvailability()} disabled={!bedSnapshot}>Refresh now</button></div>
            </div>
            <p className="bed-data-note">ICU and emergency beds are subsets of total beds and may overlap. Only configured hospitals are included in summary totals.</p>
            {bedError && <p className="inline-error" role="alert">{bedError}</p>}
            {!bedSnapshot ? <p className="muted-copy">Loading current bed inventory…</p> : <>
              {bedSnapshot.summary.configuredHospitalCount > 0 ? <>
                <div className="staff-metrics bed-metrics">
                  {[
                    ["Total beds", bedSnapshot.summary.totalBeds],
                    ["Available beds", bedSnapshot.summary.availableBeds],
                    ["Occupied beds", bedSnapshot.summary.occupiedBeds],
                    ["ICU available", bedSnapshot.summary.icuAvailableBeds],
                    ["Emergency available", bedSnapshot.summary.emergencyAvailableBeds],
                  ].map(([label, value]) => <div className="metric-card" key={label}><small>{label}</small><strong>{value.toLocaleString("en-IN")}</strong></div>)}
                </div>
                {bedOccupancyPercentage !== null && <div className="bed-occupancy">
                  <div><span>Overall occupancy</span><strong>{bedOccupancyPercentage}%</strong></div>
                  <div className="bed-occupancy-track" role="progressbar" aria-label="Overall bed occupancy" aria-valuemin="0" aria-valuemax="100" aria-valuenow={bedOccupancyPercentage}><span style={{ width: `${bedOccupancyPercentage}%` }} /></div>
                </div>}
                <p className="muted-copy">Showing {bedSnapshot.summary.configuredHospitalCount} of {bedSnapshot.summary.hospitalCount} hospitals with verified counts{bedCheckedAt ? ` · Last checked ${bedCheckedAt.toLocaleTimeString()}` : ""}.</p>
              </> : <p className="muted-copy">No hospital bed counts have been entered yet. Add verified figures below to enable occupancy totals.</p>}
              <div className="bed-hospital-list">
                {bedSnapshot.hospitals.map((item) => <BedInventoryEditor key={item.id} hospital={item} saving={savingBedHospital === item.id} busy={Boolean(savingBedHospital)} onSave={updateBedInventory} />)}
              </div>
            </>}
          </section>
          <div className="admin-nav-anchor" id="admin-analytics" aria-hidden="true" />
          <section className="staff-card demand-card"><div className="staff-section-heading"><div><h2>Appointment demand</h2><p>Daily visits over the last 30 days · historical-average forecast {analytics?.demand.forecastNext30Days ?? 0} next month</p></div><span className="eyebrow">30 DAY VIEW</span></div><div className="bar-chart" aria-label="Daily appointment volume chart">{chartBars.map((item) => <div className="bar-column" key={item._id} title={`${item._id}: ${item.appointments} appointments`}><span style={{ height: `${Math.max(7, item.appointments / Math.max(1, ...chartBars.map((bar) => bar.appointments)) * 100)}%` }} /><small>{item._id.slice(8)}</small></div>)}</div><div className="specialty-demand">{(analytics?.demand.specialties || []).map((item) => <span key={item._id}>{item._id}<b>{item.appointments}</b></span>)}</div><div className="management-grid analytics-performance">
            <div><h3>Hospital activity</h3>{(analytics?.demand.hospitals || []).map((item) => <div className="analytics-row" key={item._id}><span>{item.name}</span><strong>{item.appointments}</strong></div>)}{!analytics?.demand.hospitals?.length && <p className="muted-copy">No hospital appointment activity in this period.</p>}</div>
            <div><h3>Completed visits by doctor</h3>{(analytics?.demand.doctors || []).map((item) => <div className="analytics-row" key={item._id}><span>{item.name}<small>{item.speciality}</small></span><strong>{item.completedAppointments}</strong></div>)}{!analytics?.demand.doctors?.length && <p className="muted-copy">No completed visits in this period.</p>}</div>
          </div></section>
          <section className="staff-card" id="admin-appointments">
            <div className="staff-section-heading"><div><h2>Appointment management</h2><p>Search, filter, progress visits, or export matching records. Exports are audit logged.</p></div><div className="appointment-heading-actions"><span className="appointment-count">{appointmentPage.total} records</span><button type="button" className="button button-outline button-small" onClick={exportAdminAppointments}>Export CSV</button></div></div>
            <form className="manage-form" onSubmit={(event) => { event.preventDefault(); loadAdminAppointments(1); }}>
              <div className="manage-form-row">
                <input aria-label="Search appointments" placeholder="Patient, doctor, hospital, or appointment ID" value={appointmentFilters.search} onChange={(event) => setAppointmentFilters({ ...appointmentFilters, search: event.target.value })} />
                <select aria-label="Filter by appointment status" value={appointmentFilters.status} onChange={(event) => setAppointmentFilters({ ...appointmentFilters, status: event.target.value })}>
                  <option value="">All statuses</option>
                  {["pending", "confirmed", "checked-in", "in-consultation", "completed", "rejected", "cancelled", "no-show"].map((status) => <option value={status} key={status}>{status}</option>)}
                </select>
                <input aria-label="Appointments from date" type="date" value={appointmentFilters.from} onChange={(event) => setAppointmentFilters({ ...appointmentFilters, from: event.target.value })} />
                <input aria-label="Appointments to date" type="date" value={appointmentFilters.to} onChange={(event) => setAppointmentFilters({ ...appointmentFilters, to: event.target.value })} />
              </div>
              <button className="button button-outline button-small">Apply filters</button>
            </form>
            {adminAppointments.map((item) => {
              const nextStatuses = {
                pending: ["confirmed", "rejected", "cancelled"],
                confirmed: ["checked-in", "cancelled", "no-show", ...(item.visitType === "online" ? ["in-consultation"] : [])],
                "checked-in": ["in-consultation"],
                "in-consultation": ["completed"],
              }[item.status] || [];
              return <div className="staff-row" key={item._id}>
                <span><strong>{item.patient?.user?.name || "Patient"} · {item.doctor?.name || "Doctor"}</strong><small>{item.hospital?.name || "Hospital"} · {formatDate(item.date)} · {item.slot}</small></span>
                <span className={`status-pill status-${item.status}`}>{item.status}</span>
                {nextStatuses.length > 0 && <select aria-label={`Update appointment ${item._id}`} value="" onChange={(event) => { if (event.target.value) setAdminAppointmentStatus(item._id, event.target.value); }}>
                  <option value="">Change status</option>
                  {nextStatuses.map((status) => <option value={status} key={status}>{status}</option>)}
                </select>}
                {["pending", "confirmed"].includes(item.status) && <details>
                  <summary>Reschedule</summary>
                  <form className="manage-form" onSubmit={(event) => rescheduleAppointment(item._id, event)}>
                    <input type="date" name="date" min={hospitalDate(0)} defaultValue={new Date(item.date).toISOString().slice(0, 10)} required />
                    <input type="time" name="slot" defaultValue={item.slot} required />
                    <button className="subtle-button">Save time</button>
                  </form>
                </details>}
              </div>;
            })}
            {!adminAppointments.length && <p className="muted-copy">No appointments match these filters.</p>}
            <div className="manage-form-row"><button className="subtle-button" disabled={appointmentPage.page <= 1} onClick={() => loadAdminAppointments(appointmentPage.page - 1)}>Previous</button><span className="muted-copy">Page {appointmentPage.page} of {Math.max(1, appointmentPage.totalPages)}</span><button className="subtle-button" disabled={appointmentPage.page >= appointmentPage.totalPages} onClick={() => loadAdminAppointments(appointmentPage.page + 1)}>Next</button></div>
          </section>
          <div className="management-grid" id="admin-locations">
            <section className="staff-card">
              <div className="staff-section-heading"><div><h2>Hospital, departments & specialties</h2><p>Manage multiple care locations and their service categories.</p></div></div>
              <form className="manage-form" onSubmit={createHospital}>
                <strong>Add a hospital</strong>
                <input placeholder="Hospital name" value={hospitalForm.name} onChange={(event) => setHospitalForm({ ...hospitalForm, name: event.target.value })} required />
                <label>Hospital type
                  <select value={hospitalForm.hospitalType} onChange={(event) => setHospitalForm({ ...hospitalForm, hospitalType: event.target.value })}>
                    <option value="general">General</option><option value="multispecialty">Multispecialty</option><option value="specialty">Specialty</option><option value="clinic">Clinic</option><option value="maternity">Maternity</option><option value="pediatric">Pediatric</option>
                  </select>
                </label>
                <div className="manage-form-row">
                  <input placeholder="Address line 1" autoComplete="address-line1" maxLength="120" value={hospitalForm.line1} onChange={(event) => setHospitalForm({ ...hospitalForm, line1: event.target.value })} />
                </div>
                <div className="manage-form-row">
                  <input placeholder="City" autoComplete="address-level2" maxLength="80" value={hospitalForm.city} onChange={(event) => setHospitalForm({ ...hospitalForm, city: event.target.value })} />
                  <input placeholder="Postal code" autoComplete="postal-code" maxLength="20" value={hospitalForm.postalCode} onChange={(event) => setHospitalForm({ ...hospitalForm, postalCode: event.target.value })} />
                </div>
                <div className="manage-form-row">
                  <input placeholder="State" autoComplete="address-level1" maxLength="80" value={hospitalForm.region} onChange={(event) => setHospitalForm({ ...hospitalForm, region: event.target.value })} />
                </div>
                <div className="manage-form-row">
                  <input type="tel" placeholder="Phone" autoComplete="tel" maxLength="30" value={hospitalForm.phone} onChange={(event) => setHospitalForm({ ...hospitalForm, phone: event.target.value })} />
                </div>
                <label>Facilities (comma-separated)
                  <input maxLength="500" placeholder="Pharmacy, laboratory, parking" value={hospitalForm.facilities} onChange={(event) => setHospitalForm({ ...hospitalForm, facilities: event.target.value })} />
                </label>
                <label>Services (comma-separated)
                  <input maxLength="500" placeholder="Emergency, imaging, maternity" value={hospitalForm.services} onChange={(event) => setHospitalForm({ ...hospitalForm, services: event.target.value })} />
                </label>
                <label>Hospital image (optional)
                  <input type="file" accept="image/jpeg,image/png,image/webp" disabled={Boolean(uploadingHospitalImage)} onChange={(event) => setHospitalImageFile(event.currentTarget.files?.[0] || null)} />
                  <small>{hospitalImageFile ? hospitalImageFile.name : "JPEG, PNG, or WebP · maximum 5 MB"}</small>
                </label>
                <label className="contact-verification-toggle"><input type="checkbox" checked={hospitalForm.hasEmergencyDepartment} onChange={(event) => setHospitalForm({ ...hospitalForm, hasEmergencyDepartment: event.target.checked })} /><span>Has an emergency department</span></label>
                <button className="button button-primary button-small" disabled={Boolean(uploadingHospitalImage)}>Add hospital</button>
              </form>
              <section className="hospital-admin-list" aria-label="Hospital locations">
                <div className="staff-section-heading">
                  <div><h3>Hospital locations</h3><p>Assign clinicians to a location and publish its verified details.</p></div>
                  <span className="appointment-count">{hospitals.length} hospitals</span>
                </div>
                {hospitals.length ? hospitals.map((hospital) => {
                  const doctorCount = doctors.filter((item) => String(item.hospital?._id || item.hospital) === String(hospital._id)).length;
                  const address = hospital.address || {};
                  const locationDetails = [address.line1, address.line2, address.city, address.region, address.postalCode]
                    .filter(Boolean)
                    .join(", ");
                  return <div className="staff-row hospital-admin-row doctor-admin-row" key={hospital._id}>
                    {hospital.image
                      ? <img className="doctor-admin-thumbnail" src={hospital.image} alt="" />
                      : <span className="doctor-admin-thumbnail-placeholder" aria-hidden="true">{hospital.name.slice(0, 1).toUpperCase()}</span>}
                    <span>
                      <strong>{hospital.name}</strong>
                      <small>{[locationDetails || "Location details not added", hospital.phone, `${doctorCount} doctor${doctorCount === 1 ? "" : "s"}`, hospital.isActive ? "Active" : "Inactive"].filter(Boolean).join(" · ")}</small>
                    </span>
                    <label className="doctor-admin-upload">{uploadingHospitalImage === hospital._id ? "Uploading…" : hospital.image ? "Change image" : "Upload image"}
                      <input type="file" accept="image/jpeg,image/png,image/webp" aria-label={`Upload hospital image for ${hospital.name}`} disabled={Boolean(uploadingHospitalImage)} onChange={(event) => uploadHospitalProfileImage(hospital._id, event)} />
                    </label>
                    <button className="subtle-button" type="button" onClick={() => openHospitalContactSettings(hospital._id)}>Edit public contact</button>
                  </div>;
                }) : <p className="muted-copy">No hospitals have been added yet.</p>}
              </section>
              <DepartmentManagement
                user={user}
                hospitals={hospitals}
                departments={departments}
                doctors={doctors}
                setDepartments={setDepartments}
                onRefresh={refresh}
              />
              <form className="manage-form" onSubmit={createSpecialization}>
                <strong>Add a specialization</strong>
                <input placeholder="Specialization name" value={specializationForm.name} onChange={(event) => setSpecializationForm({ ...specializationForm, name: event.target.value })} minLength="2" maxLength="100" required />
                <input placeholder="Description (optional)" value={specializationForm.description} onChange={(event) => setSpecializationForm({ ...specializationForm, description: event.target.value })} maxLength="1000" />
                <button className="button button-outline button-small">Add specialization</button>
              </form>
              <div className="doctor-manage-list">{specializations.map((item) => <div className="staff-row" key={item._id}><span><strong>{item.name}</strong><small>{item.description || "Care specialty"}</small></span><button className="subtle-button" onClick={() => toggleSpecialization(item)}>{item.isActive ? "Deactivate" : "Activate"}</button></div>)}</div>
            </section>
            <section className="staff-card"><div className="staff-section-heading"><div><h2>Doctor directory</h2><p>Manage clinician profiles and sign-in accounts.</p></div><span className="appointment-count">{doctors.length} doctors</span></div><form className="manage-form" onSubmit={createDoctor}><strong>Add a doctor</strong><div className="manage-form-row"><input placeholder="Doctor name" value={doctorForm.name} onChange={(event) => setDoctorForm({ ...doctorForm, name: event.target.value })} required /><input placeholder="Specialty" value={doctorForm.speciality} onChange={(event) => setDoctorForm({ ...doctorForm, speciality: event.target.value })} required /></div><div className="manage-form-row"><input type="number" placeholder="Fee (INR)" value={doctorForm.fees} onChange={(event) => setDoctorForm({ ...doctorForm, fees: event.target.value })} min="0" required /><select value={doctorForm.hospital} onChange={(event) => setDoctorForm({ ...doctorForm, hospital: event.target.value })} required><option value="">Select hospital</option>{hospitals.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select></div><select value={doctorForm.department} onChange={(event) => setDoctorForm({ ...doctorForm, department: event.target.value })}><option value="">Select department (optional)</option>{departments.filter((item) => item.isActive !== false).map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select><div className="manage-form-row"><input type="email" placeholder="Doctor login email" value={doctorForm.email} onChange={(event) => setDoctorForm({ ...doctorForm, email: event.target.value })} /><input type="password" placeholder="Temporary password (12+ chars)" value={doctorForm.password} onChange={(event) => setDoctorForm({ ...doctorForm, password: event.target.value })} minLength="12" /></div><label>Profile image (optional)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setDoctorImageFile(event.currentTarget.files?.[0] || null)} /><small>JPEG, PNG, or WebP · maximum 5 MB</small></label><button className="button button-primary button-small">Add doctor</button></form><div className="doctor-manage-list">{visibleDoctors.map((item) => <div className="staff-row doctor-admin-row" key={item._id}>{item.image ? <img className="doctor-admin-thumbnail" src={item.image} alt="" /> : <span className="doctor-admin-thumbnail-placeholder" aria-hidden="true">{item.name.slice(0, 1).toUpperCase()}</span>}<span><strong>{item.name}</strong><small>{item.speciality} · <span className={`status-pill status-${item.approvalStatus || "approved"}`}>{item.approvalStatus || "approved"}</span>{item.licenseNumber && ` · License ${item.licenseNumber}`}</small></span><label className="doctor-admin-upload">{uploadingDoctorImage === item._id ? "Uploading…" : "Upload photo"}<input type="file" accept="image/jpeg,image/png,image/webp" aria-label={`Upload profile image for ${item.name}`} disabled={Boolean(uploadingDoctorImage)} onChange={(event) => uploadDoctorProfileImage(item._id, event)} /></label>{item.approvalStatus === "pending" ? <><button className="subtle-button" onClick={() => setDoctorApproval(item._id, "approved")}>Approve</button><button className="subtle-button" onClick={() => setDoctorApproval(item._id, "rejected")}>Reject</button></> : item.approvalStatus === "rejected" ? <button className="subtle-button" onClick={() => setDoctorApproval(item._id, "approved")}>Approve</button> : <button className="subtle-button" onClick={() => toggleDoctor(item)}>{item.isActive ? "Deactivate" : "Activate"}</button>}</div>)}</div></section>
          </div>
          <section className="staff-card public-contact-settings" id="admin-settings">
            <div className="staff-section-heading"><div><h2>Public hospital contact</h2><p>Only publish contact information you have verified with the hospital.</p></div></div>
            <label className="manage-form">Hospital
              <select value={contactHospitalId} onChange={(event) => selectContactHospital(event.target.value)}>
                <option value="">Select a hospital to edit</option>
                {hospitals.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
              </select>
            </label>
            {contactHospitalId && <form className="manage-form contact-settings-form" onSubmit={updateHospitalContact}>
              <strong>Contact details</strong>
              <div className="manage-form-row">
                <label>Phone<input type="tel" maxLength="30" value={contactForm.phone} onChange={(event) => setContactForm({ ...contactForm, phone: event.target.value })} /></label>
                <label>Emergency phone<input type="tel" maxLength="30" value={contactForm.emergencyPhone} onChange={(event) => setContactForm({ ...contactForm, emergencyPhone: event.target.value })} /></label>
                <label>Email<input type="email" maxLength="254" value={contactForm.email} onChange={(event) => setContactForm({ ...contactForm, email: event.target.value })} /></label>
                <label>Working hours<input maxLength="200" value={contactForm.workingHours} onChange={(event) => setContactForm({ ...contactForm, workingHours: event.target.value })} placeholder="e.g. Monday–Friday, 9am–5pm" /></label>
              </div>
              <label className="contact-verification-toggle"><input type="checkbox" checked={contactForm.hasEmergencyDepartment} onChange={(event) => setContactForm({ ...contactForm, hasEmergencyDepartment: event.target.checked })} /><span>This hospital has an emergency department</span></label>
              <strong>Address</strong>
              <div className="manage-form-row">
                <label>Address line 1<input maxLength="120" value={contactForm.line1} onChange={(event) => setContactForm({ ...contactForm, line1: event.target.value })} /></label>
                <label>City<input maxLength="80" value={contactForm.city} onChange={(event) => setContactForm({ ...contactForm, city: event.target.value })} /></label>
                <label>Region<input maxLength="80" value={contactForm.region} onChange={(event) => setContactForm({ ...contactForm, region: event.target.value })} /></label>
                <label>Postal code<input maxLength="20" value={contactForm.postalCode} onChange={(event) => setContactForm({ ...contactForm, postalCode: event.target.value })} /></label>
                <label>Country<input maxLength="80" value={contactForm.country} onChange={(event) => setContactForm({ ...contactForm, country: event.target.value })} /></label>
              </div>
              <strong>Social media links (HTTPS)</strong>
              <div className="manage-form-row">
                <label>Facebook URL<input type="url" value={contactForm.facebook} onChange={(event) => setContactForm({ ...contactForm, facebook: event.target.value })} placeholder="https://" /></label>
                <label>Instagram URL<input type="url" value={contactForm.instagram} onChange={(event) => setContactForm({ ...contactForm, instagram: event.target.value })} placeholder="https://" /></label>
                <label>LinkedIn URL<input type="url" value={contactForm.linkedin} onChange={(event) => setContactForm({ ...contactForm, linkedin: event.target.value })} placeholder="https://" /></label>
              </div>
              <label className="contact-verification-toggle"><input type="checkbox" checked={contactForm.contactDetailsVerified} onChange={(event) => setContactForm({ ...contactForm, contactDetailsVerified: event.target.checked })} /><span>Publish these verified details on public contact pages and the footer</span></label>
              <button className="button button-primary button-small">Save contact settings</button>
            </form>}
          </section>
          <section className="staff-card account-management">
            <div className="staff-section-heading"><div><h2>Patient & account management</h2><p>Deactivate accounts to revoke access without deleting audit history.</p></div><span className="appointment-count">{users.length} accounts</span></div>
            <form className="manage-form receptionist-account-form" onSubmit={createReceptionist}>
              <strong>Create a receptionist account</strong>
              <p>Each receptionist is assigned to one active hospital and can only view or check in appointments there.</p>
              <div className="manage-form-row">
                <input placeholder="Full name" autoComplete="name" value={receptionistForm.name} onChange={(event) => setReceptionistForm({ ...receptionistForm, name: event.target.value })} minLength="2" maxLength="80" required />
                <input type="email" placeholder="Email address" autoComplete="email" value={receptionistForm.email} onChange={(event) => setReceptionistForm({ ...receptionistForm, email: event.target.value })} required />
                <input type="tel" placeholder="Phone number (optional)" autoComplete="tel" value={receptionistForm.phone} onChange={(event) => setReceptionistForm({ ...receptionistForm, phone: event.target.value })} maxLength="30" />
                <input type="password" placeholder="Temporary password (12+ chars)" autoComplete="new-password" value={receptionistForm.password} onChange={(event) => setReceptionistForm({ ...receptionistForm, password: event.target.value })} minLength="12" maxLength="128" required />
                <select aria-label="Assigned hospital" value={receptionistForm.hospitalId} onChange={(event) => setReceptionistForm({ ...receptionistForm, hospitalId: event.target.value })} required>
                  <option value="">Select hospital</option>
                  {hospitals.filter((hospital) => hospital.isActive !== false).map((hospital) => <option value={hospital._id} key={hospital._id}>{hospital.name}</option>)}
                </select>
              </div>
              <button className="button button-primary button-small" disabled={!hospitals.length}>Create receptionist</button>
            </form>
            {canCreateHospitalAdmin && <form className="manage-form receptionist-account-form" onSubmit={createHospitalAdmin}>
              <strong>Create a Hospital Admin account</strong>
              <p>Only system administrators can create Hospital Admin accounts. Each account is assigned to one active hospital.</p>
              <div className="manage-form-row">
                <input placeholder="Full name" autoComplete="name" value={hospitalAdminForm.name} onChange={(event) => setHospitalAdminForm({ ...hospitalAdminForm, name: event.target.value })} minLength="2" maxLength="80" required />
                <input type="email" placeholder="Email address" autoComplete="email" value={hospitalAdminForm.email} onChange={(event) => setHospitalAdminForm({ ...hospitalAdminForm, email: event.target.value })} required />
                <input type="tel" placeholder="Phone number (optional)" autoComplete="tel" value={hospitalAdminForm.phone} onChange={(event) => setHospitalAdminForm({ ...hospitalAdminForm, phone: event.target.value })} maxLength="30" />
                <input type="password" placeholder="Temporary password (12+ chars)" autoComplete="new-password" value={hospitalAdminForm.password} onChange={(event) => setHospitalAdminForm({ ...hospitalAdminForm, password: event.target.value })} minLength="12" maxLength="128" required />
                <select aria-label="Assigned hospital for Hospital Admin" value={hospitalAdminForm.hospitalId} onChange={(event) => setHospitalAdminForm({ ...hospitalAdminForm, hospitalId: event.target.value })} required>
                  <option value="">Select hospital</option>
                  {hospitals.filter((hospital) => hospital.isActive !== false).map((hospital) => <option value={hospital._id} key={hospital._id}>{hospital.name}</option>)}
                </select>
              </div>
              <button className="button button-primary button-small" disabled={!hospitals.some((hospital) => hospital.isActive !== false) || creatingHospitalAdmin} aria-busy={creatingHospitalAdmin}>
                {creatingHospitalAdmin ? "Creating…" : "Create Hospital Admin"}
              </button>
            </form>}
            <label className="directory-search account-search"><span aria-hidden="true">⌕</span><input value={userQuery} onChange={(event) => setUserQuery(event.target.value)} placeholder="Search name, email or role" aria-label="Search accounts" /></label>
            {visibleUsers.map((item) => <div className="staff-row" key={item._id}>
              <span><strong>{item.name}</strong><small>{item.email}</small></span>
              <span className="status-pill">{item.role}</span>
              <span className={`status-pill ${item.isActive ? "status-confirmed" : "status-rejected"}`}>{item.isActive ? "active" : "inactive"}</span>
              {canUnlockAccounts && item.lockedUntil && new Date(item.lockedUntil).getTime() > Date.now() && <>
                <span className="status-pill status-rejected">Login locked</span>
                <button type="button" className="subtle-button" disabled={unlockingUserId === item._id} onClick={() => unlockAccount(item)}>
                  {unlockingUserId === item._id ? "Unlocking…" : "Unlock account"}
                </button>
              </>}
              {item.role === "receptionist" ? <div className="receptionist-assignment-control">
                <select aria-label={`Hospital assignment for ${item.name}`} value={receptionistHospitalSelection[item._id] || ""} onChange={(event) => setReceptionistHospitalSelection((current) => ({ ...current, [item._id]: event.target.value }))}>
                  <option value="">Unassigned</option>
                  {hospitals.filter((hospital) => hospital.isActive !== false).map((hospital) => <option value={hospital._id} key={hospital._id}>{hospital.name}</option>)}
                </select>
                <button type="button" className="subtle-button" disabled={!receptionistHospitalSelection[item._id] || savingReceptionistId === item._id} onClick={() => assignReceptionistHospital(item)}>
                  {savingReceptionistId === item._id ? "Saving…" : "Save hospital"}
                </button>
              </div> : null}
              <button className="subtle-button" disabled={item._id === user?.id} onClick={() => setAccountStatus(item)}>{item.isActive ? "Deactivate" : "Reactivate"}</button>
            </div>)}
            {!visibleUsers.length && <p className="muted-copy">No accounts match your search.</p>}
          </section>
          <section className="staff-card" id="admin-patients">
            <div className="staff-section-heading"><div><h2>Patient directory</h2><p>Patient account details are access-audited. Deactivation retains appointment history.</p></div><span className="appointment-count">{patientPage.total} patients</span></div>
            <form className="manage-form" onSubmit={createPatient}>
              <strong>Add a patient</strong>
              <div className="manage-form-row">
                <input placeholder="Full name" autoComplete="name" value={patientForm.name} onChange={(event) => setPatientForm({ ...patientForm, name: event.target.value })} minLength="2" maxLength="80" required />
                <input type="email" placeholder="Email address" autoComplete="email" value={patientForm.email} onChange={(event) => setPatientForm({ ...patientForm, email: event.target.value })} required />
                <input type="tel" placeholder="Phone number" autoComplete="tel" value={patientForm.phone} onChange={(event) => setPatientForm({ ...patientForm, phone: event.target.value })} minLength="7" maxLength="30" required />
                <input type="password" placeholder="Temporary password (12+ chars)" autoComplete="new-password" value={patientForm.password} onChange={(event) => setPatientForm({ ...patientForm, password: event.target.value })} minLength="12" maxLength="128" required />
              </div>
              <button className="button button-primary button-small">Create patient</button>
            </form>
            <form className="manage-form" onSubmit={(event) => { event.preventDefault(); loadPatients(1); }}>
              <div className="manage-form-row"><input aria-label="Search patients" placeholder="Search name, email, phone, or patient ID" value={patientSearch} onChange={(event) => setPatientSearch(event.target.value)} /><button className="button button-outline button-small">Search</button><button type="button" className="button button-outline button-small" onClick={() => downloadFile("/admin/patients/export.csv", "patients.csv").catch((downloadError) => setError(downloadError.message))}>Export CSV</button></div>
            </form>
            {patients.map((patient) => <div className="staff-row" key={patient._id}>
              <span><strong>{patient.user?.name || "Patient"}</strong><small>{patient.user?.email} · {patient.phone || patient.user?.phone || "No phone"}</small></span>
              <span className={`status-pill ${patient.user?.isActive ? "status-confirmed" : "status-rejected"}`}>{patient.user?.isActive ? "active" : "inactive"}</span>
              <button className="subtle-button" onClick={() => openPatient(patient._id)}>View / edit</button>
              <button className="subtle-button" onClick={() => setAccountStatus({ _id: patient.user?._id, name: patient.user?.name, isActive: patient.user?.isActive })}>{patient.user?.isActive ? "Deactivate" : "Reactivate"}</button>
            </div>)}
            {!patients.length && <p className="muted-copy">No patients match your search.</p>}
            <div className="manage-form-row"><button className="subtle-button" disabled={patientPage.page <= 1} onClick={() => loadPatients(patientPage.page - 1)}>Previous</button><span className="muted-copy">Page {patientPage.page} of {Math.max(1, patientPage.totalPages)}</span><button className="subtle-button" disabled={patientPage.page >= patientPage.totalPages} onClick={() => loadPatients(patientPage.page + 1)}>Next</button></div>
          </section>
          {selectedPatient && patientDetails && <section className="staff-card">
            <div className="staff-section-heading"><div><h2>Patient profile</h2><p>Profile details and recent booking, appointment, and payment history.</p></div><button className="subtle-button" onClick={() => { setSelectedPatient(null); setPatientDetails(null); }}>Close</button></div>
            <form className="manage-form" onSubmit={updatePatient}>
              <div className="manage-form-row">
                <label>Name<input value={selectedPatient.user?.name || ""} onChange={(event) => setSelectedPatient({ ...selectedPatient, user: { ...selectedPatient.user, name: event.target.value } })} minLength="2" maxLength="80" required /></label>
                <label>Email<input type="email" value={selectedPatient.user?.email || ""} onChange={(event) => setSelectedPatient({ ...selectedPatient, user: { ...selectedPatient.user, email: event.target.value } })} required /></label>
                <label>Phone<input type="tel" value={selectedPatient.phone || selectedPatient.user?.phone || ""} onChange={(event) => setSelectedPatient({ ...selectedPatient, phone: event.target.value })} minLength="7" maxLength="30" required /></label>
              </div>
              <div className="manage-form-row">
                <label>Date of birth<input type="date" value={selectedPatient.dateOfBirth ? new Date(selectedPatient.dateOfBirth).toISOString().slice(0, 10) : ""} onChange={(event) => setSelectedPatient({ ...selectedPatient, dateOfBirth: event.target.value || undefined })} /></label>
                <label>Gender<select value={selectedPatient.gender || ""} onChange={(event) => setSelectedPatient({ ...selectedPatient, gender: event.target.value || undefined })}><option value="">Not specified</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option><option value="prefer-not-to-say">Prefer not to say</option></select></label>
                <label>City<input value={selectedPatient.address?.city || ""} onChange={(event) => setSelectedPatient({ ...selectedPatient, address: { ...selectedPatient.address, city: event.target.value } })} maxLength="80" /></label>
              </div>
              <button className="button button-primary button-small">Save patient details</button>
            </form>
            <h3>Appointments</h3>
            {(patientDetails.appointments || []).map((item) => <div className="staff-row" key={item._id}><span><strong>{item.doctor?.name || "Doctor"} · {formatDate(item.date)} · {item.slot}</strong><small>{item.hospital?.name || "Hospital"}</small></span><span className={`status-pill status-${item.status}`}>{item.status}</span></div>)}
            {!patientDetails.appointments?.length && <p className="muted-copy">No appointment history.</p>}
            <h3>Payments</h3>
            {(patientDetails.payments || []).map((item) => <div className="staff-row" key={item._id}><span><strong>{item.currency} {item.amount}</strong><small>{item.createdAt ? formatDate(item.createdAt) : "Payment"}</small></span><span className={`status-pill status-${item.status}`}>{item.status}</span></div>)}
            {!patientDetails.payments?.length && <p className="muted-copy">No payment history.</p>}
          </section>}
          <section className="staff-card newsletter-admin-card">
            <div className="staff-section-heading"><div><h2>Newsletter subscriptions</h2><p>Stored signup addresses for the hospital team. No email delivery provider is connected.</p></div><span className="appointment-count">{newsletterSubscriptions.length} subscriptions</span></div>
            {newsletterSubscriptions.map((item) => <div className="staff-row" key={item._id}><span><strong>{item.email}</strong><small>Consented {item.consentAt ? new Date(item.consentAt).toLocaleDateString() : "—"}</small></span><span className="status-pill status-confirmed">{item.status}</span></div>)}
            {!newsletterSubscriptions.length && <p className="muted-copy">No newsletter subscriptions yet.</p>}
          </section>
        </>
      ) : (
        <>
          {doctor?.approvalStatus && doctor.approvalStatus !== "approved" ? <section className="staff-card doctor-review-state"><span className="eyebrow">REGISTRATION REVIEW</span><h2>{doctor.approvalStatus === "pending" ? "Your application is being reviewed" : "Your application was not approved"}</h2><p>{doctor.approvalStatus === "pending" ? "The hospital team will verify your credentials. You’ll be able to publish availability and manage appointments after approval." : "Please contact the hospital administrator for more information or to update your application."}</p><span className={`status-pill status-${doctor.approvalStatus}`}>{doctor.approvalStatus}</span><a className="button button-outline button-small" href="/profile">Review your profile</a></section> : <>
          <div className="staff-metrics clinician-metrics"><div className="metric-card"><span>▣</span><small>Appointments</small><strong>{appointments.filter((item) => ["confirmed", "pending"].includes(item.status)).length}</strong></div><div className="metric-card"><span>✓</span><small>Completed visits</small><strong>{appointments.filter((item) => item.status === "completed").length}</strong></div><div className="metric-card"><span>★</span><small>Patient rating</small><strong>{doctor?.rating || "—"}</strong></div></div>
          <section className="staff-card">
            <div className="staff-section-heading"><div><h2>Your appointments</h2><p>Review visit requests and document completed care securely.</p></div></div>
            {appointments.map((item) => <div className="doctor-appointment-item" key={item._id}>
              <div className="staff-row"><span className="staff-row-icon">◷</span><span><strong>{item.patient?.user?.name || "Patient"} · {item.slot} · {formatDate(item.date)}</strong><small>{item.patient?.phone || item.patient?.user?.phone || "No phone on file"} · Age {item.patient?.age ?? "—"} · {item.patient?.gender || "—"} · {item.visitType || "In-person"}</small></span><span className={`status-pill status-${item.status}`}>{item.status}</span>{item.status === "pending" && <><button className="subtle-button" onClick={() => updateAppointmentStatus(item._id, "confirmed")}>Accept</button><button className="subtle-button" onClick={() => updateAppointmentStatus(item._id, "rejected")}>Reject</button></>}{item.status === "confirmed" && <button className="subtle-button" onClick={() => updateAppointmentStatus(item._id, item.visitType === "online" ? "in-consultation" : "checked-in")}>{item.visitType === "online" ? "Start consultation" : "Check in"}</button>}{item.status === "checked-in" && <button className="subtle-button" onClick={() => updateAppointmentStatus(item._id, "in-consultation")}>Start consultation</button>}{item.status === "in-consultation" && <button className="subtle-button" onClick={() => completeAppointment(item._id)}>Complete visit</button>}{item.status === "completed" && <button className="subtle-button" onClick={() => { setRecordFormFor(recordFormFor === item._id ? "" : item._id); setError(""); }}>Add clinical record</button>}</div>
              {recordFormFor === item._id && item.status === "completed" && <form className="manage-form medical-record-form" onSubmit={(event) => addMedicalRecord(item._id, event)}>
                <strong>Save a private record for {item.patient?.user?.name || "this patient"}</strong>
                <div className="manage-form-row">
                  <label>Record type<select value={recordDraft.recordType} onChange={(event) => setRecordDraft({ ...recordDraft, recordType: event.target.value })}><option value="note">Clinical note</option><option value="prescription">Prescription</option><option value="lab-result">Lab result</option><option value="document">Document note</option></select></label>
                  <label>Title<input value={recordDraft.title} onChange={(event) => setRecordDraft({ ...recordDraft, title: event.target.value })} minLength="2" maxLength="160" required /></label>
                </div>
                <label>Record details<textarea value={recordDraft.content} onChange={(event) => setRecordDraft({ ...recordDraft, content: event.target.value })} minLength="1" maxLength="10000" rows="4" required /></label>
                <div className="manage-form-row"><button type="submit" className="button button-primary button-small" disabled={savingRecordFor === item._id}>{savingRecordFor === item._id ? "Saving securely…" : "Save record"}</button><button type="button" className="subtle-button" onClick={() => setRecordFormFor("")}>Close</button></div>
              </form>}
            </div>)}
            {!appointments.length && <p className="muted-copy">No appointments are scheduled yet.</p>}
          </section>
          <section className="staff-card availability-card"><div className="staff-section-heading"><div><h2>Set availability</h2><p>Choose the date and appointment times you want to offer.</p></div></div><form className="availability-form" onSubmit={setAvailability}><input type="date" min={hospitalDate(1, doctor?.hospital?.timeZone)} value={availabilityDate} onChange={(event) => setAvailabilityDate(event.target.value)} required /><button className="button button-primary">Publish availability <span className="button-arrow" aria-hidden="true">→</span></button></form><div className="availability-slots" role="group" aria-label="Choose available times">{["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00"].map((time) => <label key={time}><input type="checkbox" checked={availabilitySlots.includes(time)} onChange={() => setAvailabilitySlots((current) => current.includes(time) ? current.filter((slot) => slot !== time) : [...current, time].sort())} /><span>{time}</span></label>)}</div><p className="muted-copy">Times use the hospital’s local time. Existing booked dates cannot be overwritten.</p></section>
          </>}
        </>
      )}
    </div>
  );
}
