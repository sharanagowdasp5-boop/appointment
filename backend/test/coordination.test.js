import test from "node:test";
import assert from "node:assert/strict";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test_secret_key_for_mediflow_suite_1234567890";

import {
  Appointment,
  AuditLog,
  Doctor,
  DoctorAvailability,
  MedicalAccessLog,
  Notification,
  Nurse,
  NurseRequest,
  Patient,
  PatientMedicalRecord,
  User,
} from "../src/models/index.js";
import {
  acceptNurseRequest,
  assignPatientToDoctor,
  completeNurseRequest,
  createNurseRequest,
  escalateNurseRequest,
  inferDepartmentFromSymptoms,
  saveStructuredPatientRecord,
  verifyDoctorPatientAccess,
} from "../src/services/coordination.js";

test("inferDepartmentFromSymptoms routes symptoms accurately and detects emergencies", () => {
  const departments = [
    { _id: "dept-1", name: "Cardiology", specialties: ["Cardiology", "Heart Care"], description: "Heart and vascular care" },
    { _id: "dept-2", name: "Dermatology", specialties: ["Dermatology"], description: "Skin clinic" },
    { _id: "dept-3", name: "General Medicine", specialties: ["General Medicine"], description: "Primary care" },
  ];

  const cardiac = inferDepartmentFromSymptoms("Severe chest pain and palpitations with shortness of breath", departments);
  assert.equal(cardiac.recommendedDepartment.id, "dept-1");
  assert.equal(cardiac.suggestedPriority, "emergency");

  const skin = inferDepartmentFromSymptoms("Mild rash on forearm", departments);
  assert.equal(skin.recommendedDepartment.id, "dept-2");
  assert.equal(skin.suggestedPriority, "normal");

  const multiSkin = inferDepartmentFromSymptoms("Itchy red rash on forearm", departments);
  assert.equal(multiSkin.recommendedDepartment.id, "dept-2");
  assert.equal(multiSkin.suggestedPriority, "urgent");
});

test("verifyDoctorPatientAccess blocks unassigned doctors and permits assigned doctors", async (t) => {
  const originalPatientFindById = Patient.findById;
  const originalApptExists = Appointment.exists;
  t.after(() => {
    Patient.findById = originalPatientFindById;
    Appointment.exists = originalApptExists;
  });

  const patientDoc = {
    _id: "pat-101",
    assignedDoctor: "doc-assigned",
    user: { name: "Aarav Sharma", email: "aarav@example.com", phone: "9876543210" },
  };
  Patient.findById = () => ({
    select() { return this; },
    populate: async () => patientDoc,
  });
  Appointment.exists = async () => null;

  await assert.rejects(
    () => verifyDoctorPatientAccess({ doctor: { _id: "doc-other" }, patientId: "pat-101" }),
    (err) => err.status === 403 && /Access denied/i.test(err.message),
  );

  const permitted = await verifyDoctorPatientAccess({ doctor: { _id: "doc-assigned" }, patientId: "pat-101" });
  assert.equal(permitted._id, "pat-101");
});

test("saveStructuredPatientRecord encrypts sensitive PHI and records AuditLog + MedicalAccessLog", async (t) => {
  const originalPatientFindById = Patient.findById;
  const originalPatientUpdateOne = Patient.updateOne;
  const originalApptExists = Appointment.exists;
  const originalPmrCreate = PatientMedicalRecord.create;
  const originalAuditCreate = AuditLog.create;
  const originalAccessCreate = MedicalAccessLog.create;

  let storedRecordPayload = null;
  let auditCalls = 0;
  let accessCalls = 0;

  t.after(() => {
    Patient.findById = originalPatientFindById;
    Patient.updateOne = originalPatientUpdateOne;
    Appointment.exists = originalApptExists;
    PatientMedicalRecord.create = originalPmrCreate;
    AuditLog.create = originalAuditCreate;
    MedicalAccessLog.create = originalAccessCreate;
  });

  Patient.findById = () => ({
    select() { return this; },
    populate: async () => ({
      _id: "pat-202",
      patientCode: "MB-P-202",
      assignedDoctor: "doc-1",
      user: { name: "Meera Nair" },
    }),
  });
  Patient.updateOne = async () => ({ acknowledged: true });
  Appointment.exists = async () => ({ _id: "appt-1" });
  PatientMedicalRecord.create = async (payload) => {
    storedRecordPayload = payload;
    return { _id: "pmr-1", ...payload, createdAt: new Date() };
  };
  AuditLog.create = async () => { auditCalls += 1; };
  MedicalAccessLog.create = async () => { accessCalls += 1; };

  const saved = await saveStructuredPatientRecord({
    doctor: { _id: "doc-1", name: "Dr. Rao" },
    user: { _id: "user-doc-1", role: "doctor" },
    patientId: "pat-202",
    payload: {
      chiefComplaint: "Migraine",
      allergies: ["Penicillin"],
      medicalHistory: "Asthma since childhood",
      consultationNotes: "Advised Sumatriptan 50mg PRN",
      diagnosis: "Acute migraine",
    },
  });

  assert.equal(saved.id, "pmr-1");
  assert.ok(storedRecordPayload.medicalHistoryEncrypted.startsWith("mfv1."));
  assert.ok(storedRecordPayload.consultationNotesEncrypted.startsWith("mfv1."));
  assert.equal(auditCalls, 1);
  assert.equal(accessCalls, 1);
});

test("assignPatientToDoctor prevents double booking on duplicate activeSlotKey", async (t) => {
  const originalDocFindOne = Doctor.findOne;
  const originalPatientFindById = Patient.findById;
  const originalApptExists = Appointment.exists;
  const originalAvailFindOne = DoctorAvailability.findOne;

  t.after(() => {
    Doctor.findOne = originalDocFindOne;
    Patient.findById = originalPatientFindById;
    Appointment.exists = originalApptExists;
    DoctorAvailability.findOne = originalAvailFindOne;
  });

  Doctor.findOne = () => ({
    populate: async () => ({
      _id: "doc-1",
      name: "Dr. Kapoor",
      speciality: "Cardiology",
      hospital: { _id: "hosp-1", name: "MediBook City Hospital", timeZone: "Asia/Kolkata" },
      department: "dept-1",
    }),
  });
  Patient.findById = () => ({
    populate: async () => ({
      _id: "pat-1",
      patientCode: "MB-P-1001",
      phone: "9988776655",
      user: { name: "Rohan Verma", email: "rohan@example.com", phone: "9988776655" },
    }),
  });
  Appointment.exists = async () => ({ _id: "existing-appt" });

  await assert.rejects(
    () => assignPatientToDoctor({
      actor: { _id: "rec-1", role: "receptionist", hospital: "hosp-1" },
      patientId: "pat-1",
      doctorId: "doc-1",
      dateStr: "2026-12-20",
      slot: "10:00",
      priority: "normal",
    }),
    (err) => err.status === 409 && /Double booking prevented/i.test(err.message),
  );
});

test("Doctor-Nurse request deduplication, Accept/Complete workflow, and emergency escalation", async (t) => {
  const originalNrExists = NurseRequest.exists;
  const originalNrCreate = NurseRequest.create;
  const originalNrFindById = NurseRequest.findById;
  const originalNrFindOneAndUpdate = NurseRequest.findOneAndUpdate;
  const originalUserFind = User.find;
  const originalNotifInsert = Notification.insertMany;
  const originalNotifCreate = Notification.create;
  const originalAuditCreate = AuditLog.create;
  const originalNurseUpdateOne = Nurse.updateOne;
  const originalPatientFindById = Patient.findById;
  const originalPatientFindOne = Patient.findOne;

  t.after(() => {
    NurseRequest.exists = originalNrExists;
    NurseRequest.create = originalNrCreate;
    NurseRequest.findById = originalNrFindById;
    NurseRequest.findOneAndUpdate = originalNrFindOneAndUpdate;
    User.find = originalUserFind;
    Notification.insertMany = originalNotifInsert;
    Notification.create = originalNotifCreate;
    AuditLog.create = originalAuditCreate;
    Nurse.updateOne = originalNurseUpdateOne;
    Patient.findById = originalPatientFindById;
    Patient.findOne = originalPatientFindOne;
    delete process.env.NURSE_ESCALATION_TIMEOUT_MS;
  });

  process.env.NURSE_ESCALATION_TIMEOUT_MS = "500000";

  Patient.findById = () => ({
    populate: async () => ({ _id: "pat-1", patientCode: "MB-P-1042", user: { name: "Aarav" } }),
  });
  Patient.findOne = () => ({
    populate: async () => ({ _id: "pat-1", patientCode: "MB-P-1042", user: { name: "Aarav" } }),
  });
  User.find = () => ({
    select() { return this; },
    limit() { return this; },
    lean: async () => [{ _id: "nurse-u1" }],
  });
  Notification.insertMany = async () => [];
  Notification.create = async () => ({ _id: "notif-1" });
  AuditLog.create = async () => ({ _id: "audit-1" });
  Nurse.updateOne = async () => ({ acknowledged: true });

  // 1. Duplicate request prevention
  NurseRequest.exists = async () => ({ _id: "existing-nr" });
  await assert.rejects(
    () => createNurseRequest({
      doctor: { _id: "doc-1", name: "Dr. Rao", hospital: "hosp-1" },
      user: { _id: "doc-u1", name: "Dr. Rao" },
      payload: { patientCode: "MB-P-1042", roomNumber: "ICU-101", requestType: "Emergency Assistance", priority: "emergency" },
    }),
    (err) => err.status === 409,
  );

  // 2. Successful creation + Socket.IO broadcast
  const emitted = [];
  const fakeIo = {
    to: (room) => ({ emit: (event, data) => emitted.push({ room, event, data }) }),
  };

  NurseRequest.exists = async () => null;
  const createdDoc = {
    _id: "nr-1",
    hospital: "hosp-1",
    doctor: "doc-1",
    doctorUser: "doc-u1",
    doctorName: "Dr. Rao",
    patientCode: "MB-P-1042",
    patientName: "Aarav",
    roomNumber: "ICU-101",
    requestType: "Emergency Assistance",
    priority: "emergency",
    status: "pending",
    escalated: false,
    createdAt: new Date(),
  };
  NurseRequest.create = async () => createdDoc;

  const created = await createNurseRequest({
    doctor: { _id: "doc-1", name: "Dr. Rao", hospital: "hosp-1" },
    user: { _id: "doc-u1", name: "Dr. Rao" },
    payload: { patientCode: "MB-P-1042", roomNumber: "ICU-101", requestType: "Emergency Assistance", priority: "normal" },
    io: fakeIo,
  });
  assert.equal(created.priority, "emergency");
  assert.ok(emitted.some((e) => e.event === "nurse:request:created" && e.room === "hospital:hosp-1:nurses"));

  // 3. Emergency Escalation when still pending
  NurseRequest.findById = async () => createdDoc;
  NurseRequest.findOneAndUpdate = async () => ({ ...createdDoc, escalated: true, escalatedAt: new Date() });
  const escalated = await escalateNurseRequest("nr-1", fakeIo);
  assert.equal(escalated.escalated, true);
  assert.ok(emitted.some((e) => e.event === "nurse:request:escalated" && e.room === "hospital:hosp-1:escalation"));

  // 4. Nurse Accept & Complete
  NurseRequest.findById = async () => ({ ...createdDoc, status: "pending" });
  NurseRequest.findOneAndUpdate = async () => ({
    ...createdDoc,
    status: "accepted",
    acceptedByName: "Nurse Priya",
    acceptedAt: new Date(),
  });
  const accepted = await acceptNurseRequest({
    requestId: "nr-1",
    user: { _id: "nurse-u1", name: "Nurse Priya", role: "nurse", hospital: "hosp-1" },
    io: fakeIo,
  });
  assert.equal(accepted.status, "accepted");

  NurseRequest.findById = async () => ({ ...createdDoc, status: "accepted", acceptedBy: "nurse-u1" });
  NurseRequest.findOneAndUpdate = async () => ({
    ...createdDoc,
    status: "completed",
    completedByName: "Nurse Priya",
    completedAt: new Date(),
  });
  const completed = await completeNurseRequest({
    requestId: "nr-1",
    user: { _id: "nurse-u1", name: "Nurse Priya", role: "nurse", hospital: "hosp-1" },
    completionNote: "Vitals stabilized.",
    io: fakeIo,
  });
  assert.equal(completed.status, "completed");
});
