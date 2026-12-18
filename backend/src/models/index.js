import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import { BED_STATUSES, BED_TYPES } from "../constants/bed-management.js";
import { ADMISSION_BED_TYPES, ADMISSION_STATUSES, ROOM_TYPES } from "../constants/admissions.js";
import { HOSPITAL_DOCUMENT_TYPES, HOSPITAL_OWNERSHIPS, HOSPITAL_TYPES, HOSPITAL_VERIFICATION_STATUSES } from "../constants/hospitals.js";
import { HALF_DAY_PERIODS, HOLIDAY_TYPES, LEAVE_STATUSES, LEAVE_TYPES, SCHEDULE_STATUSES, SCHEDULE_TYPES, WORKING_DAYS } from "../constants/schedules.js";
import { PERMISSION_KEYS } from "../constants/permissions.js";

const { Schema, model } = mongoose;
const options = { timestamps: true, versionKey: false };

const userSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
  phone: { type: String, trim: true, maxlength: 30 },
  phoneIdentity: { type: String, trim: true, select: false },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ["patient", "doctor", "nurse", "staff_admin", "admin", "super_admin", "hospital_admin", "receptionist"], default: "patient", required: true },
  hospital: { type: Schema.Types.ObjectId, ref: "Hospital", default: null },
  permissionOverrides: { type: [{ type: String, enum: PERMISSION_KEYS }], default: undefined, select: false },
  accountStatus: { type: String, enum: ["active", "pending_activation", "suspended"], default: "active", index: true },
  invitationTokenHash: { type: String, select: false },
  invitationExpiresAt: { type: Date, select: false },
  invitedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  invitedAt: { type: Date, default: null },
  activatedAt: { type: Date, default: null },
  isActive: { type: Boolean, default: true },
  failedLoginAttempts: { type: Number, default: 0, select: false },
  lockedUntil: { type: Date, default: null, select: false },
  lastLoginAt: { type: Date, default: null, select: false },
  tokenVersion: { type: Number, default: 0, select: false },
  bootstrapKey: { type: String, select: false },
}, options);
userSchema.index({ phoneIdentity: 1 }, { unique: true, sparse: true });
userSchema.index({ bootstrapKey: 1 }, { unique: true, sparse: true });
userSchema.pre("validate", function updatePhoneIdentity() {
  if (!this.isModified("phone")) return;
  const phoneIdentity = String(this.phone || "").replace(/\D/g, "");
  this.phoneIdentity = phoneIdentity || undefined;
});

const rolePermissionPolicySchema = new Schema({
  role: {
    type: String,
    enum: ["hospital_admin", "receptionist", "doctor", "nurse", "patient"],
    required: true,
    unique: true,
  },
  permissions: { type: [{ type: String, enum: PERMISSION_KEYS }], required: true, default: [] },
  updatedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
}, options);

const patientAddressSchema = new Schema({
  fullName: { type: String, required: true, trim: true, maxlength: 80 },
  phone: { type: String, required: true, trim: true, maxlength: 30 },
  addressType: { type: String, enum: ["home", "work", "other"], required: true },
  houseNumber: { type: String, required: true, trim: true, maxlength: 80 },
  street: { type: String, required: true, trim: true, maxlength: 120 },
  locality: { type: String, required: true, trim: true, maxlength: 100 },
  city: { type: String, required: true, trim: true, maxlength: 80 },
  state: { type: String, required: true, trim: true, maxlength: 80 },
  postalCode: { type: String, required: true, trim: true, maxlength: 20 },
  country: { type: String, required: true, trim: true, maxlength: 80 },
  landmark: { type: String, trim: true, maxlength: 120 },
  location: {
    latitude: { type: Number, min: -90, max: 90 },
    longitude: { type: Number, min: -180, max: 180 },
  },
  isDefault: { type: Boolean, default: false },
}, { _id: true, versionKey: false });

const patientSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
  phone: { type: String, trim: true, maxlength: 30 },
  age: { type: Number, min: 1, max: 120 },
  gender: { type: String, enum: ["female", "male", "other", "prefer-not-to-say"] },
  dateOfBirth: Date,
  address: {
    line1: { type: String, trim: true, maxlength: 120 },
    line2: { type: String, trim: true, maxlength: 120 },
    city: { type: String, trim: true, maxlength: 80 },
    region: { type: String, trim: true, maxlength: 80 },
    postalCode: { type: String, trim: true, maxlength: 20 },
    country: { type: String, trim: true, maxlength: 80 },
  },
  addresses: { type: [patientAddressSchema], default: [] },
  emergencyContact: { name: String, phone: String, relationship: String },
  patientCode: {
    type: String,
    trim: true,
    uppercase: true,
    unique: true,
    sparse: true,
    maxlength: 40,
    default: () => `MB-P-${randomBytes(3).toString("hex").toUpperCase()}`,
  },
  bloodGroup: { type: String, trim: true, maxlength: 10 },
  allergies: { type: [String], default: [] },
  chronicConditions: { type: [String], default: [] },
  assignedDoctor: { type: Schema.Types.ObjectId, ref: "Doctor", default: null },
  medicalHistory: { type: String, maxlength: 5000, select: false },
  favoriteDoctors: [{ type: Schema.Types.ObjectId, ref: "Doctor" }],
  favoriteHospitals: [{ type: Schema.Types.ObjectId, ref: "Hospital" }],
}, options);

const hospitalDocumentSchema = new Schema({
  docType: { type: String, enum: HOSPITAL_DOCUMENT_TYPES, required: true },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  originalName: { type: String, required: true, trim: true, maxlength: 160 },
  mimeType: { type: String, enum: ["application/pdf", "image/jpeg", "image/png"], required: true },
  bytes: { type: Number, required: true, min: 1 },
  storageKey: { type: String, required: true, select: false },
  uploadedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  uploadedAt: { type: Date, required: true, default: Date.now },
}, { _id: true, versionKey: false });

const integerCapacityField = {
  type: Number,
  min: 0,
  max: 100000,
  default: 0,
  validate: { validator: (value) => value == null || Number.isInteger(value), message: "Capacity must be a whole number." },
};

const hospitalSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  hospitalName: { type: String, trim: true, maxlength: 120 },
  shortName: { type: String, trim: true, maxlength: 60 },
  image: { type: String, trim: true, maxlength: 500 },
  logo: { type: String, trim: true, maxlength: 500 },
  coverImage: { type: String, trim: true, maxlength: 500 },
  images: [{ type: String, trim: true, maxlength: 500 }],
  hospitalType: { type: String, enum: HOSPITAL_TYPES, default: "general", index: true },
  ownership: { type: String, enum: [...HOSPITAL_OWNERSHIPS, null], default: null, index: true },
  registrationNumber: { type: String, trim: true, uppercase: true, maxlength: 80 },
  establishedYear: {
    type: Number,
    min: 1800,
    max: 2100,
    validate: { validator: (value) => value == null || Number.isInteger(value), message: "Established year must be a valid year." },
  },
  facilities: [{ type: String, trim: true, maxlength: 100 }],
  services: [{ type: String, trim: true, maxlength: 100 }],
  address: {
    line1: { type: String, trim: true, maxlength: 200 },
    line2: { type: String, trim: true, maxlength: 200 },
    landmark: { type: String, trim: true, maxlength: 160 },
    city: { type: String, trim: true, maxlength: 80 },
    district: { type: String, trim: true, maxlength: 80 },
    region: { type: String, trim: true, maxlength: 80 },
    state: { type: String, trim: true, maxlength: 80 },
    postalCode: { type: String, trim: true, maxlength: 20 },
    pinCode: { type: String, trim: true, maxlength: 20 },
    country: { type: String, trim: true, maxlength: 80 },
    googleMapsLocation: { type: String, trim: true, maxlength: 500 },
  },
  phone: { type: String, trim: true, maxlength: 30 },
  email: { type: String, lowercase: true, trim: true, maxlength: 254 },
  contact: {
    officialPhone: { type: String, trim: true, maxlength: 30 },
    alternativePhone: { type: String, trim: true, maxlength: 30 },
    officialEmail: { type: String, lowercase: true, trim: true, maxlength: 254 },
    websiteUrl: { type: String, trim: true, maxlength: 300 },
    emergencyContactNumber: { type: String, trim: true, maxlength: 30 },
    faxNumber: { type: String, trim: true, maxlength: 30 },
  },
  capacity: {
    totalBedCapacity: integerCapacityField,
    generalWardBeds: integerCapacityField,
    privateRoomBeds: integerCapacityField,
    semiPrivateRoomBeds: integerCapacityField,
    icuBeds: integerCapacityField,
    emergencyBeds: integerCapacityField,
    operationTheatres: integerCapacityField,
    rooms: integerCapacityField,
    departments: integerCapacityField,
    doctors: integerCapacityField,
  },
  description: { type: String, maxlength: 3000 },
  timeZone: { type: String, default: "Asia/Kolkata", maxlength: 80 },
  workingHours: { type: String, trim: true, maxlength: 200 },
  workingHoursSchedule: {
    openingTime: { type: String, trim: true, maxlength: 20 },
    closingTime: { type: String, trim: true, maxlength: 20 },
    emergencyAvailability: { type: Boolean, default: false },
    weeklyHolidays: [{ type: String, trim: true, maxlength: 20 }],
    is24x7: { type: Boolean, default: false },
  },
  location: {
    latitude: { type: Number, min: -90, max: 90 },
    longitude: { type: Number, min: -180, max: 180 },
  },
  hasEmergencyDepartment: { type: Boolean, default: false },
  bedInventory: {
    type: new Schema({
      totalBeds: { type: Number, required: true, min: 0, max: 100000, validate: Number.isInteger },
      occupiedBeds: { type: Number, required: true, min: 0, max: 100000, validate: Number.isInteger },
      icuTotalBeds: { type: Number, required: true, min: 0, max: 100000, validate: Number.isInteger },
      icuOccupiedBeds: { type: Number, required: true, min: 0, max: 100000, validate: Number.isInteger },
      emergencyTotalBeds: { type: Number, required: true, min: 0, max: 100000, validate: Number.isInteger },
      emergencyOccupiedBeds: { type: Number, required: true, min: 0, max: 100000, validate: Number.isInteger },
      updatedAt: { type: Date, required: true },
      updatedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    }, { _id: false, versionKey: false }),
    default: undefined,
  },
  emergencyPhone: { type: String, trim: true, maxlength: 30 },
  socialLinks: {
    facebook: { type: String, trim: true, maxlength: 300 },
    instagram: { type: String, trim: true, maxlength: 300 },
    youtube: { type: String, trim: true, maxlength: 300 },
    linkedin: { type: String, trim: true, maxlength: 300 },
    x: { type: String, trim: true, maxlength: 300 },
  },
  documents: { type: [hospitalDocumentSchema], default: [] },
  verificationStatus: { type: String, enum: HOSPITAL_VERIFICATION_STATUSES, default: "draft", index: true },
  submittedAt: { type: Date, default: null },
  submittedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  approvedAt: { type: Date, default: null },
  approvedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  rejectedAt: { type: Date, default: null },
  rejectedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  rejectionReason: { type: String, trim: true, maxlength: 1000 },
  suspendedAt: { type: Date, default: null },
  suspendedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  suspensionReason: { type: String, trim: true, maxlength: 1000 },
  contactDetailsVerified: { type: Boolean, default: false },
  isActive: { type: Boolean, default: true, index: true },
  createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
}, options);
hospitalSchema.index(
  { registrationNumber: 1 },
  { unique: true, partialFilterExpression: { registrationNumber: { $type: "string" } } },
);
hospitalSchema.index({ verificationStatus: 1, isActive: 1, name: 1 });
hospitalSchema.index({ "address.city": 1, hospitalType: 1, ownership: 1 });
hospitalSchema.pre("validate", function syncHospitalAliases() {
  if (this.hospitalName && !this.name) this.name = this.hospitalName;
  if (this.name && !this.hospitalName) this.hospitalName = this.name;
  if (this.logo && !this.image) this.image = this.logo;
  if (this.image && !this.logo) this.logo = this.image;
  if (typeof this.registrationNumber === "string") {
    const trimmed = this.registrationNumber.trim().toUpperCase();
    this.registrationNumber = trimmed || undefined;
  }
  if (this.address) {
    if (this.address.state && !this.address.region) this.address.region = this.address.state;
    if (this.address.region && !this.address.state) this.address.state = this.address.region;
    if (this.address.pinCode && !this.address.postalCode) this.address.postalCode = this.address.pinCode;
    if (this.address.postalCode && !this.address.pinCode) this.address.pinCode = this.address.postalCode;
  }
  if (this.contact) {
    if (this.contact.officialPhone && !this.phone) this.phone = this.contact.officialPhone;
    if (this.phone && !this.contact.officialPhone) this.contact.officialPhone = this.phone;
    if (this.contact.officialEmail && !this.email) this.email = this.contact.officialEmail;
    if (this.email && !this.contact.officialEmail) this.contact.officialEmail = this.email;
    if (this.contact.emergencyContactNumber && !this.emergencyPhone) {
      this.emergencyPhone = this.contact.emergencyContactNumber;
    }
    if (this.emergencyPhone && !this.contact.emergencyContactNumber) {
      this.contact.emergencyContactNumber = this.emergencyPhone;
    }
  }
});

const departmentSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  normalizedName: { type: String, trim: true, lowercase: true, select: false },
  departmentCode: { type: String, trim: true, uppercase: true, maxlength: 30 },
  description: { type: String, maxlength: 1000 },
  image: { type: String, trim: true, maxlength: 500, default: "" },
  hospital: { type: Schema.Types.ObjectId, ref: "Hospital", required: true },
  specialties: [{ type: String, trim: true, maxlength: 100 }],
  assignedDoctors: [{ type: Schema.Types.ObjectId, ref: "Doctor" }],
  status: { type: String, enum: ["active", "inactive"], default: "active", index: true },
  isActive: { type: Boolean, default: true },
}, options);
departmentSchema.index({ hospital: 1, name: 1 }, { unique: true });
departmentSchema.index(
  { hospital: 1, normalizedName: 1 },
  { unique: true, partialFilterExpression: { normalizedName: { $type: "string" } } },
);
departmentSchema.index(
  { hospital: 1, departmentCode: 1 },
  { unique: true, partialFilterExpression: { departmentCode: { $type: "string" } } },
);

const bedSchema = new Schema({
  hospital: { type: Schema.Types.ObjectId, ref: "Hospital", required: true, index: true },
  room: { type: Schema.Types.ObjectId, ref: "Room", default: null, index: true },
  admissionBooking: { type: Schema.Types.ObjectId, ref: "AdmissionBooking", default: null, index: true },
  department: { type: Schema.Types.ObjectId, ref: "Department", default: null },
  bedNumber: { type: String, required: true, trim: true, uppercase: true, maxlength: 40 },
  ward: { type: String, required: true, trim: true, maxlength: 80 },
  floor: { type: String, required: true, trim: true, maxlength: 40 },
  bedType: { type: String, enum: BED_TYPES, required: true, default: "general", index: true },
  status: { type: String, enum: BED_STATUSES, required: true, default: "available", index: true },
  assignedAt: Date,
  lastDischargedAt: Date,
  statusUpdatedAt: { type: Date, required: true, default: Date.now },
}, options);
bedSchema.index({ hospital: 1, bedNumber: 1 }, { unique: true });
bedSchema.index({ hospital: 1, status: 1, ward: 1, floor: 1 });

const roomSchema = new Schema({
  hospital: { type: Schema.Types.ObjectId, ref: "Hospital", required: true, index: true },
  roomNumber: { type: String, required: true, trim: true, uppercase: true, maxlength: 40 },
  roomType: { type: String, enum: ROOM_TYPES, required: true, index: true },
  floor: { type: String, required: true, trim: true, maxlength: 40 },
  facilities: [{ type: String, trim: true, maxlength: 100 }],
  pricePerDay: { type: Number, required: true, min: 0, max: 1000000 },
  hasAC: { type: Boolean, default: false },
  image: { type: String, trim: true, maxlength: 500, default: "" },
  status: { type: String, enum: ["active", "maintenance", "inactive"], default: "active", index: true },
}, options);
roomSchema.index({ hospital: 1, roomNumber: 1 }, { unique: true });

const admissionBookingSchema = new Schema({
  bookingId: { type: String, required: true, unique: true, index: true, default: () => `MBK-${Date.now().toString(36).toUpperCase()}-${randomBytes(3).toString("hex").toUpperCase()}` },
  patient: { type: Schema.Types.ObjectId, ref: "Patient", required: true, index: true },
  hospital: { type: Schema.Types.ObjectId, ref: "Hospital", required: true, index: true },
  roomType: { type: String, enum: ROOM_TYPES, required: true },
  bedType: { type: String, enum: ADMISSION_BED_TYPES, required: true },
  room: { type: Schema.Types.ObjectId, ref: "Room", default: null },
  bed: { type: Schema.Types.ObjectId, ref: "Bed", default: null },
  requestedAdmissionDate: { type: Date, required: true, index: true },
  estimatedDischargeDate: { type: Date },
  admissionReason: { type: String, required: true, trim: true, maxlength: 1000 },
  estimatedCost: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ADMISSION_STATUSES, default: "pending", index: true },
  patientDetails: {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    phone: { type: String, required: true, trim: true, maxlength: 30 },
  },
  statusHistory: [{
    status: { type: String, enum: ADMISSION_STATUSES, required: true },
    changedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    note: { type: String, trim: true, maxlength: 500 },
    changedAt: { type: Date, required: true, default: Date.now },
  }],
}, options);
admissionBookingSchema.index({ hospital: 1, status: 1, createdAt: -1 });
admissionBookingSchema.index({ patient: 1, createdAt: -1 });

const specializationSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 100, unique: true },
  description: { type: String, maxlength: 1000 },
  isActive: { type: Boolean, default: true, index: true },
}, options);

const doctorSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: "User", unique: true, sparse: true },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  phone: { type: String, trim: true, maxlength: 30, select: false },
  licenseNumber: { type: String, trim: true, maxlength: 80, unique: true, sparse: true, select: false },
  image: { type: String, default: "" },
  speciality: { type: String, required: true, trim: true, maxlength: 100, index: true },
  specialties: [{ type: String, trim: true, maxlength: 100 }],
  department: { type: Schema.Types.ObjectId, ref: "Department" },
  hospital: { type: Schema.Types.ObjectId, ref: "Hospital" },
  consultationFee: { type: Number, min: 0, max: 100000 },
  availability: { type: Schema.Types.Mixed, default: {} },
  degree: { type: String, trim: true, maxlength: 120 },
  experience: { type: String, trim: true, maxlength: 80 },
  about: { type: String, maxlength: 2000 },
  fees: { type: Number, min: 0, default: 75 },
  rating: { type: Number, min: 0, max: 5, default: 0 },
  averageConsultationMinutes: { type: Number, min: 5, max: 120, default: 15, validate: Number.isInteger },
  approvalStatus: { type: String, enum: ["pending", "approved", "rejected"], default: "approved", index: true },
  isActive: { type: Boolean, default: true, index: true },
}, options);

const appointmentSchema = new Schema({
  patient: { type: Schema.Types.ObjectId, ref: "Patient", required: true, index: true },
  doctor: { type: Schema.Types.ObjectId, ref: "Doctor", required: true, index: true },
  hospital: { type: Schema.Types.ObjectId, ref: "Hospital" },
  department: { type: Schema.Types.ObjectId, ref: "Department" },
  scheduleId: { type: Schema.Types.ObjectId, ref: "DoctorSchedule", default: null, index: true },
  date: { type: Date, required: true, index: true },
  slot: { type: String, required: true, trim: true },
  endTime: { type: String, trim: true },
  status: { type: String, enum: ["pending", "confirmed", "checked-in", "in-consultation", "rejected", "completed", "cancelled", "no-show"], default: "pending", index: true },
  visitType: { type: String, enum: ["in-person", "online"], default: "in-person" },
  reasonForVisit: { type: String, trim: true, maxlength: 1000 },
  priority: { type: String, enum: ["normal", "urgent", "emergency"], default: "normal" },
  queueToken: { type: Number, min: 1, validate: Number.isInteger },
  queueApproachingNotifiedAt: Date,
  patientDetails: {
    type: new Schema({
      fullName: { type: String, required: true, trim: true, maxlength: 80 },
      phone: { type: String, required: true, trim: true, maxlength: 30 },
      email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
      age: { type: Number, min: 1, max: 120 },
      whatsappConsent: { type: Boolean, default: false },
      whatsappConsentAt: Date,
      addressType: { type: String, enum: ["home", "work", "other"], required: true },
      address: {
        houseNumber: { type: String, required: true, trim: true, maxlength: 80 },
        street: { type: String, required: true, trim: true, maxlength: 120 },
        locality: { type: String, required: true, trim: true, maxlength: 100 },
        city: { type: String, required: true, trim: true, maxlength: 80 },
        state: { type: String, required: true, trim: true, maxlength: 80 },
        postalCode: { type: String, required: true, trim: true, maxlength: 20 },
        country: { type: String, required: true, trim: true, maxlength: 80 },
        landmark: { type: String, trim: true, maxlength: 120 },
      },
      location: {
        latitude: { type: Number, min: -90, max: 90 },
        longitude: { type: Number, min: -180, max: 180 },
        sharedAt: Date,
      },
    }, { _id: false }),
    select: false,
  },
  amount: { type: Number, required: true, min: 0 },
  paymentMethod: { type: String, enum: ["razorpay", "cash-at-hospital"], default: "razorpay" },
  paymentStatus: { type: String, enum: ["unpaid", "pending", "processing", "paid", "failed", "cancelled", "refund-pending", "refunded"], default: "unpaid" },
  cancellationReason: { type: String, trim: true, maxlength: 500 },
  rejectionReason: { type: String, trim: true, maxlength: 500 },
  followUpOf: { type: Schema.Types.ObjectId, ref: "Appointment", index: true },
  checkedInAt: Date,
  consultationStartedAt: Date,
  completedAt: Date,
  noShowAt: Date,
  reminderSentAt: Date,
  statusHistory: [{
    status: { type: String, enum: ["pending", "confirmed", "checked-in", "in-consultation", "rejected", "completed", "cancelled", "no-show"], required: true },
    action: { type: String, enum: ["created", "status", "rescheduled"], default: "status" },
    changedBy: { type: Schema.Types.ObjectId, ref: "User" },
    reason: { type: String, trim: true, maxlength: 500 },
    changedAt: { type: Date, default: Date.now },
  }],
  activeSlotKey: { type: String, unique: true, sparse: true },
  assignedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  assignmentMode: { type: String, enum: ["self-booked", "smart-recommended", "manual-staff", "emergency"], default: "self-booked" },
  notes: { type: String, maxlength: 500, select: false },
}, options);
appointmentSchema.index({ patient: 1, date: -1 });
appointmentSchema.index({ doctor: 1, date: 1, status: 1 });
appointmentSchema.index(
  { doctor: 1, date: 1, queueToken: 1 },
  { unique: true, partialFilterExpression: { queueToken: { $type: "number" } } },
);

const clinicQueueSchema = new Schema({
  doctor: { type: Schema.Types.ObjectId, ref: "Doctor", required: true },
  date: { type: Date, required: true },
  lastToken: { type: Number, min: 0, default: 0, validate: Number.isInteger },
  isPaused: { type: Boolean, default: false },
  currentAppointment: { type: Schema.Types.ObjectId, ref: "Appointment", default: null },
}, options);
clinicQueueSchema.index({ doctor: 1, date: 1 }, { unique: true });

const availabilitySchema = new Schema({
  doctor: { type: Schema.Types.ObjectId, ref: "Doctor", required: true },
  date: { type: Date, required: true },
  isBlocked: { type: Boolean, default: false },
  blockReason: { type: String, trim: true, maxlength: 300 },
  slots: [{
    startAt: { type: String, required: true },
    isBooked: { type: Boolean, default: false },
    appointment: { type: Schema.Types.ObjectId, ref: "Appointment", default: null },
  }],
}, options);
availabilitySchema.index({ doctor: 1, date: 1 }, { unique: true });

const paymentSchema = new Schema({
  appointment: { type: Schema.Types.ObjectId, ref: "Appointment", required: true, index: true },
  patient: { type: Schema.Types.ObjectId, ref: "Patient", required: true },
  paymentMethod: { type: String, enum: ["razorpay", "cash-at-hospital"], default: "razorpay", index: true },
  provider: { type: String, enum: ["razorpay", "manual"], default: "razorpay" },
  providerOrderId: { type: String, unique: true, sparse: true },
  providerPaymentId: { type: String, unique: true, sparse: true },
  providerRefundId: { type: String, unique: true, sparse: true },
  amount: { type: Number, required: true, min: 0 },
  currency: { type: String, default: "INR" },
  status: { type: String, enum: ["created", "processing", "pending", "paid", "failed", "refund-pending", "refunded", "cancelled"], default: "created", index: true },
  activePaymentKey: { type: String, unique: true, sparse: true },
  webhookEventHashes: { type: [String], default: [], select: false },
  receiptNumber: { type: String, unique: true, sparse: true },
  collectedBy: { type: Schema.Types.ObjectId, ref: "User" },
  collectedAt: Date,
  verifiedAt: Date,
  failureReason: { type: String, trim: true, maxlength: 300 },
  statusHistory: [{
    status: { type: String, enum: ["created", "processing", "pending", "paid", "failed", "refund-pending", "refunded", "cancelled"], required: true },
    changedBy: { type: Schema.Types.ObjectId, ref: "User" },
    reason: { type: String, trim: true, maxlength: 300 },
    changedAt: { type: Date, default: Date.now },
  }],
}, options);

const medicalRecordFileSchema = new Schema({
  publicId: { type: String, required: true },
  resourceType: { type: String, enum: ["image", "raw", "video"], required: true },
  format: { type: String, required: true },
  bytes: { type: Number, required: true, min: 0 },
  originalName: { type: String, required: true, maxlength: 160 },
}, { _id: false });

const medicalRecordSchema = new Schema({
  patient: { type: Schema.Types.ObjectId, ref: "Patient", required: true, index: true },
  doctor: { type: Schema.Types.ObjectId, ref: "Doctor" },
  appointment: { type: Schema.Types.ObjectId, ref: "Appointment" },
  recordType: { type: String, enum: ["note", "prescription", "medical-history", "lab-result", "scan-report", "allergy", "medication", "treatment", "surgery", "discharge-summary", "document"], required: true },
  category: { type: String, enum: ["note", "prescription", "medical-history", "lab-result", "scan-report", "allergy", "medication", "treatment", "surgery", "discharge-summary", "document", "other"], default: "other", index: true },
  title: { type: String, required: true, maxlength: 160 },
  content: { type: String, required: true, maxlength: 10000, select: false },
  recordDate: { type: Date, default: Date.now, index: true },
  file: { type: medicalRecordFileSchema, default: undefined },
  sharedWith: [{ type: Schema.Types.ObjectId, ref: "Doctor" }],
  createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
}, options);
medicalRecordSchema.index({ patient: 1, recordDate: -1 });

const medicalAccessLogSchema = new Schema({
  actor: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  actorRole: { type: String, enum: ["patient", "doctor", "nurse", "staff_admin", "admin", "super_admin", "hospital_admin", "receptionist"], required: true },
  patient: { type: Schema.Types.ObjectId, ref: "Patient", index: true },
  record: { type: Schema.Types.ObjectId },
  action: { type: String, enum: ["listed", "viewed", "downloaded", "previewed", "uploaded", "upload-failed", "deleted", "shared", "share-revoked"], required: true, index: true },
  resultCount: { type: Number, min: 0 },
  reasonCode: { type: String, trim: true, maxlength: 50 },
}, options);
medicalAccessLogSchema.index({ createdAt: -1 });

const notificationSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  type: { type: String, enum: ["appointment", "payment", "system", "nurse_request", "escalation"], default: "system" },
  priority: { type: String, enum: ["normal", "urgent", "emergency"], default: "normal" },
  title: { type: String, required: true, maxlength: 160 },
  message: { type: String, required: true, maxlength: 500 },
  readAt: Date,
  appointment: { type: Schema.Types.ObjectId, ref: "Appointment" },
  nurseRequest: { type: Schema.Types.ObjectId, ref: "NurseRequest" },
}, options);

const reviewSchema = new Schema({
  patient: { type: Schema.Types.ObjectId, ref: "Patient", required: true },
  doctor: { type: Schema.Types.ObjectId, ref: "Doctor", required: true },
  appointment: { type: Schema.Types.ObjectId, ref: "Appointment", required: true, unique: true },
  rating: { type: Number, required: true, min: 1, max: 5 },
  comment: { type: String, maxlength: 1000, trim: true },
}, options);

const chatHistorySchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: "User", index: true },
  category: { type: String, enum: ["booking", "directory", "hospital", "general"], default: "general" },
  messageCount: { type: Number, default: 0 },
  lastUsedAt: { type: Date, default: Date.now },
}, options);

const newsletterSubscriptionSchema = new Schema({
  email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254, unique: true },
  status: { type: String, enum: ["subscribed", "unsubscribed"], default: "subscribed", index: true },
  subscribedAt: { type: Date, default: Date.now },
  consentAt: { type: Date, required: true },
}, options);

const familyMemberSchema = new Schema({
  patient: { type: Schema.Types.ObjectId, ref: "Patient", required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 80 },
  relationship: { type: String, required: true, trim: true, maxlength: 40 },
  dateOfBirth: Date,
  gender: { type: String, enum: ["female", "male", "other", "prefer-not-to-say"] },
  phone: { type: String, trim: true, maxlength: 30 },
}, options);

const emergencyRequestSchema = new Schema({
  requester: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  hospital: { type: Schema.Types.ObjectId, ref: "Hospital" },
  type: { type: String, enum: ["sos", "ambulance", "emergency-department"], required: true },
  status: { type: String, enum: ["requested", "acknowledged", "in-progress", "closed"], default: "requested", index: true },
  location: {
    latitude: { type: Number, required: true, min: -90, max: 90 },
    longitude: { type: Number, required: true, min: -180, max: 180 },
  },
  patientName: { type: String, trim: true, maxlength: 80 },
  phone: { type: String, trim: true, maxlength: 30 },
  note: { type: String, maxlength: 500 },
}, options);

const ambulanceSchema = new Schema({
  hospital: { type: Schema.Types.ObjectId, ref: "Hospital", required: true },
  vehicleNumber: { type: String, required: true, trim: true, maxlength: 30 },
  status: { type: String, enum: ["available", "requested", "en-route", "unavailable"], default: "available", index: true },
  location: {
    latitude: Number,
    longitude: Number,
  },
  phone: { type: String, trim: true, maxlength: 30 },
}, options);

const auditLogSchema = new Schema({
  actor: { type: Schema.Types.ObjectId, ref: "User", index: true },
  action: { type: String, required: true, trim: true, maxlength: 100 },
  resourceType: { type: String, required: true, trim: true, maxlength: 80 },
  resourceId: { type: Schema.Types.ObjectId },
  metadata: { type: Schema.Types.Mixed, default: {} },
}, options);

const receptionistAttendanceSchema = new Schema({
  receptionist: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  hospital: { type: Schema.Types.ObjectId, ref: "Hospital", default: null, index: true },
  shiftStartTime: { type: String, required: true, match: /^(?:[01]\d|2[0-3]):[0-5]\d$/ },
  signedInAt: { type: Date, required: true },
}, options);
receptionistAttendanceSchema.index({ receptionist: 1, createdAt: -1 });

const doctorScheduleSchema = new Schema({
  hospitalId: { type: Schema.Types.ObjectId, ref: "Hospital", required: true, index: true },
  departmentId: { type: Schema.Types.ObjectId, ref: "Department", required: true, index: true },
  doctorId: { type: Schema.Types.ObjectId, ref: "Doctor", required: true, index: true },
  scheduleType: { type: String, enum: SCHEDULE_TYPES, required: true, default: "regular" },
  workingDays: {
    type: [{ type: String, enum: WORKING_DAYS }],
    required: true,
    validate: {
      validator: (days) => Array.isArray(days) && days.length > 0,
      message: "Select at least one working day.",
    },
  },
  startTime: { type: String, required: true, match: /^(?:[01]\d|2[0-3]):[0-5]\d$/ },
  endTime: { type: String, required: true, match: /^(?:[01]\d|2[0-3]):[0-5]\d$/ },
  breakStartTime: { type: String, trim: true, match: /^(?:[01]\d|2[0-3]):[0-5]\d$/, default: "" },
  breakEndTime: { type: String, trim: true, match: /^(?:[01]\d|2[0-3]):[0-5]\d$/, default: "" },
  slotDuration: { type: Number, required: true, min: 5, max: 120, default: 15, validate: Number.isInteger },
  consultationFee: { type: Number, required: true, min: 0, max: 100000, default: 0 },
  effectiveStartDate: { type: Date, required: true, index: true },
  effectiveEndDate: { type: Date, default: null, index: true },
  status: { type: String, enum: SCHEDULE_STATUSES, default: "active", index: true },
  notes: { type: String, trim: true, maxlength: 500 },
  createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  updatedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
}, options);
doctorScheduleSchema.index({ hospitalId: 1, status: 1, doctorId: 1 });
doctorScheduleSchema.index({ hospitalId: 1, departmentId: 1, status: 1 });
doctorScheduleSchema.index({ doctorId: 1, status: 1, effectiveStartDate: 1, effectiveEndDate: 1 });

const doctorLeaveSchema = new Schema({
  hospitalId: { type: Schema.Types.ObjectId, ref: "Hospital", required: true, index: true },
  departmentId: { type: Schema.Types.ObjectId, ref: "Department", required: true },
  doctorId: { type: Schema.Types.ObjectId, ref: "Doctor", required: true, index: true },
  leaveType: { type: String, enum: LEAVE_TYPES, required: true, default: "full_day" },
  halfDayPeriod: { type: String, enum: [...HALF_DAY_PERIODS, null], default: null },
  startDate: { type: Date, required: true, index: true },
  endDate: { type: Date, required: true, index: true },
  startTime: { type: String, trim: true, default: "" },
  endTime: { type: String, trim: true, default: "" },
  reason: { type: String, required: true, trim: true, minlength: 3, maxlength: 1000 },
  status: { type: String, enum: LEAVE_STATUSES, default: "pending", index: true },
  requestedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  reviewedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  reviewedAt: { type: Date, default: null },
  reviewNote: { type: String, trim: true, maxlength: 500 },
}, options);
doctorLeaveSchema.index({ hospitalId: 1, status: 1, startDate: 1, endDate: 1 });
doctorLeaveSchema.index({ doctorId: 1, status: 1, startDate: 1, endDate: 1 });

const hospitalHolidaySchema = new Schema({
  hospitalId: { type: Schema.Types.ObjectId, ref: "Hospital", required: true, index: true },
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
  date: { type: Date, required: true, index: true },
  holidayType: { type: String, enum: HOLIDAY_TYPES, default: "hospital" },
  description: { type: String, trim: true, maxlength: 500 },
  isRecurringAnnual: { type: Boolean, default: false },
  isActive: { type: Boolean, default: true, index: true },
  createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
}, options);
hospitalHolidaySchema.index(
  { hospitalId: 1, date: 1 },
  { unique: true, partialFilterExpression: { isActive: true } },
);

export const User = mongoose.models.User || model("User", userSchema);
export const RolePermissionPolicy = mongoose.models.RolePermissionPolicy || model("RolePermissionPolicy", rolePermissionPolicySchema);
export const Patient = mongoose.models.Patient || model("Patient", patientSchema);
export const Doctor = mongoose.models.Doctor || model("Doctor", doctorSchema);
export const Hospital = mongoose.models.Hospital || model("Hospital", hospitalSchema);
export const Department = mongoose.models.Department || model("Department", departmentSchema);
export const Bed = mongoose.models.Bed || model("Bed", bedSchema);
export const Room = mongoose.models.Room || model("Room", roomSchema);
export const AdmissionBooking = mongoose.models.AdmissionBooking || model("AdmissionBooking", admissionBookingSchema);
export const Specialization = mongoose.models.Specialization || model("Specialization", specializationSchema);
export const Appointment = mongoose.models.Appointment || model("Appointment", appointmentSchema);
export const ClinicQueue = mongoose.models.ClinicQueue || model("ClinicQueue", clinicQueueSchema);
export const Availability = mongoose.models.Availability || model("Availability", availabilitySchema, "doctoravailabilities");
export const DoctorAvailability = Availability;
export const DoctorSchedule = mongoose.models.DoctorSchedule || model("DoctorSchedule", doctorScheduleSchema);
export const DoctorLeave = mongoose.models.DoctorLeave || model("DoctorLeave", doctorLeaveSchema);
export const HospitalHoliday = mongoose.models.HospitalHoliday || model("HospitalHoliday", hospitalHolidaySchema);
export const Payment = mongoose.models.Payment || model("Payment", paymentSchema);
export const MedicalRecord = mongoose.models.MedicalRecord || model("MedicalRecord", medicalRecordSchema);
export const MedicalAccessLog = mongoose.models.MedicalAccessLog || model("MedicalAccessLog", medicalAccessLogSchema);
export const Notification = mongoose.models.Notification || model("Notification", notificationSchema);
export const Review = mongoose.models.Review || model("Review", reviewSchema);
export const ChatHistory = mongoose.models.ChatHistory || model("ChatHistory", chatHistorySchema);
export const NewsletterSubscription = mongoose.models.NewsletterSubscription || model("NewsletterSubscription", newsletterSubscriptionSchema);
export const FamilyMember = mongoose.models.FamilyMember || model("FamilyMember", familyMemberSchema);
export const EmergencyRequest = mongoose.models.EmergencyRequest || model("EmergencyRequest", emergencyRequestSchema);
export const Ambulance = mongoose.models.Ambulance || model("Ambulance", ambulanceSchema);
export const AuditLog = mongoose.models.AuditLog || model("AuditLog", auditLogSchema);
export const ReceptionistAttendance = mongoose.models.ReceptionistAttendance || model("ReceptionistAttendance", receptionistAttendanceSchema);

const iotDeviceSchema = new Schema({
  deviceId: { type: String, required: true, unique: true, trim: true, maxlength: 80 },
  label: { type: String, trim: true, maxlength: 120 },
  hospitalId: { type: String, trim: true, maxlength: 80 },
  patientCode: { type: String, trim: true, maxlength: 60, index: true },
  patientName: { type: String, trim: true, maxlength: 100 },
  bedNumber: { type: String, trim: true, maxlength: 40 },
  ward: { type: String, trim: true, maxlength: 80 },
  sensors: { type: [String], default: ["MAX30102", "DS18B20", "AD8232"] },
  status: { type: String, enum: ["online", "offline", "degraded"], default: "online", index: true },
  dataSource: { type: String, enum: ["esp32_mqtt", "simulated"], default: "simulated" },
  thresholds: {
    heartRateMin: { type: Number, default: 50, min: 30, max: 120 },
    heartRateMax: { type: Number, default: 120, min: 80, max: 220 },
    spo2Min: { type: Number, default: 92, min: 70, max: 99 },
    temperatureMax: { type: Number, default: 38.0, min: 36.0, max: 42.0 },
  },
  firmwareVersion: { type: String, trim: true, maxlength: 40 },
  lastSeenAt: { type: Date, default: Date.now, index: true },
}, options);

const vitalReadingSchema = new Schema({
  deviceId: { type: String, required: true, index: true, maxlength: 80 },
  patientCode: { type: String, required: true, index: true, maxlength: 60 },
  bedNumber: { type: String, trim: true, maxlength: 40 },
  heartRate: { type: Number, min: 20, max: 260 },
  spo2: { type: Number, min: 40, max: 100 },
  temperature: { type: Number, min: 30, max: 45 },
  ecgWaveform: { type: [Number], default: [] },
  dataSource: { type: String, enum: ["esp32_mqtt", "simulated"], required: true, default: "simulated" },
  recordedAt: { type: Date, default: Date.now, index: true },
}, options);
vitalReadingSchema.index({ deviceId: 1, recordedAt: -1 });

const vitalAlertSchema = new Schema({
  alertId: { type: String, required: true, unique: true },
  deviceId: { type: String, required: true, index: true },
  patientCode: { type: String, required: true, index: true },
  severity: { type: String, enum: ["warning", "critical"], required: true },
  metric: { type: String, enum: ["heartRate", "spo2", "temperature", "connectivity"], required: true },
  value: { type: Number },
  threshold: { type: Number },
  message: { type: String, required: true, maxlength: 400 },
  dataSource: { type: String, enum: ["esp32_mqtt", "simulated"], default: "simulated" },
  status: { type: String, enum: ["active", "acknowledged", "resolved"], default: "active", index: true },
  acknowledgedBy: { type: String, trim: true, maxlength: 120 },
  acknowledgedAt: { type: Date },
  resolvedBy: { type: String, trim: true, maxlength: 120 },
  resolvedAt: { type: Date },
  resolutionNote: { type: String, trim: true, maxlength: 500 },
}, options);

const smartBedTelemetrySchema = new Schema({
  bedNumber: { type: String, required: true, unique: true, trim: true, uppercase: true, maxlength: 40 },
  ward: { type: String, required: true, trim: true, maxlength: 80 },
  bedType: { type: String, enum: ["general", "icu", "emergency", "maternity", "pediatric"], default: "general" },
  occupied: { type: Boolean, default: false, index: true },
  sensorId: { type: String, trim: true, maxlength: 80 },
  patientCode: { type: String, trim: true, maxlength: 60 },
  dataSource: { type: String, enum: ["esp32_mqtt", "simulated", "manual"], default: "simulated" },
  lastChangedAt: { type: Date, default: Date.now },
}, options);

const consultationDraftSchema = new Schema({
  draftId: { type: String, required: true, unique: true },
  doctorUserId: { type: String, required: true, index: true },
  doctorName: { type: String, trim: true, maxlength: 120 },
  patientCode: { type: String, required: true, index: true, maxlength: 60 },
  patientName: { type: String, trim: true, maxlength: 120 },
  appointmentId: { type: String, trim: true, maxlength: 80 },
  consentObtained: { type: Boolean, required: true },
  consentTimestamp: { type: Date, required: true },
  retentionHours: { type: Number, default: 24, min: 1, max: 168 },
  recordingExpiresAt: { type: Date, required: true },
  audioPurgedAt: { type: Date, default: null },
  transcriptEncrypted: { type: String, default: "" },
  symptoms: { type: [String], default: [] },
  clinicalNoteDraft: { type: String, maxlength: 8000 },
  diagnosisDraft: { type: String, maxlength: 1000 },
  prescriptionDraft: [{
    medicine: { type: String, maxlength: 160 },
    dosage: { type: String, maxlength: 80 },
    frequency: { type: String, maxlength: 80 },
    duration: { type: String, maxlength: 80 },
  }],
  labRequests: { type: [String], default: [] },
  followUpRecommendation: { type: String, maxlength: 500 },
  aiProvider: { type: String, trim: true, maxlength: 60 },
  reviewStatus: { type: String, enum: ["draft", "approved", "discarded"], default: "draft", index: true },
  approvedBy: { type: String, trim: true, maxlength: 120 },
  approvedAt: { type: Date },
}, options);

const labReportAnalysisSchema = new Schema({
  analysisId: { type: String, required: true, unique: true },
  patientCode: { type: String, required: true, index: true, maxlength: 60 },
  uploadedBy: { type: String, required: true, maxlength: 120 },
  reportTitle: { type: String, required: true, maxlength: 200 },
  extractedMetrics: [{
    testName: String,
    value: Number,
    unit: String,
    referenceRange: String,
    status: { type: String, enum: ["normal", "low", "high", "critical"] },
    explanation: String,
  }],
  plainLanguageSummary: { type: String, maxlength: 4000 },
  outOfRangeCount: { type: Number, default: 0 },
  disclaimer: { type: String, required: true, maxlength: 400 },
  analyzedBy: { type: String, trim: true, maxlength: 60 },
}, options);

const guestBookingSchema = new Schema({
  patientCode: { type: String, required: true, unique: true, index: true },
  fullName: { type: String, required: true, trim: true, maxlength: 100 },
  phone: { type: String, required: true, trim: true, maxlength: 30 },
  email: { type: String, trim: true, lowercase: true, maxlength: 254 },
  age: { type: Number, min: 1, max: 120 },
  doctorId: { type: String, required: true, maxlength: 80 },
  doctorName: { type: String, trim: true, maxlength: 120 },
  hospitalName: { type: String, trim: true, maxlength: 160 },
  date: { type: String, required: true, maxlength: 20 },
  slot: { type: String, required: true, maxlength: 20 },
  reasonForVisit: { type: String, trim: true, maxlength: 1000 },
  queueToken: { type: Number, required: true, min: 1 },
  estimatedWaitMinutes: { type: Number, default: 15, min: 0 },
  status: { type: String, enum: ["confirmed", "checked-in", "in-consultation", "completed", "delayed"], default: "confirmed", index: true },
  qrToken: { type: String, required: true },
  checkedInAt: { type: Date },
  verifiedAt: { type: Date, required: true },
}, options);

const guestOtpSessionSchema = new Schema({
  phoneIdentity: { type: String, required: true, index: true },
  otpHash: { type: String, required: true },
  attempts: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true },
  verified: { type: Boolean, default: false },
  verificationToken: { type: String },
}, options);

const phiAuditLogSchema = new Schema({
  actorId: { type: String, required: true, index: true },
  actorRole: { type: String, required: true },
  action: { type: String, required: true, maxlength: 100 },
  resourceType: { type: String, required: true, maxlength: 80 },
  resourceId: { type: String, maxlength: 120 },
  patientCode: { type: String, maxlength: 60 },
  details: { type: Schema.Types.Mixed, default: {} },
}, options);

export const IotDevice = mongoose.models.IotDevice || model("IotDevice", iotDeviceSchema);
export const VitalReading = mongoose.models.VitalReading || model("VitalReading", vitalReadingSchema);
export const VitalAlert = mongoose.models.VitalAlert || model("VitalAlert", vitalAlertSchema);
export const SmartBedTelemetry = mongoose.models.SmartBedTelemetry || model("SmartBedTelemetry", smartBedTelemetrySchema);
export const ConsultationDraft = mongoose.models.ConsultationDraft || model("ConsultationDraft", consultationDraftSchema);
export const LabReportAnalysis = mongoose.models.LabReportAnalysis || model("LabReportAnalysis", labReportAnalysisSchema);
export const GuestBooking = mongoose.models.GuestBooking || model("GuestBooking", guestBookingSchema);
export const GuestOtpSession = mongoose.models.GuestOtpSession || model("GuestOtpSession", guestOtpSessionSchema);
export const PhiAuditLog = mongoose.models.PhiAuditLog || model("PhiAuditLog", phiAuditLogSchema);

const NURSE_AVAILABILITY_STATUSES = ["available", "busy", "off-duty"];
const NURSE_REQUEST_TYPES = [
  "General Assistance",
  "Check Patient Vitals",
  "Injection Assistance",
  "Dressing Assistance",
  "Emergency Assistance",
];
const NURSE_REQUEST_STATUSES = ["pending", "accepted", "completed", "cancelled"];

const nurseSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  hospital: { type: Schema.Types.ObjectId, ref: "Hospital", default: null, index: true },
  department: { type: Schema.Types.ObjectId, ref: "Department", default: null },
  ward: { type: String, trim: true, maxlength: 80, default: "General Ward" },
  shift: { type: String, trim: true, maxlength: 60, default: "Day Shift" },
  availabilityStatus: { type: String, enum: NURSE_AVAILABILITY_STATUSES, default: "available", index: true },
  phone: { type: String, trim: true, maxlength: 30 },
  isActive: { type: Boolean, default: true, index: true },
}, options);
nurseSchema.index({ hospital: 1, availabilityStatus: 1, isActive: 1 });

const patientMedicalRecordSchema = new Schema({
  patient: { type: Schema.Types.ObjectId, ref: "Patient", required: true, index: true },
  patientCode: { type: String, trim: true, uppercase: true, maxlength: 40, index: true },
  doctor: { type: Schema.Types.ObjectId, ref: "Doctor", required: true, index: true },
  appointment: { type: Schema.Types.ObjectId, ref: "Appointment", default: null },
  chiefComplaint: { type: String, trim: true, maxlength: 500, default: "" },
  symptoms: { type: [String], default: [] },
  allergies: { type: [String], default: [] },
  medicalHistoryEncrypted: { type: String, maxlength: 8000, select: false, default: "" },
  vitalsSnapshot: {
    heartRate: { type: Number, min: 20, max: 260 },
    spo2: { type: Number, min: 40, max: 100 },
    temperature: { type: Number, min: 30, max: 45 },
    bloodPressure: { type: String, trim: true, maxlength: 30 },
    recordedAt: { type: Date },
  },
  diagnosis: { type: String, trim: true, maxlength: 500, default: "" },
  prescriptions: [{
    medicine: { type: String, trim: true, maxlength: 160 },
    dosage: { type: String, trim: true, maxlength: 80 },
    frequency: { type: String, trim: true, maxlength: 80 },
    duration: { type: String, trim: true, maxlength: 80 },
    instructions: { type: String, trim: true, maxlength: 400 },
  }],
  labReports: [{
    title: { type: String, trim: true, maxlength: 160 },
    summary: { type: String, trim: true, maxlength: 1000 },
    status: { type: String, trim: true, maxlength: 40 },
    reportedAt: { type: Date, default: Date.now },
  }],
  consultationNotesEncrypted: { type: String, maxlength: 12000, select: false, default: "" },
  recordedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  updatedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
}, options);
patientMedicalRecordSchema.index({ patient: 1, createdAt: -1 });

const nurseRequestSchema = new Schema({
  hospital: { type: Schema.Types.ObjectId, ref: "Hospital", default: null, index: true },
  department: { type: Schema.Types.ObjectId, ref: "Department", default: null },
  doctor: { type: Schema.Types.ObjectId, ref: "Doctor", required: true, index: true },
  doctorUser: { type: Schema.Types.ObjectId, ref: "User", required: true },
  doctorName: { type: String, required: true, trim: true, maxlength: 120 },
  patient: { type: Schema.Types.ObjectId, ref: "Patient", default: null, index: true },
  patientCode: { type: String, required: true, trim: true, uppercase: true, maxlength: 60, index: true },
  patientName: { type: String, trim: true, maxlength: 120, default: "Patient" },
  appointment: { type: Schema.Types.ObjectId, ref: "Appointment", default: null },
  roomNumber: { type: String, required: true, trim: true, maxlength: 40 },
  requestType: { type: String, enum: NURSE_REQUEST_TYPES, required: true },
  priority: { type: String, enum: ["normal", "urgent", "emergency"], default: "normal", index: true },
  notes: { type: String, trim: true, maxlength: 500, default: "" },
  status: { type: String, enum: NURSE_REQUEST_STATUSES, default: "pending", index: true },
  activeRequestKey: { type: String, unique: true, sparse: true },
  acceptedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  acceptedByName: { type: String, trim: true, maxlength: 120, default: "" },
  acceptedAt: { type: Date, default: null },
  completedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  completedByName: { type: String, trim: true, maxlength: 120, default: "" },
  completedAt: { type: Date, default: null },
  completionNote: { type: String, trim: true, maxlength: 400, default: "" },
  escalated: { type: Boolean, default: false, index: true },
  escalatedAt: { type: Date, default: null },
  escalatedTo: [{ type: Schema.Types.ObjectId, ref: "User" }],
}, options);
nurseRequestSchema.index({ hospital: 1, status: 1, priority: -1, createdAt: -1 });
nurseRequestSchema.index({ doctor: 1, createdAt: -1 });

export const Nurse = mongoose.models.Nurse || model("Nurse", nurseSchema);
export const PatientMedicalRecord = mongoose.models.PatientMedicalRecord || model("PatientMedicalRecord", patientMedicalRecordSchema);
export const NurseRequest = mongoose.models.NurseRequest || model("NurseRequest", nurseRequestSchema);
export { NURSE_REQUEST_TYPES, NURSE_AVAILABILITY_STATUSES, NURSE_REQUEST_STATUSES };


