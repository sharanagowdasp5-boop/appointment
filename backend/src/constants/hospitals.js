export const HOSPITAL_TYPES = Object.freeze([
  "multi-speciality",
  "general",
  "super-speciality",
  "teaching-hospital",
  "clinic",
  "multispecialty",
  "specialty",
  "maternity",
  "pediatric",
]);

export const HOSPITAL_TYPE_LABELS = Object.freeze({
  "multi-speciality": "Multi-Speciality",
  general: "General",
  "super-speciality": "Super Speciality",
  "teaching-hospital": "Teaching Hospital",
  clinic: "Clinic",
  multispecialty: "Multi-Speciality",
  specialty: "Super Speciality",
  maternity: "Maternity",
  pediatric: "Pediatric",
});

export const HOSPITAL_OWNERSHIPS = Object.freeze([
  "private",
  "government",
  "trust",
  "ngo",
]);

export const HOSPITAL_OWNERSHIP_LABELS = Object.freeze({
  private: "Private",
  government: "Government",
  trust: "Trust",
  ngo: "NGO",
});

export const HOSPITAL_VERIFICATION_STATUSES = Object.freeze([
  "draft",
  "pending_verification",
  "approved",
  "rejected",
  "suspended",
]);

export const HOSPITAL_VERIFICATION_STATUS_LABELS = Object.freeze({
  draft: "Draft",
  pending_verification: "Pending Verification",
  approved: "Approved",
  rejected: "Rejected",
  suspended: "Suspended",
});

export const HOSPITAL_FACILITIES = Object.freeze([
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
]);

export const HOSPITAL_WEEKLY_HOLIDAYS = Object.freeze([
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
]);

export const HOSPITAL_DOCUMENT_TYPES = Object.freeze([
  "registration_certificate",
  "hospital_license",
  "fire_safety_certificate",
  "biomedical_waste_authorization",
  "nabh_certificate",
  "supporting_document",
]);

export const HOSPITAL_DOCUMENT_LABELS = Object.freeze({
  registration_certificate: "Hospital Registration Certificate",
  hospital_license: "Hospital License",
  fire_safety_certificate: "Fire Safety Certificate",
  biomedical_waste_authorization: "Biomedical Waste Authorization",
  nabh_certificate: "NABH Certificate",
  supporting_document: "Other Supporting Documents",
});

export const REQUIRED_HOSPITAL_DOCUMENT_TYPES = Object.freeze([
  "registration_certificate",
  "hospital_license",
  "fire_safety_certificate",
  "biomedical_waste_authorization",
]);
