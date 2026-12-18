import assert from "node:assert/strict";
import test from "node:test";
import bcrypt from "bcryptjs";
import express from "express";
import jwt from "jsonwebtoken";
import {
  AuditLog,
  Department,
  Doctor,
  DoctorAvailability,
  Hospital,
  Nurse,
  Patient,
  Specialization,
  User,
} from "../src/models/index.js";
import { errorHandler } from "../src/middleware/index.js";
import { canAccessAdminRoute } from "../src/helpers/role-access.js";
import { getAdminRoutePermission } from "../src/constants/permissions.js";
import {
  RAICHUR_DOCTORS,
  RAICHUR_HOSPITALS,
  RAICHUR_NURSES,
  RAICHUR_PATIENTS,
  RAICHUR_RECEPTIONISTS,
  seedRaichurSampleNetwork,
} from "../src/services/raichur-seed.js";

const originalJwtSecret = process.env.JWT_SECRET;
const originalIngestKey = process.env.IOT_INGEST_KEY;
process.env.JWT_SECRET = "iot-and-seed-test-secret-value-123456";
process.env.IOT_INGEST_KEY = "esp32-test-device-ingest-key";

const [{ default: iotRouter }] = await Promise.all([
  import("../src/routes/iot.js"),
]);

test.after(() => {
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalJwtSecret;
  if (originalIngestKey === undefined) delete process.env.IOT_INGEST_KEY;
  else process.env.IOT_INGEST_KEY = originalIngestKey;
});

function makeToken(user) {
  return jwt.sign({ sub: user._id, role: user.role, tokenVersion: 0 }, process.env.JWT_SECRET, { expiresIn: "1h" });
}

test("GET /api/iot/dashboard rejects unauthenticated visitors and patients, and allows clinical staff", async (context) => {
  const users = [
    { _id: "507f1f77bcf86cd799439201", name: "Patient One", role: "patient", isActive: true, tokenVersion: 0 },
    { _id: "507f1f77bcf86cd799439202", name: "Dr. One", role: "doctor", isActive: true, tokenVersion: 0 },
    { _id: "507f1f77bcf86cd799439203", name: "Nurse One", role: "nurse", isActive: true, tokenVersion: 0 },
  ];
  context.mock.method(User, "findById", (id) => ({
    select: async () => users.find((u) => u._id === id.toString()) || null,
  }));
  context.mock.method(Patient, "findOne", async () => null);

  const app = express();
  app.use(express.json());
  app.use("/api/iot", iotRouter);
  app.use(errorHandler);

  const server = await new Promise((resolve) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });
  context.after(() => new Promise((resolve) => server.close(resolve)));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const anon = await fetch(`${baseUrl}/api/iot/dashboard`);
  assert.equal(anon.status, 401);

  const patient = await fetch(`${baseUrl}/api/iot/dashboard`, {
    headers: { Authorization: `Bearer ${makeToken(users[0])}` },
  });
  assert.equal(patient.status, 403);

  const doctor = await fetch(`${baseUrl}/api/iot/dashboard`, {
    headers: { Authorization: `Bearer ${makeToken(users[1])}` },
  });
  assert.equal(doctor.status, 200);
  const doctorBody = await doctor.json();
  assert.ok(Array.isArray(doctorBody.devices));

  const missingUserToken = makeToken({ _id: "507f1f77bcf86cd799439299", role: "doctor" });
  const staleTelemetry = await fetch(`${baseUrl}/api/iot/telemetry`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${missingUserToken}` },
    body: JSON.stringify({ deviceId: "ESP32-X", heartRate: 80 }),
  });
  assert.equal(staleTelemetry.status, 401);

  const badKeyTelemetry = await fetch(`${baseUrl}/api/iot/telemetry`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-iot-device-key": "wrong-key" },
    body: JSON.stringify({ deviceId: "ESP32-X", heartRate: 80 }),
  });
  assert.equal(badKeyTelemetry.status, 401);

  const goodKeyTelemetry = await fetch(`${baseUrl}/api/iot/telemetry`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-iot-device-key": process.env.IOT_INGEST_KEY },
    body: JSON.stringify({ deviceId: "ESP32-AUTH-OK", patientCode: "MB-P-1111", heartRate: 78, spo2: 98, temperature: 36.8 }),
  });
  assert.equal(goodKeyTelemetry.status, 202);
});

test("Raichur sample catalog has expected counts and unique emails and phone numbers", () => {
  assert.equal(RAICHUR_HOSPITALS.length, 3);
  assert.ok(RAICHUR_HOSPITALS.some((h) => h.name.includes("Navodaya") && h.address.city === "Raichur"));
  assert.equal(RAICHUR_DOCTORS.length, 10);
  assert.equal(RAICHUR_PATIENTS.length, 10);
  assert.equal(RAICHUR_NURSES.length, 6);
  assert.equal(RAICHUR_RECEPTIONISTS.length, 3);

  const allAccounts = [...RAICHUR_DOCTORS, ...RAICHUR_PATIENTS, ...RAICHUR_NURSES, ...RAICHUR_RECEPTIONISTS];
  const emails = new Set(allAccounts.map((a) => a.email.toLowerCase()));
  const phones = new Set(allAccounts.map((a) => a.phone.replace(/\D/g, "")));
  assert.equal(emails.size, allAccounts.length);
  assert.equal(phones.size, allAccounts.length);
});

test("POST /seed-sample-network is restricted to platform administrators only", () => {
  assert.equal(getAdminRoutePermission("POST", "/seed-sample-network"), "settings.create");
  assert.equal(canAccessAdminRoute({ role: "super_admin" }, "POST", "/seed-sample-network"), true);
  assert.equal(canAccessAdminRoute({ role: "hospital_admin" }, "POST", "/seed-sample-network"), false);
  assert.equal(canAccessAdminRoute({ role: "nurse" }, "POST", "/seed-sample-network"), false);
  assert.equal(canAccessAdminRoute({ role: "receptionist" }, "POST", "/seed-sample-network"), false);
  assert.equal(canAccessAdminRoute({ role: "doctor" }, "POST", "/seed-sample-network"), false);
  assert.equal(canAccessAdminRoute({ role: "patient" }, "POST", "/seed-sample-network"), false);
});

test("seedRaichurSampleNetwork rejects weak passwords, creates records with hashed passwords, and is idempotent", async (context) => {
  await assert.rejects(() => seedRaichurSampleNetwork({ initialPassword: "weak" }), /at least 12 characters/);

  const store = {
    hospitals: [],
    departments: [],
    specializations: [],
    users: [],
    doctors: [],
    nurses: [],
    patients: [],
    availability: new Set(),
  };
  let seq = 1;
  const nextId = () => `507f1f77bcf86cd79944${String(seq++).padStart(4, "0")}`;

  context.mock.method(Hospital, "findOne", async (filter) => store.hospitals.find((h) => h.registrationNumber === filter.registrationNumber) || null);
  context.mock.method(Hospital, "create", async (doc) => {
    const created = { _id: nextId(), ...doc };
    store.hospitals.push(created);
    return created;
  });
  context.mock.method(Department, "findOneAndUpdate", async (filter, update) => {
    let found = store.departments.find((d) => d.hospital === filter.hospital && d.name === filter.name);
    if (!found) {
      found = { _id: nextId(), ...update.$setOnInsert };
      store.departments.push(found);
    }
    return found;
  });
  context.mock.method(Specialization, "findOneAndUpdate", async (filter, update) => {
    let found = store.specializations.find((s) => s.name === filter.name);
    if (!found) {
      found = { _id: nextId(), ...update.$setOnInsert };
      store.specializations.push(found);
    }
    return found;
  });
  context.mock.method(User, "findOne", async (filter) => store.users.find((u) => u.email === filter.email) || null);
  context.mock.method(User, "create", async (doc) => {
    const created = { _id: nextId(), ...doc };
    store.users.push(created);
    return created;
  });
  context.mock.method(Doctor, "findOne", async (filter) => {
    const conds = filter.$or || [filter];
    return store.doctors.find((d) => conds.some((c) => (c.user && d.user === c.user) || (c.licenseNumber && d.licenseNumber === c.licenseNumber))) || null;
  });
  context.mock.method(Doctor, "create", async (doc) => {
    const created = { _id: nextId(), ...doc };
    store.doctors.push(created);
    return created;
  });
  context.mock.method(DoctorAvailability, "updateOne", async (filter) => {
    store.availability.add(`${filter.doctor}:${filter.date.toISOString()}`);
    return { upsertedCount: 1 };
  });
  context.mock.method(Nurse, "findOne", async (filter) => store.nurses.find((n) => n.user === filter.user) || null);
  context.mock.method(Nurse, "create", async (doc) => {
    const created = { _id: nextId(), ...doc };
    store.nurses.push(created);
    return created;
  });
  context.mock.method(Patient, "findOne", async (filter) => store.patients.find((p) => p.user === filter.user) || null);
  context.mock.method(Patient, "create", async (doc) => {
    const created = { _id: nextId(), ...doc };
    store.patients.push(created);
    return created;
  });
  context.mock.method(AuditLog, "create", async (doc) => doc);

  const firstPassword = "Raichur-Sample-Pass!2026";
  const firstRun = await seedRaichurSampleNetwork({ initialPassword: firstPassword, availabilityDays: 3, bcryptRounds: 4 });
  assert.equal(firstRun.summary.hospitals.created, 3);
  assert.equal(firstRun.summary.doctors.created, 10);
  assert.equal(firstRun.summary.nurses.created, 6);
  assert.equal(firstRun.summary.receptionists.created, 3);
  assert.equal(firstRun.summary.patients.created, 10);
  assert.equal(store.users.length, 29);
  assert.equal(store.doctors.length, 10);
  assert.equal(store.nurses.length, 6);
  assert.equal(store.patients.length, 10);

  const sampleDoctorUser = store.users.find((u) => u.email === "dr.rajeshwari@navodaya.medibook.example");
  assert.notEqual(sampleDoctorUser.passwordHash, firstPassword);
  assert.equal(await bcrypt.compare(firstPassword, sampleDoctorUser.passwordHash), true);
  const samplePatientUser = store.users.find((u) => u.email === "patient01@medibook.example");
  assert.notEqual(sampleDoctorUser.passwordHash, samplePatientUser.passwordHash);

  const secondRun = await seedRaichurSampleNetwork({ initialPassword: "Different-Pass!2026", availabilityDays: 3, bcryptRounds: 4 });
  assert.equal(secondRun.summary.hospitals.created, 0);
  assert.equal(secondRun.summary.hospitals.existing, 3);
  assert.equal(secondRun.summary.doctors.created, 0);
  assert.equal(secondRun.summary.doctors.existing, 10);
  assert.equal(secondRun.summary.nurses.created, 0);
  assert.equal(secondRun.summary.nurses.existing, 6);
  assert.equal(secondRun.summary.receptionists.created, 0);
  assert.equal(secondRun.summary.receptionists.existing, 3);
  assert.equal(secondRun.summary.patients.created, 0);
  assert.equal(secondRun.summary.patients.existing, 10);
  assert.equal(await bcrypt.compare(firstPassword, sampleDoctorUser.passwordHash), true);
});
