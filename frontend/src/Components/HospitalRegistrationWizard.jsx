import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, API_ORIGIN, downloadFile } from "../api/client";
import {
  formatBytes,
  HOSPITAL_DOCUMENT_SLOTS,
  HOSPITAL_FACILITIES,
  HOSPITAL_OWNERSHIP_LABELS,
  HOSPITAL_OWNERSHIP_OPTIONS,
  HOSPITAL_TYPE_LABELS,
  HOSPITAL_TYPE_OPTIONS,
  HOSPITAL_VERIFICATION_STATUS_LABELS,
  HOSPITAL_WEEKLY_HOLIDAYS,
} from "../constants/hospitals";

const STEPS = [
  { id: 1, title: "Basic Information", shortTitle: "Basic Info" },
  { id: 2, title: "Address & Contact", shortTitle: "Address & Contact" },
  { id: 3, title: "Capacity & Facilities", shortTitle: "Capacity & Facilities" },
  { id: 4, title: "Working Hours", shortTitle: "Working Hours" },
  { id: 5, title: "Documents", shortTitle: "Documents" },
  { id: 6, title: "Review & Submit", shortTitle: "Review & Submit" },
];

const CAPACITY_FIELDS = [
  { key: "totalBedCapacity", label: "Total Bed Capacity" },
  { key: "generalWardBeds", label: "General Ward Beds" },
  { key: "privateRoomBeds", label: "Private Room Beds" },
  { key: "semiPrivateRoomBeds", label: "Semi-Private Room Beds" },
  { key: "icuBeds", label: "ICU Beds" },
  { key: "emergencyBeds", label: "Emergency Beds" },
  { key: "operationTheatres", label: "Operation Theatres" },
  { key: "rooms", label: "Number of Rooms" },
  { key: "departments", label: "Number of Departments" },
  { key: "doctors", label: "Number of Doctors" },
];

const INITIAL_FORM = {
  hospitalName: "",
  shortName: "",
  hospitalType: "multi-speciality",
  ownership: "private",
  registrationNumber: "",
  establishedYear: "",
  description: "",
  address: {
    line1: "",
    line2: "",
    landmark: "",
    city: "",
    district: "",
    state: "",
    pinCode: "",
    country: "India",
    googleMapsLocation: "",
  },
  latitude: "",
  longitude: "",
  contact: {
    officialPhone: "",
    alternativePhone: "",
    officialEmail: "",
    websiteUrl: "",
    emergencyContactNumber: "",
    faxNumber: "",
  },
  capacity: {
    totalBedCapacity: "0",
    generalWardBeds: "0",
    privateRoomBeds: "0",
    semiPrivateRoomBeds: "0",
    icuBeds: "0",
    emergencyBeds: "0",
    operationTheatres: "0",
    rooms: "0",
    departments: "0",
    doctors: "0",
  },
  facilities: [],
  workingHoursSchedule: {
    openingTime: "08:00",
    closingTime: "20:00",
    emergencyAvailability: true,
    weeklyHolidays: ["Sunday"],
    is24x7: false,
  },
  workingHours: "",
};

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_DOC_BYTES = 10 * 1024 * 1024;

function validateMediaFile(file, label) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    return `Choose a JPEG, PNG, or WebP file for ${label}.`;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return `${label} must be 5 MB or smaller.`;
  }
  return "";
}

function validateDocFile(file) {
  if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type)) {
    return "Only PDF, JPG, and PNG files are allowed for hospital documents.";
  }
  if (file.size > MAX_DOC_BYTES) {
    return "Hospital documents must be 10 MB or smaller.";
  }
  return "";
}

function hospitalToForm(hospital) {
  const addr = hospital.address || {};
  const contact = hospital.contact || {};
  const cap = hospital.capacity || {};
  const sched = hospital.workingHoursSchedule || {};
  return {
    hospitalName: hospital.hospitalName || hospital.name || "",
    shortName: hospital.shortName || "",
    hospitalType: hospital.hospitalType || "multi-speciality",
    ownership: hospital.ownership || "private",
    registrationNumber: hospital.registrationNumber || "",
    establishedYear: hospital.establishedYear ? String(hospital.establishedYear) : "",
    description: hospital.description || "",
    address: {
      line1: addr.line1 || "",
      line2: addr.line2 || "",
      landmark: addr.landmark || "",
      city: addr.city || "",
      district: addr.district || "",
      state: addr.state || addr.region || "",
      pinCode: addr.pinCode || addr.postalCode || "",
      country: addr.country || "India",
      googleMapsLocation: addr.googleMapsLocation || "",
    },
    latitude: Number.isFinite(hospital.location?.latitude) ? String(hospital.location.latitude) : "",
    longitude: Number.isFinite(hospital.location?.longitude) ? String(hospital.location.longitude) : "",
    contact: {
      officialPhone: contact.officialPhone || hospital.phone || "",
      alternativePhone: contact.alternativePhone || "",
      officialEmail: contact.officialEmail || hospital.email || "",
      websiteUrl: contact.websiteUrl || "",
      emergencyContactNumber: contact.emergencyContactNumber || hospital.emergencyPhone || "",
      faxNumber: contact.faxNumber || "",
    },
    capacity: {
      totalBedCapacity: String(cap.totalBedCapacity ?? 0),
      generalWardBeds: String(cap.generalWardBeds ?? 0),
      privateRoomBeds: String(cap.privateRoomBeds ?? 0),
      semiPrivateRoomBeds: String(cap.semiPrivateRoomBeds ?? 0),
      icuBeds: String(cap.icuBeds ?? 0),
      emergencyBeds: String(cap.emergencyBeds ?? 0),
      operationTheatres: String(cap.operationTheatres ?? 0),
      rooms: String(cap.rooms ?? 0),
      departments: String(cap.departments ?? 0),
      doctors: String(cap.doctors ?? 0),
    },
    facilities: Array.isArray(hospital.facilities) ? hospital.facilities : [],
    workingHoursSchedule: {
      openingTime: sched.openingTime || "08:00",
      closingTime: sched.closingTime || "20:00",
      emergencyAvailability: sched.emergencyAvailability ?? Boolean(hospital.hasEmergencyDepartment),
      weeklyHolidays: Array.isArray(sched.weeklyHolidays) ? sched.weeklyHolidays : [],
      is24x7: Boolean(sched.is24x7),
    },
    workingHours: hospital.workingHours || "",
  };
}

export default function HospitalRegistrationWizard() {
  const { hospitalId: routeHospitalId } = useParams();
  const navigate = useNavigate();
  const isEditing = Boolean(routeHospitalId);

  const [hospitalId, setHospitalId] = useState(routeHospitalId || "");
  const [existingHospital, setExistingHospital] = useState(null);
  const [step, setStep] = useState(1);
  const [form, setForm] = useState(INITIAL_FORM);
  const [logoFile, setLogoFile] = useState(null);
  const [logoPreview, setLogoPreview] = useState("");
  const [coverFile, setCoverFile] = useState(null);
  const [coverPreview, setCoverPreview] = useState("");
  const [uploadedDocuments, setUploadedDocuments] = useState([]);
  const [queuedDocuments, setQueuedDocuments] = useState([]);
  const [uploadingDocSlot, setUploadingDocSlot] = useState("");
  const [previewModal, setPreviewModal] = useState(null);
  const [loading, setLoading] = useState(isEditing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    if (!routeHospitalId) return undefined;
    let active = true;
    setLoading(true);
    setError("");
    api(`/admin/hospitals/${encodeURIComponent(routeHospitalId)}`)
      .then((result) => {
        if (!active) return;
        const hospital = result.hospital;
        setHospitalId(hospital._id);
        setExistingHospital(hospital);
        setForm(hospitalToForm(hospital));
        setUploadedDocuments(hospital.documents || []);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [routeHospitalId]);

  useEffect(() => {
    if (!logoFile) {
      setLogoPreview("");
      return undefined;
    }
    const url = URL.createObjectURL(logoFile);
    setLogoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [logoFile]);

  useEffect(() => {
    if (!coverFile) {
      setCoverPreview("");
      return undefined;
    }
    const url = URL.createObjectURL(coverFile);
    setCoverPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [coverFile]);

  const setNested = (section, key, value) => {
    setForm((current) => ({
      ...current,
      [section]: { ...current[section], [key]: value },
    }));
    setFieldErrors((current) => {
      if (!current[`${section}.${key}`]) return current;
      const next = { ...current };
      delete next[`${section}.${key}`];
      return next;
    });
  };

  const toggleFacility = (facility) => {
    setForm((current) => {
      const exists = current.facilities.includes(facility);
      return {
        ...current,
        facilities: exists
          ? current.facilities.filter((item) => item !== facility)
          : [...current.facilities, facility],
      };
    });
  };

  const toggleHoliday = (day) => {
    setForm((current) => {
      const currentDays = current.workingHoursSchedule.weeklyHolidays;
      const nextDays = currentDays.includes(day)
        ? currentDays.filter((item) => item !== day)
        : [...currentDays, day];
      return {
        ...current,
        workingHoursSchedule: { ...current.workingHoursSchedule, weeklyHolidays: nextDays },
      };
    });
  };

  const validateStep = (targetStep, { strict = true } = {}) => {
    const errors = {};
    if (targetStep === 1) {
      if (!form.hospitalName.trim() || form.hospitalName.trim().length < 2) {
        errors.hospitalName = "Hospital full name is required (min 2 characters).";
      }
      if (!form.hospitalType) errors.hospitalType = "Select a hospital type.";
      if (!form.ownership) errors.ownership = "Select an ownership type.";
      if (strict && !form.registrationNumber.trim()) {
        errors.registrationNumber = "Hospital registration number is required.";
      }
      if (form.establishedYear.trim()) {
        const yr = Number(form.establishedYear);
        const maxYr = new Date().getUTCFullYear() + 1;
        if (!Number.isInteger(yr) || yr < 1800 || yr > maxYr) {
          errors.establishedYear = `Enter a valid year between 1800 and ${maxYr}.`;
        }
      }
    }
    if (targetStep === 2 && strict) {
      if (!form.address.line1.trim()) errors["address.line1"] = "Address is required.";
      if (!form.address.city.trim()) errors["address.city"] = "City is required.";
      if (!form.address.state.trim()) errors["address.state"] = "State is required.";
      if (!form.address.pinCode.trim()) errors["address.pinCode"] = "PIN Code is required.";
      if (!form.address.country.trim()) errors["address.country"] = "Country is required.";
      if (!form.contact.officialPhone.trim()) errors["contact.officialPhone"] = "Official phone number is required.";
      if (!form.contact.officialEmail.trim()) {
        errors["contact.officialEmail"] = "Official email address is required.";
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.contact.officialEmail.trim())) {
        errors["contact.officialEmail"] = "Enter a valid official email address.";
      }
      if (form.contact.websiteUrl.trim() && !/^https?:\/\//i.test(form.contact.websiteUrl.trim())) {
        errors["contact.websiteUrl"] = "Website URL must start with http:// or https://.";
      }
      if ((form.latitude.trim() !== "") !== (form.longitude.trim() !== "")) {
        errors.latitude = "Provide both latitude and longitude, or leave both empty.";
      }
    }
    if (targetStep === 3) {
      for (const { key, label } of CAPACITY_FIELDS) {
        const val = Number(form.capacity[key]);
        if (!Number.isInteger(val) || val < 0) {
          errors[`capacity.${key}`] = `${label} must be 0 or greater.`;
        }
      }
    }
    if (targetStep === 4 && !form.workingHoursSchedule.is24x7) {
      if (!form.workingHoursSchedule.openingTime) {
        errors["workingHoursSchedule.openingTime"] = "Opening time is required unless 24/7 is active.";
      }
      if (!form.workingHoursSchedule.closingTime) {
        errors["workingHoursSchedule.closingTime"] = "Closing time is required unless 24/7 is active.";
      }
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const buildPayload = () => {
    const capacity = {};
    for (const { key } of CAPACITY_FIELDS) {
      capacity[key] = Math.max(0, Math.trunc(Number(form.capacity[key]) || 0));
    }
    const payload = {
      name: form.hospitalName.trim(),
      hospitalName: form.hospitalName.trim(),
      shortName: form.shortName.trim(),
      hospitalType: form.hospitalType,
      ownership: form.ownership,
      ...(form.registrationNumber.trim() ? { registrationNumber: form.registrationNumber.trim().toUpperCase() } : {}),
      establishedYear: form.establishedYear.trim() ? Number(form.establishedYear) : null,
      description: form.description.trim(),
      address: {
        line1: form.address.line1.trim(),
        line2: form.address.line2.trim(),
        landmark: form.address.landmark.trim(),
        city: form.address.city.trim(),
        district: form.address.district.trim(),
        state: form.address.state.trim(),
        region: form.address.state.trim(),
        pinCode: form.address.pinCode.trim(),
        postalCode: form.address.pinCode.trim(),
        country: form.address.country.trim(),
        googleMapsLocation: form.address.googleMapsLocation.trim(),
      },
      contact: {
        officialPhone: form.contact.officialPhone.trim(),
        alternativePhone: form.contact.alternativePhone.trim(),
        officialEmail: form.contact.officialEmail.trim(),
        websiteUrl: form.contact.websiteUrl.trim(),
        emergencyContactNumber: form.contact.emergencyContactNumber.trim(),
        faxNumber: form.contact.faxNumber.trim(),
      },
      phone: form.contact.officialPhone.trim(),
      email: form.contact.officialEmail.trim(),
      emergencyPhone: form.contact.emergencyContactNumber.trim(),
      capacity,
      facilities: form.facilities,
      workingHoursSchedule: {
        openingTime: form.workingHoursSchedule.is24x7 ? "" : form.workingHoursSchedule.openingTime,
        closingTime: form.workingHoursSchedule.is24x7 ? "" : form.workingHoursSchedule.closingTime,
        emergencyAvailability: Boolean(form.workingHoursSchedule.emergencyAvailability),
        weeklyHolidays: form.workingHoursSchedule.weeklyHolidays,
        is24x7: Boolean(form.workingHoursSchedule.is24x7),
      },
      ...(form.workingHours.trim() ? { workingHours: form.workingHours.trim() } : {}),
      hasEmergencyDepartment: Boolean(
        form.workingHoursSchedule.emergencyAvailability || form.facilities.includes("24/7 Emergency"),
      ),
    };
    if (form.latitude.trim() !== "" && form.longitude.trim() !== "") {
      payload.location = {
        latitude: Number(form.latitude),
        longitude: Number(form.longitude),
      };
    }
    return payload;
  };

  const uploadQueuedFiles = async (targetHospitalId) => {
    let latestHospital = existingHospital;

    if (logoFile) {
      const upload = new FormData();
      upload.append("image", logoFile);
      const res = await api(`/admin/hospitals/${targetHospitalId}/logo`, { method: "POST", body: upload });
      latestHospital = res.hospital;
      setLogoFile(null);
    }

    if (coverFile) {
      const upload = new FormData();
      upload.append("image", coverFile);
      const res = await api(`/admin/hospitals/${targetHospitalId}/cover-image`, { method: "POST", body: upload });
      latestHospital = res.hospital;
      setCoverFile(null);
    }

    if (queuedDocuments.length) {
      const remaining = [];
      for (const item of queuedDocuments) {
        const upload = new FormData();
        upload.append("docType", item.docType);
        upload.append("title", item.title);
        upload.append("document", item.file);
        try {
          const res = await api(`/admin/hospitals/${targetHospitalId}/documents`, { method: "POST", body: upload });
          latestHospital = res.hospital;
          setUploadedDocuments(res.hospital.documents || []);
        } catch (err) {
          remaining.push(item);
          throw err;
        }
      }
      setQueuedDocuments(remaining);
    }

    if (latestHospital) {
      setExistingHospital(latestHospital);
    }
  };

  const handleSaveHospitalRecord = async ({ submitForVerification = false } = {}) => {
    setError("");
    setNotice("");

    if (!validateStep(1, { strict: submitForVerification })) {
      setStep(1);
      return;
    }
    if (!validateStep(2, { strict: submitForVerification })) {
      setStep(2);
      return;
    }
    if (!validateStep(3, { strict: submitForVerification })) {
      setStep(3);
      return;
    }
    if (!validateStep(4, { strict: submitForVerification })) {
      setStep(4);
      return;
    }

    const totalDocsCount = uploadedDocuments.length + queuedDocuments.length;
    if (submitForVerification && totalDocsCount === 0) {
      setStep(5);
      setError("Upload at least one required hospital registration document before submitting for verification.");
      return;
    }

    setSaving(true);
    try {
      const payload = buildPayload();
      const endpoint = hospitalId ? `/admin/hospitals/${hospitalId}` : "/admin/hospitals";
      const method = hospitalId ? "PATCH" : "POST";
      const result = await api(endpoint, { method, body: JSON.stringify(payload) });
      const savedHospital = result.hospital;
      setHospitalId(savedHospital._id);
      setExistingHospital(savedHospital);

      await uploadQueuedFiles(savedHospital._id);

      if (submitForVerification) {
        const submitted = await api(`/admin/hospitals/${savedHospital._id}/submit`, { method: "POST" });
        setExistingHospital(submitted.hospital);
        navigate(`/admin/hospitals/${savedHospital._id}`, {
          state: { notice: `${savedHospital.hospitalName || savedHospital.name} was submitted for verification.` },
        });
        return;
      }

      setNotice(
        hospitalId
          ? "Hospital registration draft updated."
          : "Hospital registration saved as draft.",
      );
      if (!routeHospitalId) {
        navigate(`/admin/hospitals/${savedHospital._id}/edit`, { replace: true });
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDocumentSelection = async (slot, event) => {
    const files = Array.from(event.currentTarget.files || []);
    event.currentTarget.value = "";
    if (!files.length) return;
    setError("");

    for (const file of files) {
      const fileError = validateDocFile(file);
      if (fileError) {
        setError(fileError);
        return;
      }
    }

    if (hospitalId) {
      setUploadingDocSlot(slot.docType);
      try {
        for (const file of files) {
          const upload = new FormData();
          upload.append("docType", slot.docType);
          upload.append("title", slot.label);
          upload.append("document", file);
          const res = await api(`/admin/hospitals/${hospitalId}/documents`, { method: "POST", body: upload });
          setUploadedDocuments(res.hospital.documents || []);
          setExistingHospital(res.hospital);
        }
        setNotice(`${slot.label} uploaded securely.`);
      } catch (requestError) {
        setError(requestError.message);
      } finally {
        setUploadingDocSlot("");
      }
    } else {
      const additions = files.map((file) => ({
        tempId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        docType: slot.docType,
        title: slot.label,
        file,
        localPreviewUrl: file.type.startsWith("image/") ? URL.createObjectURL(file) : "",
      }));
      setQueuedDocuments((current) => (slot.multiple
        ? [...current, ...additions]
        : [...current.filter((item) => item.docType !== slot.docType), ...additions]));
    }
  };

  const handleDeleteUploadedDoc = async (docId) => {
    if (!hospitalId) return;
    setError("");
    try {
      const res = await api(`/admin/hospitals/${hospitalId}/documents/${docId}`, { method: "DELETE" });
      setUploadedDocuments(res.hospital.documents || []);
      setExistingHospital(res.hospital);
      setNotice("Document removed from hospital registration.");
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const openAuthenticatedDocument = async (doc) => {
    if (!hospitalId) return;
    setError("");
    try {
      const token = localStorage.getItem("medibook-token");
      const response = await fetch(`${API_ORIGIN}/api/admin/hospitals/${hospitalId}/documents/${doc._id}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!response.ok) throw new Error("Unable to load document preview.");
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      setPreviewModal({
        title: doc.title || doc.originalName,
        mimeType: doc.mimeType,
        url: objectUrl,
        originalName: doc.originalName,
        docId: doc._id,
      });
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const closePreviewModal = () => {
    if (previewModal?.url) URL.revokeObjectURL(previewModal.url);
    setPreviewModal(null);
  };

  const goNext = () => {
    setError("");
    if (!validateStep(step, { strict: true })) return;
    setStep((current) => Math.min(6, current + 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const goPrevious = () => {
    setError("");
    setStep((current) => Math.max(1, current - 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const allDocsSummary = useMemo(() => {
    const total = uploadedDocuments.length + queuedDocuments.length;
    const presentTypes = new Set([
      ...uploadedDocuments.map((d) => d.docType),
      ...queuedDocuments.map((d) => d.docType),
    ]);
    return { total, presentTypes };
  }, [queuedDocuments, uploadedDocuments]);

  if (loading) {
    return <div className="loading-line page-loading">Loading hospital registration details…</div>;
  }

  return (
    <div className="hospital-reg-page">
      <div className="hospital-reg-topbar">
        <div>
          <Link className="hospital-reg-back" to={hospitalId ? `/admin/hospitals/${hospitalId}` : "/admin/hospitals"}>
            ← {hospitalId ? "Back to Hospital Details" : "Back to Hospitals"}
          </Link>
          <h2>{isEditing ? `Edit Registration: ${existingHospital?.hospitalName || form.hospitalName || "Hospital"}` : "Register New Hospital"}</h2>
          <p>Complete each section to register a healthcare facility on MediBook.</p>
        </div>
        {existingHospital?.verificationStatus && (
          <div className="hospital-reg-status-summary">
            <span className={`reg-status-badge status-${existingHospital.verificationStatus}`}>
              {HOSPITAL_VERIFICATION_STATUS_LABELS[existingHospital.verificationStatus] || existingHospital.verificationStatus}
            </span>
          </div>
        )}
      </div>

      <nav className="hospital-reg-stepper" aria-label="Hospital registration steps">
        {STEPS.map((item) => {
          const isActive = step === item.id;
          const isCompleted = step > item.id;
          const clickable = isEditing || item.id < step;
          return (
            <button
              type="button"
              key={item.id}
              className={`hospital-reg-step${isActive ? " active" : ""}${isCompleted ? " completed" : ""}`}
              onClick={() => clickable && setStep(item.id)}
              disabled={!clickable && !isActive}
              aria-current={isActive ? "step" : undefined}
            >
              <span className="hospital-reg-step-num" aria-hidden="true">
                {isCompleted ? "✓" : item.id}
              </span>
              <span className="hospital-reg-step-text">
                <small>Step {item.id}</small>
                <strong>{item.shortTitle}</strong>
              </span>
            </button>
          );
        })}
      </nav>

      {error && <div className="inline-error error-banner" role="alert">{error}</div>}
      {notice && (
        <div className="success-banner" role="status">
          <span>✓</span>
          {notice}
          <button type="button" onClick={() => setNotice("")} aria-label="Dismiss notification">×</button>
        </div>
      )}

      <div className="hospital-reg-card">
        {step === 1 && (
          <section className="hospital-reg-section" aria-labelledby="step-1-heading">
            <div className="hospital-reg-section-head">
              <h3 id="step-1-heading">Step 1: Basic Hospital Information</h3>
              <p>Provide official legal name, classification, registration number, and visual branding assets.</p>
            </div>
            <div className="hospital-reg-grid">
              <label className="hospital-reg-field">
                <span>Hospital Full Name <abbr title="Required">*</abbr></span>
                <input
                  value={form.hospitalName}
                  onChange={(e) => setForm({ ...form, hospitalName: e.target.value })}
                  placeholder="e.g. St. Jude Multi-Speciality Medical Centre"
                  maxLength={120}
                  required
                />
                {fieldErrors.hospitalName && <small className="field-error">{fieldErrors.hospitalName}</small>}
              </label>

              <label className="hospital-reg-field">
                <span>Hospital Short Name</span>
                <input
                  value={form.shortName}
                  onChange={(e) => setForm({ ...form, shortName: e.target.value })}
                  placeholder="e.g. SJMC Bengaluru"
                  maxLength={60}
                />
              </label>

              <label className="hospital-reg-field">
                <span>Hospital Type <abbr title="Required">*</abbr></span>
                <select
                  value={form.hospitalType}
                  onChange={(e) => setForm({ ...form, hospitalType: e.target.value })}
                >
                  {HOSPITAL_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
                {fieldErrors.hospitalType && <small className="field-error">{fieldErrors.hospitalType}</small>}
              </label>

              <label className="hospital-reg-field">
                <span>Hospital Ownership <abbr title="Required">*</abbr></span>
                <select
                  value={form.ownership}
                  onChange={(e) => setForm({ ...form, ownership: e.target.value })}
                >
                  {HOSPITAL_OWNERSHIP_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
                {fieldErrors.ownership && <small className="field-error">{fieldErrors.ownership}</small>}
              </label>

              <label className="hospital-reg-field">
                <span>Hospital Registration Number <abbr title="Required for submission">*</abbr></span>
                <input
                  value={form.registrationNumber}
                  onChange={(e) => setForm({ ...form, registrationNumber: e.target.value.toUpperCase() })}
                  placeholder="e.g. KA-BLR-2025-00142"
                  maxLength={80}
                />
                {fieldErrors.registrationNumber && <small className="field-error">{fieldErrors.registrationNumber}</small>}
              </label>

              <label className="hospital-reg-field">
                <span>Established Year</span>
                <input
                  type="number"
                  min="1800"
                  max={new Date().getUTCFullYear() + 1}
                  value={form.establishedYear}
                  onChange={(e) => setForm({ ...form, establishedYear: e.target.value })}
                  placeholder="e.g. 1998"
                />
                {fieldErrors.establishedYear && <small className="field-error">{fieldErrors.establishedYear}</small>}
              </label>

              <label className="hospital-reg-field hospital-reg-wide">
                <span>Hospital Description</span>
                <textarea
                  rows={4}
                  maxLength={3000}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Describe clinical centers of excellence, trauma care capabilities, and accreditation highlights."
                />
              </label>

              <div className="hospital-reg-upload-box">
                <span className="upload-box-label">Hospital Logo Upload</span>
                <div className="upload-preview-frame upload-logo-frame">
                  {(logoPreview || existingHospital?.logo || existingHospital?.image) ? (
                    <img src={logoPreview || existingHospital.logo || existingHospital.image} alt="Hospital logo preview" />
                  ) : (
                    <span>Logo preview (1:1)</span>
                  )}
                </div>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    const file = e.currentTarget.files?.[0];
                    if (!file) return;
                    const err = validateMediaFile(file, "Hospital Logo");
                    if (err) {
                      setError(err);
                      e.currentTarget.value = "";
                      return;
                    }
                    setError("");
                    setLogoFile(file);
                  }}
                />
                <small>JPEG, PNG, or WebP · Max 5 MB</small>
              </div>

              <div className="hospital-reg-upload-box">
                <span className="upload-box-label">Hospital Cover Image Upload</span>
                <div className="upload-preview-frame upload-cover-frame">
                  {(coverPreview || existingHospital?.coverImage) ? (
                    <img src={coverPreview || existingHospital.coverImage} alt="Hospital cover preview" />
                  ) : (
                    <span>Cover image preview (16:9)</span>
                  )}
                </div>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    const file = e.currentTarget.files?.[0];
                    if (!file) return;
                    const err = validateMediaFile(file, "Hospital Cover Image");
                    if (err) {
                      setError(err);
                      e.currentTarget.value = "";
                      return;
                    }
                    setError("");
                    setCoverFile(file);
                  }}
                />
                <small>JPEG, PNG, or WebP · Max 5 MB</small>
              </div>
            </div>
          </section>
        )}

        {step === 2 && (
          <section className="hospital-reg-section" aria-labelledby="step-2-heading">
            <div className="hospital-reg-section-head">
              <h3 id="step-2-heading">Step 2: Address & Contact Information</h3>
              <p>Registered physical address, mapping coordinates, and verified official contact channels.</p>
            </div>
            <div className="hospital-reg-subsection">
              <h4>Hospital Address</h4>
              <div className="hospital-reg-grid">
                <label className="hospital-reg-field hospital-reg-wide">
                  <span>Address <abbr title="Required">*</abbr></span>
                  <input
                    value={form.address.line1}
                    onChange={(e) => setNested("address", "line1", e.target.value)}
                    placeholder="Street address, building number, medical campus"
                    maxLength={200}
                  />
                  {fieldErrors["address.line1"] && <small className="field-error">{fieldErrors["address.line1"]}</small>}
                </label>

                <label className="hospital-reg-field">
                  <span>Landmark</span>
                  <input
                    value={form.address.landmark}
                    onChange={(e) => setNested("address", "landmark", e.target.value)}
                    placeholder="e.g. Opposite Central Metro Station"
                    maxLength={160}
                  />
                </label>

                <label className="hospital-reg-field">
                  <span>City <abbr title="Required">*</abbr></span>
                  <input
                    value={form.address.city}
                    onChange={(e) => setNested("address", "city", e.target.value)}
                    placeholder="e.g. Bengaluru"
                    maxLength={80}
                  />
                  {fieldErrors["address.city"] && <small className="field-error">{fieldErrors["address.city"]}</small>}
                </label>

                <label className="hospital-reg-field">
                  <span>District</span>
                  <input
                    value={form.address.district}
                    onChange={(e) => setNested("address", "district", e.target.value)}
                    placeholder="e.g. Bengaluru Urban"
                    maxLength={80}
                  />
                </label>

                <label className="hospital-reg-field">
                  <span>State <abbr title="Required">*</abbr></span>
                  <input
                    value={form.address.state}
                    onChange={(e) => setNested("address", "state", e.target.value)}
                    placeholder="e.g. Karnataka"
                    maxLength={80}
                  />
                  {fieldErrors["address.state"] && <small className="field-error">{fieldErrors["address.state"]}</small>}
                </label>

                <label className="hospital-reg-field">
                  <span>PIN Code <abbr title="Required">*</abbr></span>
                  <input
                    value={form.address.pinCode}
                    onChange={(e) => setNested("address", "pinCode", e.target.value)}
                    placeholder="e.g. 560001"
                    maxLength={20}
                  />
                  {fieldErrors["address.pinCode"] && <small className="field-error">{fieldErrors["address.pinCode"]}</small>}
                </label>

                <label className="hospital-reg-field">
                  <span>Country <abbr title="Required">*</abbr></span>
                  <input
                    value={form.address.country}
                    onChange={(e) => setNested("address", "country", e.target.value)}
                    placeholder="India"
                    maxLength={80}
                  />
                  {fieldErrors["address.country"] && <small className="field-error">{fieldErrors["address.country"]}</small>}
                </label>

                <label className="hospital-reg-field hospital-reg-wide">
                  <span>Google Maps Location</span>
                  <input
                    value={form.address.googleMapsLocation}
                    onChange={(e) => setNested("address", "googleMapsLocation", e.target.value)}
                    placeholder="https://maps.google.com/?q=..."
                    maxLength={500}
                  />
                </label>

                <label className="hospital-reg-field">
                  <span>Latitude (Optional)</span>
                  <input
                    type="number"
                    step="any"
                    min="-90"
                    max="90"
                    value={form.latitude}
                    onChange={(e) => setForm({ ...form, latitude: e.target.value })}
                    placeholder="12.9716"
                  />
                  {fieldErrors.latitude && <small className="field-error">{fieldErrors.latitude}</small>}
                </label>

                <label className="hospital-reg-field">
                  <span>Longitude (Optional)</span>
                  <input
                    type="number"
                    step="any"
                    min="-180"
                    max="180"
                    value={form.longitude}
                    onChange={(e) => setForm({ ...form, longitude: e.target.value })}
                    placeholder="77.5946"
                  />
                </label>
              </div>
            </div>

            <div className="hospital-reg-subsection">
              <h4>Contact Information</h4>
              <div className="hospital-reg-grid">
                <label className="hospital-reg-field">
                  <span>Official Hospital Phone Number <abbr title="Required">*</abbr></span>
                  <input
                    type="tel"
                    value={form.contact.officialPhone}
                    onChange={(e) => setNested("contact", "officialPhone", e.target.value)}
                    placeholder="+91 80 4000 1000"
                    maxLength={30}
                  />
                  {fieldErrors["contact.officialPhone"] && <small className="field-error">{fieldErrors["contact.officialPhone"]}</small>}
                </label>

                <label className="hospital-reg-field">
                  <span>Alternative Phone Number</span>
                  <input
                    type="tel"
                    value={form.contact.alternativePhone}
                    onChange={(e) => setNested("contact", "alternativePhone", e.target.value)}
                    placeholder="+91 80 4000 1001"
                    maxLength={30}
                  />
                </label>

                <label className="hospital-reg-field">
                  <span>Official Email Address <abbr title="Required">*</abbr></span>
                  <input
                    type="email"
                    value={form.contact.officialEmail}
                    onChange={(e) => setNested("contact", "officialEmail", e.target.value)}
                    placeholder="admin@hospital.org"
                    maxLength={254}
                  />
                  {fieldErrors["contact.officialEmail"] && <small className="field-error">{fieldErrors["contact.officialEmail"]}</small>}
                </label>

                <label className="hospital-reg-field">
                  <span>Website URL</span>
                  <input
                    type="url"
                    value={form.contact.websiteUrl}
                    onChange={(e) => setNested("contact", "websiteUrl", e.target.value)}
                    placeholder="https://hospital.org"
                    maxLength={300}
                  />
                  {fieldErrors["contact.websiteUrl"] && <small className="field-error">{fieldErrors["contact.websiteUrl"]}</small>}
                </label>

                <label className="hospital-reg-field">
                  <span>Emergency Contact Number</span>
                  <input
                    type="tel"
                    value={form.contact.emergencyContactNumber}
                    onChange={(e) => setNested("contact", "emergencyContactNumber", e.target.value)}
                    placeholder="+91 80 4000 1080"
                    maxLength={30}
                  />
                </label>

                <label className="hospital-reg-field">
                  <span>Fax Number</span>
                  <input
                    value={form.contact.faxNumber}
                    onChange={(e) => setNested("contact", "faxNumber", e.target.value)}
                    placeholder="+91 80 4000 1099"
                    maxLength={30}
                  />
                </label>
              </div>
            </div>
          </section>
        )}

        {step === 3 && (
          <section className="hospital-reg-section" aria-labelledby="step-3-heading">
            <div className="hospital-reg-section-head">
              <h3 id="step-3-heading">Step 3: Capacity & Facilities</h3>
              <p>Document licensed infrastructure counts and available medical or campus facilities.</p>
            </div>

            <div className="hospital-reg-info-callout" role="note">
              <strong>Live Bed Availability Is Managed Separately</strong>
              <p>Registered bed capacities record your facility’s licensed infrastructure only. Live available beds are never automatically assumed from registration numbers and remain managed in Bed Management.</p>
            </div>

            <div className="hospital-reg-subsection">
              <h4>Registered Hospital Capacity</h4>
              <div className="hospital-reg-capacity-grid">
                {CAPACITY_FIELDS.map(({ key, label }) => (
                  <label className="hospital-reg-field" key={key}>
                    <span>{label}</span>
                    <input
                      type="number"
                      min="0"
                      max="100000"
                      step="1"
                      className="tabular-nums"
                      value={form.capacity[key]}
                      onChange={(e) => setNested("capacity", key, e.target.value)}
                    />
                    {fieldErrors[`capacity.${key}`] && <small className="field-error">{fieldErrors[`capacity.${key}`]}</small>}
                  </label>
                ))}
              </div>
            </div>

            <div className="hospital-reg-subsection">
              <div className="hospital-reg-facilities-head">
                <h4>Hospital Facilities ({form.facilities.length} selected)</h4>
                <div className="hospital-reg-facilities-actions">
                  <button
                    type="button"
                    className="subtle-button"
                    onClick={() => setForm((c) => ({ ...c, facilities: [...HOSPITAL_FACILITIES] }))}
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    className="subtle-button"
                    onClick={() => setForm((c) => ({ ...c, facilities: [] }))}
                  >
                    Clear
                  </button>
                </div>
              </div>
              <div className="hospital-reg-facilities-grid">
                {HOSPITAL_FACILITIES.map((facility) => {
                  const selected = form.facilities.includes(facility);
                  return (
                    <label key={facility} className={`hospital-facility-option${selected ? " selected" : ""}`}>
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => toggleFacility(facility)}
                      />
                      <span>{facility}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {step === 4 && (
          <section className="hospital-reg-section" aria-labelledby="step-4-heading">
            <div className="hospital-reg-section-head">
              <h3 id="step-4-heading">Step 4: Working Hours & Emergency Availability</h3>
              <p>Configure standard outpatient operating hours, weekly holidays, and 24/7 services.</p>
            </div>

            <div className="hospital-reg-toggles">
              <label className="hospital-toggle-card">
                <input
                  type="checkbox"
                  checked={form.workingHoursSchedule.is24x7}
                  onChange={(e) => setNested("workingHoursSchedule", "is24x7", e.target.checked)}
                />
                <span>
                  <strong>24/7 Service Toggle</strong>
                  <small>Hospital operates inpatient and clinical services continuously 24 hours a day.</small>
                </span>
              </label>

              <label className="hospital-toggle-card">
                <input
                  type="checkbox"
                  checked={form.workingHoursSchedule.emergencyAvailability}
                  onChange={(e) => setNested("workingHoursSchedule", "emergencyAvailability", e.target.checked)}
                />
                <span>
                  <strong>Emergency Availability</strong>
                  <small>Dedicated trauma and emergency department is staffed and accepting urgent cases.</small>
                </span>
              </label>
            </div>

            <div className="hospital-reg-grid">
              <label className="hospital-reg-field">
                <span>Opening Time</span>
                <input
                  type="time"
                  disabled={form.workingHoursSchedule.is24x7}
                  value={form.workingHoursSchedule.openingTime}
                  onChange={(e) => setNested("workingHoursSchedule", "openingTime", e.target.value)}
                />
                {fieldErrors["workingHoursSchedule.openingTime"] && (
                  <small className="field-error">{fieldErrors["workingHoursSchedule.openingTime"]}</small>
                )}
              </label>

              <label className="hospital-reg-field">
                <span>Closing Time</span>
                <input
                  type="time"
                  disabled={form.workingHoursSchedule.is24x7}
                  value={form.workingHoursSchedule.closingTime}
                  onChange={(e) => setNested("workingHoursSchedule", "closingTime", e.target.value)}
                />
                {fieldErrors["workingHoursSchedule.closingTime"] && (
                  <small className="field-error">{fieldErrors["workingHoursSchedule.closingTime"]}</small>
                )}
              </label>
            </div>

            <div className="hospital-reg-subsection">
              <h4>Weekly Holidays</h4>
              <div className="hospital-reg-holidays-grid">
                {HOSPITAL_WEEKLY_HOLIDAYS.map((day) => {
                  const checked = form.workingHoursSchedule.weeklyHolidays.includes(day);
                  return (
                    <label key={day} className={`hospital-facility-option${checked ? " selected" : ""}`}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleHoliday(day)}
                      />
                      <span>{day}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <label className="hospital-reg-field hospital-reg-wide">
              <span>Custom Working Hours Note (Optional)</span>
              <input
                value={form.workingHours}
                onChange={(e) => setForm({ ...form, workingHours: e.target.value })}
                placeholder="Leave blank to auto-format from the schedule above"
                maxLength={200}
              />
            </label>
          </section>
        )}

        {step === 5 && (
          <section className="hospital-reg-section" aria-labelledby="step-5-heading">
            <div className="hospital-reg-section-head">
              <h3 id="step-5-heading">Step 5: Hospital Verification Documents</h3>
              <p>Upload official registration, licensing, and safety certificates. Supported formats: PDF, JPG, PNG (max 10 MB per file). Documents are encrypted in private storage and never publicly accessible.</p>
            </div>

            <div className="hospital-doc-slots">
              {HOSPITAL_DOCUMENT_SLOTS.map((slot) => {
                const uploadedForSlot = uploadedDocuments.filter((doc) => doc.docType === slot.docType);
                const queuedForSlot = queuedDocuments.filter((doc) => doc.docType === slot.docType);
                const busy = uploadingDocSlot === slot.docType;

                return (
                  <div className="hospital-doc-slot" key={slot.docType}>
                    <div className="hospital-doc-slot-head">
                      <div>
                        <h4>{slot.label} {slot.required ? <abbr title="Required">*</abbr> : <small>(Optional)</small>}</h4>
                        <p>{slot.description}</p>
                      </div>
                      <label className="button button-outline button-small hospital-doc-upload-btn">
                        {busy ? "Uploading…" : (uploadedForSlot.length || queuedForSlot.length) && !slot.multiple ? "Replace file" : "Upload PDF/JPG/PNG"}
                        <input
                          type="file"
                          accept=".pdf,application/pdf,image/jpeg,image/png"
                          multiple={slot.multiple}
                          disabled={busy}
                          onChange={(e) => void handleDocumentSelection(slot, e)}
                        />
                      </label>
                    </div>

                    {(uploadedForSlot.length > 0 || queuedForSlot.length > 0) && (
                      <ul className="hospital-doc-file-list">
                        {uploadedForSlot.map((doc) => (
                          <li key={doc._id} className="hospital-doc-file-item">
                            <div className="hospital-doc-file-meta">
                              <span className="hospital-doc-kind">{doc.mimeType === "application/pdf" ? "PDF" : "IMG"}</span>
                              <div>
                                <strong>{doc.originalName}</strong>
                                <small className="tabular-nums">{formatBytes(doc.bytes)} · Stored securely</small>
                              </div>
                            </div>
                            <div className="hospital-doc-file-actions">
                              <button type="button" className="subtle-button" onClick={() => void openAuthenticatedDocument(doc)}>Preview</button>
                              <button
                                type="button"
                                className="subtle-button"
                                onClick={() => void downloadFile(`/admin/hospitals/${hospitalId}/documents/${doc._id}?download=1`, doc.originalName)}
                              >
                                Download
                              </button>
                              <button
                                type="button"
                                className="subtle-button hospital-delete-action"
                                onClick={() => void handleDeleteUploadedDoc(doc._id)}
                              >
                                Remove
                              </button>
                            </div>
                          </li>
                        ))}
                        {queuedForSlot.map((doc) => (
                          <li key={doc.tempId} className="hospital-doc-file-item queued">
                            <div className="hospital-doc-file-meta">
                              {doc.localPreviewUrl ? (
                                <img className="hospital-doc-thumb" src={doc.localPreviewUrl} alt={doc.file.name} />
                              ) : (
                                <span className="hospital-doc-kind">PDF</span>
                              )}
                              <div>
                                <strong>{doc.file.name}</strong>
                                <small className="tabular-nums">{formatBytes(doc.file.size)} · Ready to upload on Save / Submit</small>
                              </div>
                            </div>
                            <button
                              type="button"
                              className="subtle-button hospital-delete-action"
                              onClick={() => setQueuedDocuments((c) => c.filter((item) => item.tempId !== doc.tempId))}
                            >
                              Remove
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {step === 6 && (
          <section className="hospital-reg-section" aria-labelledby="step-6-heading">
            <div className="hospital-reg-section-head">
              <h3 id="step-6-heading">Step 6: Review & Submit Registration</h3>
              <p>Review all entered details, media, capacity, hours, and uploaded verification documents before submitting.</p>
            </div>

            <div className="hospital-review-grid">
              <div className="hospital-review-card">
                <div className="hospital-review-card-head">
                  <h4>Basic Information</h4>
                  <button type="button" className="subtle-button" onClick={() => setStep(1)}>Edit</button>
                </div>
                <dl className="hospital-review-dl">
                  <div><dt>Full Name</dt><dd>{form.hospitalName || "—"}</dd></div>
                  <div><dt>Short Name</dt><dd>{form.shortName || "—"}</dd></div>
                  <div><dt>Type</dt><dd>{HOSPITAL_TYPE_LABELS[form.hospitalType] || form.hospitalType}</dd></div>
                  <div><dt>Ownership</dt><dd>{HOSPITAL_OWNERSHIP_LABELS[form.ownership] || form.ownership}</dd></div>
                  <div><dt>Registration No.</dt><dd className="tabular-nums">{form.registrationNumber || "—"}</dd></div>
                  <div><dt>Established</dt><dd className="tabular-nums">{form.establishedYear || "—"}</dd></div>
                  <div><dt>Logo / Cover</dt><dd>{logoFile ? `Logo queued (${logoFile.name})` : existingHospital?.logo ? "Logo uploaded" : "No logo"} · {coverFile ? `Cover queued (${coverFile.name})` : existingHospital?.coverImage ? "Cover uploaded" : "No cover"}</dd></div>
                </dl>
              </div>

              <div className="hospital-review-card">
                <div className="hospital-review-card-head">
                  <h4>Address & Contact</h4>
                  <button type="button" className="subtle-button" onClick={() => setStep(2)}>Edit</button>
                </div>
                <dl className="hospital-review-dl">
                  <div><dt>Address</dt><dd>{[form.address.line1, form.address.landmark, form.address.city, form.address.district, form.address.state, form.address.pinCode, form.address.country].filter(Boolean).join(", ") || "—"}</dd></div>
                  <div><dt>Official Phone</dt><dd className="tabular-nums">{form.contact.officialPhone || "—"}</dd></div>
                  <div><dt>Official Email</dt><dd>{form.contact.officialEmail || "—"}</dd></div>
                  <div><dt>Emergency Phone</dt><dd className="tabular-nums">{form.contact.emergencyContactNumber || "—"}</dd></div>
                  <div><dt>Website</dt><dd>{form.contact.websiteUrl || "—"}</dd></div>
                </dl>
              </div>

              <div className="hospital-review-card">
                <div className="hospital-review-card-head">
                  <h4>Capacity & Facilities</h4>
                  <button type="button" className="subtle-button" onClick={() => setStep(3)}>Edit</button>
                </div>
                <dl className="hospital-review-dl">
                  <div><dt>Total Bed Capacity</dt><dd className="tabular-nums">{form.capacity.totalBedCapacity}</dd></div>
                  <div><dt>ICU / Emergency Beds</dt><dd className="tabular-nums">{form.capacity.icuBeds} ICU · {form.capacity.emergencyBeds} Emergency</dd></div>
                  <div><dt>OT / Rooms / Depts / Doctors</dt><dd className="tabular-nums">{form.capacity.operationTheatres} OTs · {form.capacity.rooms} Rooms · {form.capacity.departments} Depts · {form.capacity.doctors} Doctors</dd></div>
                  <div><dt>Facilities</dt><dd>{form.facilities.length ? form.facilities.join(", ") : "None selected"}</dd></div>
                </dl>
              </div>

              <div className="hospital-review-card">
                <div className="hospital-review-card-head">
                  <h4>Working Hours & Documents</h4>
                  <button type="button" className="subtle-button" onClick={() => setStep(5)}>Edit Docs</button>
                </div>
                <dl className="hospital-review-dl">
                  <div><dt>Operating Mode</dt><dd>{form.workingHoursSchedule.is24x7 ? "24/7 Service Active" : `${form.workingHoursSchedule.openingTime} – ${form.workingHoursSchedule.closingTime}`}</dd></div>
                  <div><dt>Emergency Availability</dt><dd>{form.workingHoursSchedule.emergencyAvailability ? "Available" : "Not listed"}</dd></div>
                  <div><dt>Weekly Holidays</dt><dd>{form.workingHoursSchedule.weeklyHolidays.length ? form.workingHoursSchedule.weeklyHolidays.join(", ") : "None"}</dd></div>
                  <div><dt>Uploaded Documents</dt><dd className="tabular-nums">{allDocsSummary.total} file(s) attached</dd></div>
                </dl>
              </div>
            </div>
          </section>
        )}

        <footer className="hospital-reg-footer">
          <div className="hospital-reg-footer-left">
            {step > 1 && (
              <button type="button" className="button button-outline" disabled={saving} onClick={goPrevious}>
                ← Previous
              </button>
            )}
            <button
              type="button"
              className="button button-outline"
              disabled={saving}
              onClick={() => void handleSaveHospitalRecord({ submitForVerification: false })}
            >
              {saving ? "Saving…" : "Save as Draft"}
            </button>
          </div>
          <div className="hospital-reg-footer-right">
            {step < 6 ? (
              <button type="button" className="button button-primary" disabled={saving} onClick={goNext}>
                Next →
              </button>
            ) : !existingHospital?.verificationStatus || ["draft", "rejected"].includes(existingHospital.verificationStatus) ? (
              <button
                type="button"
                className="button button-primary"
                disabled={saving}
                onClick={() => void handleSaveHospitalRecord({ submitForVerification: true })}
              >
                {saving ? "Submitting…" : "Submit for Verification"}
              </button>
            ) : (
              <button
                type="button"
                className="button button-primary"
                disabled={saving}
                onClick={() => void handleSaveHospitalRecord({ submitForVerification: false })}
              >
                {saving ? "Saving…" : "Save Changes"}
              </button>
            )}
          </div>
        </footer>
      </div>

      {previewModal && (
        <div className="hospital-doc-preview-backdrop" role="dialog" aria-modal="true" aria-labelledby="doc-preview-title">
          <div className="hospital-doc-preview-modal">
            <div className="hospital-doc-preview-head">
              <div>
                <h3 id="doc-preview-title">{previewModal.title}</h3>
                <small>{previewModal.originalName}</small>
              </div>
              <button type="button" className="hospital-dialog-close" onClick={closePreviewModal} aria-label="Close document preview">×</button>
            </div>
            <div className="hospital-doc-preview-body">
              {previewModal.mimeType === "application/pdf" ? (
                <iframe title={previewModal.title} src={previewModal.url} />
              ) : (
                <img src={previewModal.url} alt={previewModal.title} />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
