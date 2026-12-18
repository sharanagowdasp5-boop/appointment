import test from "node:test";
import assert from "node:assert/strict";
import {
  Appointment,
  Availability,
  AuditLog,
  Bed,
  ChatHistory,
  ClinicQueue,
  Department,
  Doctor,
  Hospital,
  MedicalAccessLog,
  MedicalRecord,
  Notification,
  NewsletterSubscription,
  Patient,
  Payment,
  ReceptionistAttendance,
  RolePermissionPolicy,
  Review,
  Specialization,
  User,
} from "../src/models/index.js";
import { isAccountAllowedForPortal } from "../src/controllers/auth.js";
import { loginSchema, registrationSchema } from "../src/validators/auth.js";

test("all required MediBook collections have Mongoose models", () => {
  assert.deepEqual(
    [User, RolePermissionPolicy, Patient, Doctor, Hospital, Department, Bed, Specialization, Appointment, ClinicQueue, Availability, Payment, MedicalRecord, MedicalAccessLog, Notification, Review, ChatHistory, NewsletterSubscription, ReceptionistAttendance].map((item) => item.modelName),
    ["User", "RolePermissionPolicy", "Patient", "Doctor", "Hospital", "Department", "Bed", "Specialization", "Appointment", "ClinicQueue", "Availability", "Payment", "MedicalRecord", "MedicalAccessLog", "Notification", "Review", "ChatHistory", "NewsletterSubscription", "ReceptionistAttendance"],
  );
});

test("bed numbers are unique within each hospital and bed statuses are constrained", () => {
  const index = Bed.schema.indexes().find(([keys]) => keys.hospital === 1 && keys.bedNumber === 1);
  assert.ok(index, "hospital/bed-number index should exist");
  assert.equal(index[1].unique, true);
  assert.deepEqual(Bed.schema.path("status").enumValues, ["available", "occupied", "reserved", "cleaning", "maintenance", "blocked"]);
});

test("active appointment slots have a unique sparse database index", () => {
  const index = Appointment.schema.indexes().find(([keys]) => keys.activeSlotKey === 1);
  assert.ok(index, "appointment active-slot index should exist");
  assert.equal(index[1].unique, true);
  assert.equal(index[1].sparse, true);
});

test("doctor availability is unique per doctor and calendar date", () => {
  const index = Availability.schema.indexes().find(([keys]) => keys.doctor === 1 && keys.date === 1);
  assert.ok(index, "doctor/date availability index should exist");
  assert.equal(index[1].unique, true);
  assert.equal(Availability.collection.collectionName, "doctoravailabilities");
});

test("clinic queues persist daily tokens and appointments enforce token uniqueness per doctor and date", () => {
  const queueIndex = ClinicQueue.schema.indexes().find(([keys]) => keys.doctor === 1 && keys.date === 1);
  assert.ok(queueIndex, "clinic queue doctor/date index should exist");
  assert.equal(queueIndex[1].unique, true);
  const tokenIndex = Appointment.schema.indexes().find(([keys]) => keys.doctor === 1 && keys.date === 1 && keys.queueToken === 1);
  assert.ok(tokenIndex, "appointment queue token index should exist");
  assert.equal(tokenIndex[1].unique, true);
  assert.equal(Appointment.schema.path("queueToken").options.min, 1);
  assert.equal(Doctor.schema.path("averageConsultationMinutes").options.default, 15);
});

test("doctor licenses and specialization names are unique", () => {
  const licenseIndex = Doctor.schema.indexes().find(([keys]) => keys.licenseNumber === 1);
  assert.ok(licenseIndex, "doctor license index should exist");
  assert.equal(licenseIndex[1].unique, true);
  assert.equal(licenseIndex[1].sparse, true);
  assert.equal(Specialization.schema.path("name").options.unique, true);
});

test("departments support codes and images while enforcing hospital-scoped code uniqueness", () => {
  assert.ok(Department.schema.path("departmentCode"));
  assert.ok(Department.schema.path("image"));
  const nameIndex = Department.schema.indexes().find(([keys]) => keys.hospital === 1 && keys.normalizedName === 1);
  assert.ok(nameIndex, "hospital/normalized-name index should exist");
  assert.equal(nameIndex[1].unique, true);
  assert.deepEqual(nameIndex[1].partialFilterExpression, { normalizedName: { $type: "string" } });
  const codeIndex = Department.schema.indexes().find(([keys]) => keys.hospital === 1 && keys.departmentCode === 1);
  assert.ok(codeIndex, "hospital/department-code index should exist");
  assert.equal(codeIndex[1].unique, true);
  assert.deepEqual(codeIndex[1].partialFilterExpression, { departmentCode: { $type: "string" } });
  assert.equal(Department.schema.options.timestamps, true);
});

test("newsletter subscriptions are unique by normalized email", () => {
  assert.equal(NewsletterSubscription.schema.path("email").options.unique, true);
  assert.equal(NewsletterSubscription.schema.path("email").options.lowercase, true);
  assert.equal(NewsletterSubscription.schema.path("consentAt").isRequired, true);
});

test("receptionist attendance stores a validated shift time and sign-in timestamp", () => {
  const valid = new ReceptionistAttendance({
    receptionist: "507f1f77bcf86cd799439041",
    shiftStartTime: "08:30",
    signedInAt: new Date(),
  });
  assert.equal(valid.validateSync(), undefined);
  const invalid = new ReceptionistAttendance({
    receptionist: "507f1f77bcf86cd799439041",
    shiftStartTime: "25:90",
    signedInAt: new Date(),
  });
  assert.ok(invalid.validateSync().errors.shiftStartTime);
  assert.ok(ReceptionistAttendance.schema.indexes().some(([keys]) => keys.receptionist === 1 && keys.createdAt === -1));
});

test("login portal role and receptionist shift time are validated server-side", () => {
  const base = { email: "desk@example.com", password: "password123" };
  assert.equal(loginSchema.safeParse({ ...base, portalRole: "receptionist", shiftStartTime: "09:15" }).success, true);
  assert.equal(loginSchema.safeParse({ ...base, portalRole: "receptionist" }).success, false);
  assert.equal(loginSchema.safeParse({ ...base, portalRole: "doctor", shiftStartTime: "09:15" }).success, false);
  assert.equal(loginSchema.safeParse({ ...base, portalRole: "super_admin" }).success, true);
  assert.equal(loginSchema.safeParse({ ...base, portalRole: "nurse" }).success, true);
  assert.equal(isAccountAllowedForPortal("staff_admin", "hospital_admin"), false);
  assert.equal(isAccountAllowedForPortal("staff_admin", "super_admin"), true);
  assert.equal(isAccountAllowedForPortal("admin", "super_admin"), true);
  assert.equal(isAccountAllowedForPortal("super_admin", "super_admin"), true);
  assert.equal(isAccountAllowedForPortal("super_admin", "hospital_admin"), false);
  assert.equal(isAccountAllowedForPortal("receptionist", "doctor"), false);
});

test("hospital contact details remain private until explicitly verified", () => {
  const hospital = new Hospital({ name: "Community Hospital" });
  assert.equal(hospital.contactDetailsVerified, false);
});

test("password hashes and medical-record content are excluded from default queries", () => {
  assert.equal(User.schema.path("passwordHash").options.select, false);
  assert.equal(User.schema.path("failedLoginAttempts").options.select, false);
  assert.equal(User.schema.path("lockedUntil").options.select, false);
  assert.equal(User.schema.path("phoneIdentity").options.select, false);
  assert.equal(User.schema.path("tokenVersion").options.select, false);
  assert.ok(User.schema.indexes().some(([keys, options]) => keys.phoneIdentity === 1 && options.unique && options.sparse));
  assert.notEqual(AuditLog.schema.path("actor").options.required, true);
  assert.equal(MedicalRecord.schema.path("content").options.select, false);
  assert.ok(MedicalRecord.schema.path("sharedWith"));
  assert.equal(MedicalRecord.schema.path("recordDate").instance, "Date");
  assert.ok(MedicalAccessLog.schema.path("action").enumValues.includes("upload-failed"));
  assert.ok(User.schema.path("role").enumValues.includes("staff_admin"));
  assert.ok(User.schema.path("role").enumValues.includes("nurse"));
  assert.equal(User.schema.path("permissionOverrides").options.select, false);
});

test("user phone identity is normalized before save for unique account checks", async () => {
  const user = new User({
    name: "Phone Identity Test",
    email: "phone-identity@example.test",
    phone: "+1 (555) 0100",
    passwordHash: "hashed-password",
    role: "patient",
  });
  await user.validate();
  assert.equal(user.phoneIdentity, "15550100");
});

test("patient and doctor registration validate role-specific details", () => {
  const credentials = { name: "Alex Morgan", email: "alex@example.com", password: "password123", phone: "+1 555 0100" };
  const patient = { ...credentials, role: "patient", age: 30, gender: "prefer-not-to-say" };
  const doctor = {
    ...credentials,
    role: "doctor",
    speciality: "Cardiology",
    degree: "MBBS, MD",
    experience: "8 years",
    fees: 800,
    licenseNumber: "LIC-2026-01",
  };
  assert.equal(registrationSchema.safeParse(patient).success, true);
  assert.equal(registrationSchema.safeParse(doctor).success, true);
  assert.equal(registrationSchema.safeParse({ ...patient, age: 121 }).success, false);
  assert.equal(registrationSchema.safeParse({ ...doctor, licenseNumber: "" }).success, false);
  assert.equal(registrationSchema.safeParse({ ...patient, role: "admin" }).success, false);
  assert.equal(registrationSchema.safeParse({ ...doctor, role: "receptionist" }).success, false);
  assert.equal(registrationSchema.safeParse({ ...doctor, role: "hospital_admin" }).success, false);
});

test("appointment requests start pending and support doctor rejection", () => {
  assert.equal(new Appointment().status, "pending");
  assert.ok(Appointment.schema.path("status").enumValues.includes("rejected"));
  assert.ok(Appointment.schema.path("status").enumValues.includes("checked-in"));
  assert.ok(Appointment.schema.path("status").enumValues.includes("in-consultation"));
  assert.ok(Appointment.schema.path("status").enumValues.includes("no-show"));
  assert.equal(Appointment.schema.path("cancellationReason").options.maxlength, 500);
  assert.ok(Appointment.schema.path("statusHistory"));
  assert.ok(Appointment.schema.path("followUpOf"));
});

test("patient demographics and doctor license are represented in private profile fields", () => {
  assert.equal(Patient.schema.path("age").options.max, 120);
  assert.ok(Patient.schema.path("address.city"));
  assert.equal(Doctor.schema.path("licenseNumber").options.select, false);
});
