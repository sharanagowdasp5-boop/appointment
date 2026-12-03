import test from "node:test";
import assert from "node:assert/strict";
import {
  Appointment,
  ChatHistory,
  Department,
  Doctor,
  DoctorAvailability,
  Hospital,
  MedicalRecord,
  Notification,
  Patient,
  Payment,
  Review,
  User,
} from "../src/models.js";
import { registrationSchema } from "../src/routes/auth.js";

test("all required MediBook collections have Mongoose models", () => {
  assert.deepEqual(
    [User, Patient, Doctor, Hospital, Department, Appointment, DoctorAvailability, Payment, MedicalRecord, Notification, Review, ChatHistory].map((item) => item.modelName),
    ["User", "Patient", "Doctor", "Hospital", "Department", "Appointment", "DoctorAvailability", "Payment", "MedicalRecord", "Notification", "Review", "ChatHistory"],
  );
});

test("active appointment slots have a unique sparse database index", () => {
  const index = Appointment.schema.indexes().find(([keys]) => keys.activeSlotKey === 1);
  assert.ok(index, "appointment active-slot index should exist");
  assert.equal(index[1].unique, true);
  assert.equal(index[1].sparse, true);
});

test("doctor availability is unique per doctor and calendar date", () => {
  const index = DoctorAvailability.schema.indexes().find(([keys]) => keys.doctor === 1 && keys.date === 1);
  assert.ok(index, "doctor/date availability index should exist");
  assert.equal(index[1].unique, true);
});

test("password hashes and medical-record content are excluded from default queries", () => {
  assert.equal(User.schema.path("passwordHash").options.select, false);
  assert.equal(MedicalRecord.schema.path("content").options.select, false);
});

test("public registration accepts only patient accounts", () => {
  const credentials = { name: "Alex Morgan", email: "alex@example.com", password: "password123" };
  assert.equal(registrationSchema.safeParse(credentials).success, true);
  assert.equal(registrationSchema.safeParse({ ...credentials, role: "patient" }).success, true);
  assert.equal(registrationSchema.safeParse({ ...credentials, role: "doctor" }).success, false);
  assert.equal(registrationSchema.safeParse({ ...credentials, role: "admin" }).success, false);
});
