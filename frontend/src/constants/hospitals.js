export const HOSPITAL_TYPE_OPTIONS = [
  { value: "multi-speciality", label: "Multi-Speciality" },
  { value: "general", label: "General" },
  { value: "super-speciality", label: "Super Speciality" },
  { value: "teaching-hospital", label: "Teaching Hospital" },
  { value: "clinic", label: "Clinic" },
];

export const HOSPITAL_TYPE_LABELS = {
  "multi-speciality": "Multi-Speciality",
  general: "General",
  "super-speciality": "Super Speciality",
  "teaching-hospital": "Teaching Hospital",
  clinic: "Clinic",
  multispecialty: "Multi-Speciality",
  specialty: "Super Speciality",
  maternity: "Maternity",
  pediatric: "Pediatric",
};

export const HOSPITAL_OWNERSHIP_OPTIONS = [
  { value: "private", label: "Private" },
  { value: "government", label: "Government" },
  { value: "trust", label: "Trust" },
  { value: "ngo", label: "NGO" },
];

export const HOSPITAL_OWNERSHIP_LABELS = {
  private: "Private",
  government: "Government",
  trust: "Trust",
  ngo: "NGO",
};

export const HOSPITAL_VERIFICATION_STATUSES = [
  { value: "draft", label: "Draft" },
  { value: "pending_verification", label: "Pending Verification" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "suspended", label: "Suspended" },
];

export const HOSPITAL_VERIFICATION_STATUS_LABELS = {
  draft: "Draft",
  pending_verification: "Pending Verification",
  approved: "Approved",
  rejected: "Rejected",
  suspended: "Suspended",
};

export const HOSPITAL_FACILITIES = [
  "24/7 Emergency",
  "ICU",
  "NICU",
  "PICU",
  "Operation Theatre",
  "Pharmacy",
  "Laboratory",
  "MRI",
  "CT Scan",
  "X-Ray",
  "Blood Bank",
  "Ambulance",
  "Physiotherapy",
  "Cafeteria",
  "Parking",
  "Wheelchair Accessibility",
  "Inpatient Services",
  "Outpatient Services",
];

export const HOSPITAL_WEEKLY_HOLIDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export const HOSPITAL_DOCUMENT_SLOTS = [
  {
    docType: "registration_certificate",
    label: "Hospital Registration Certificate",
    required: true,
    multiple: false,
    description: "Official clinical establishment or state health registration certificate.",
  },
  {
    docType: "hospital_license",
    label: "Hospital License",
    required: true,
    multiple: false,
    description: "Valid operating license issued by the municipal or state medical authority.",
  },
  {
    docType: "fire_safety_certificate",
    label: "Fire Safety Certificate",
    required: true,
    multiple: false,
    description: "Current fire department NOC and building safety clearance.",
  },
  {
    docType: "biomedical_waste_authorization",
    label: "Biomedical Waste Authorization",
    required: true,
    multiple: false,
    description: "Pollution control board authorization for biomedical waste disposal.",
  },
  {
    docType: "nabh_certificate",
    label: "NABH Certificate",
    required: false,
    multiple: false,
    description: "Optional NABH / NABL quality accreditation certificate.",
  },
  {
    docType: "supporting_document",
    label: "Other Supporting Documents",
    required: false,
    multiple: true,
    description: "Optional MoUs, diagnostic permits, or tax/trust registration records.",
  },
];

export function formatBytes(value) {
  if (!Number.isFinite(value) || value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const unit = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
  return `${(value / 1024 ** unit).toFixed(unit ? 1 : 0)} ${units[unit]}`;
}
