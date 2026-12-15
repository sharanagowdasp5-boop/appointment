import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import { BED_STATUSES, BED_TYPES } from "../constants/bed-management.js";
import { ADMISSION_BED_TYPES, ADMISSION_STATUSES, ROOM_TYPES } from "../constants/admissions.js";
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
  isActive: { type: Boolean, default: true },
  failedLoginAttempts: { type: Number, default: 0, select: false },
  lockedUntil: { type: Date, default: null, select: false },
  lastLoginAt: { type: Date, default: null, select: false },
  tokenVersion: { type: Number, default: 0, select: false },
}, options);
userSchema.index({ phoneIdentity: 1 }, { unique: true, sparse: true });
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
  medicalHistory: { type: String, maxlength: 5000, select: false },
  favoriteDoctors: [{ type: Schema.Types.ObjectId, ref: "Doctor" }],
  favoriteHospitals: [{ type: Schema.Types.ObjectId, ref: "Hospital" }],
}, options);

const hospitalSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  image: { type: String, trim: true },
  images: [{ type: String, trim: true, maxlength: 500 }],
  hospitalType: { type: String, enum: ["general", "multispecialty", "specialty", "clinic", "maternity", "pediatric"], default: "general", index: true },
  ownership: { type: String, enum: ["government", "private"], default: null, index: true },
  facilities: [{ type: String, trim: true, maxlength: 100 }],
  services: [{ type: String, trim: true, maxlength: 100 }],
  address: { line1: String, line2: String, city: String, region: String, postalCode: String, country: String },
  phone: { type: String, trim: true },
  email: { type: String, lowercase: true, trim: true },
  description: { type: String, maxlength: 1000 },
  timeZone: { type: String, default: "Asia/Kolkata", maxlength: 80 },
  workingHours: { type: String, trim: true, maxlength: 200 },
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
    linkedin: { type: String, trim: true, maxlength: 300 },
  },
  contactDetailsVerified: { type: Boolean, default: false },
  isActive: { type: Boolean, default: true },
}, options);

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
  date: { type: Date, required: true, index: true },
  slot: { type: String, required: true, trim: true },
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
  type: { type: String, enum: ["appointment", "payment", "system"], default: "system" },
  title: { type: String, required: true, maxlength: 160 },
  message: { type: String, required: true, maxlength: 500 },
  readAt: Date,
  appointment: { type: Schema.Types.ObjectId, ref: "Appointment" },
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
