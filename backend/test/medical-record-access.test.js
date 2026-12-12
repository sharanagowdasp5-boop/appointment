import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { v2 as cloudinary } from "cloudinary";
import {
  Appointment,
  Doctor,
  MedicalAccessLog,
  MedicalRecord,
  Patient,
  User,
} from "../src/models/index.js";
import { errorHandler } from "../src/middleware/index.js";
import appointmentsRouter from "../src/routes/appointments.js";
import medicalRecordsRouter from "../src/routes/records.js";
import { adminRouter } from "../src/routes/management.js";

function restoreEnvironment(context, keys) {
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  context.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

async function startServer(app, path) {
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  return {
    server,
    url: `http://127.0.0.1:${server.address().port}${path}`,
  };
}

function queryResult(value) {
  const query = {
    select() { return query; },
    sort() { return query; },
    limit() { return query; },
    populate() { return query; },
    then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
  };
  return query;
}

function testApp(router, path) {
  const app = express();
  app.use(express.json());
  app.use(path, router);
  app.use(errorHandler);
  return app;
}

test("clinical history is returned to the assigned doctor but excluded from admin appointment details", async (context) => {
  restoreEnvironment(context, ["JWT_SECRET"]);
  process.env.JWT_SECRET = "medical-history-role-scope-test";
  const adminUserId = "507f1f77bcf86cd799439091";
  const doctorUserId = "507f1f77bcf86cd799439092";
  const doctorId = "507f1f77bcf86cd799439093";
  const patientId = "507f1f77bcf86cd799439094";
  const appointmentId = "507f1f77bcf86cd799439095";
  const accessEvents = [];
  const appointment = { _id: appointmentId, patient: patientId, doctor: doctorId, status: "confirmed" };
  const patient = {
    _id: patientId,
    user: { name: "Patient Name", email: "patient@example.test", phone: "555-0101" },
    medicalHistory: "Confidential patient-reported history",
  };
  context.mock.method(User, "findById", async (id) => ({
    _id: id,
    role: id === adminUserId ? "admin" : "doctor",
    isActive: true,
  }));
  context.mock.method(Doctor, "findOne", async () => ({ _id: doctorId, approvalStatus: "approved" }));
  context.mock.method(Appointment, "findOne", () => ({
    select() { return this; },
    populate: async () => appointment,
  }));
  context.mock.method(Appointment, "find", () => ({
    sort() { return this; },
    limit() { return this; },
    select: async () => [],
  }));
  context.mock.method(Patient, "findById", () => ({
    select() { return this; },
    populate: async () => patient,
  }));
  context.mock.method(MedicalAccessLog, "create", async (entry) => { accessEvents.push(entry); return entry; });
  const { server, url } = await startServer(testApp(appointmentsRouter, "/api/appointments"), "/api/appointments");
  try {
    const adminToken = jwt.sign({ sub: adminUserId }, process.env.JWT_SECRET);
    const adminResponse = await fetch(`${url}/${appointmentId}/details`, { headers: { authorization: `Bearer ${adminToken}` } });
    assert.equal(adminResponse.status, 200);
    const adminBody = await adminResponse.json();
    assert.equal("medicalHistory" in adminBody.patient, false);
    assert.equal(accessEvents.length, 0);

    const doctorToken = jwt.sign({ sub: doctorUserId }, process.env.JWT_SECRET);
    const doctorResponse = await fetch(`${url}/${appointmentId}/details`, { headers: { authorization: `Bearer ${doctorToken}` } });
    assert.equal(doctorResponse.status, 200);
    const doctorBody = await doctorResponse.json();
    assert.equal(doctorBody.patient.medicalHistory, "Confidential patient-reported history");
    assert.equal(accessEvents.length, 1);
    assert.equal(accessEvents[0].patient, patientId);
    assert.equal(accessEvents[0].action, "viewed");
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("administrators cannot query decrypted patient record contents", async (context) => {
  restoreEnvironment(context, ["JWT_SECRET"]);
  process.env.JWT_SECRET = "medical-record-admin-denial-test";
  context.mock.method(User, "findById", async (id) => ({ _id: id, role: "admin", isActive: true }));
  const findRecords = context.mock.method(MedicalRecord, "find", async () => []);
  const { server, url } = await startServer(testApp(medicalRecordsRouter, "/api/medical-records"), "/api/medical-records");
  try {
    const token = jwt.sign({ sub: "507f1f77bcf86cd799439031" }, process.env.JWT_SECRET);
    const response = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
    assert.equal(response.status, 403);
    assert.equal(findRecords.mock.callCount(), 0);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("administrators cannot create clinical records for completed appointments", async (context) => {
  restoreEnvironment(context, ["JWT_SECRET"]);
  process.env.JWT_SECRET = "medical-record-admin-create-denial-test";
  context.mock.method(User, "findById", async (id) => ({ _id: id, role: "hospital_admin", isActive: true }));
  const appointmentLookup = context.mock.method(Appointment, "findOne", async () => ({ _id: "507f1f77bcf86cd799439036" }));
  const recordCreate = context.mock.method(MedicalRecord, "create", async () => ({}));
  const { server, url } = await startServer(testApp(medicalRecordsRouter, "/api/medical-records"), "/api/medical-records");
  try {
    const token = jwt.sign({ sub: "507f1f77bcf86cd799439037" }, process.env.JWT_SECRET);
    const response = await fetch(url, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        appointmentId: "507f1f77bcf86cd799439038",
        recordType: "note",
        title: "Clinical note",
        content: "Sensitive text",
      }),
    });
    assert.equal(response.status, 403);
    assert.equal(appointmentLookup.mock.callCount(), 0);
    assert.equal(recordCreate.mock.callCount(), 0);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("assigned doctors see only their own records and files shared by the patient", async (context) => {
  restoreEnvironment(context, ["JWT_SECRET"]);
  process.env.JWT_SECRET = "medical-record-doctor-scope-test";
  const doctorUserId = "507f1f77bcf86cd799439032";
  const doctorId = "507f1f77bcf86cd799439033";
  const patientId = "507f1f77bcf86cd799439034";
  let queriedFilter;
  context.mock.method(User, "findById", async (id) => ({ _id: id, role: "doctor", isActive: true }));
  context.mock.method(Doctor, "findOne", async () => ({ _id: doctorId, approvalStatus: "approved" }));
  context.mock.method(Appointment, "exists", async () => ({ _id: "507f1f77bcf86cd799439035" }));
  context.mock.method(MedicalAccessLog, "create", async () => ({}));
  context.mock.method(MedicalRecord, "find", (filter) => {
    queriedFilter = filter;
    return queryResult([]);
  });
  const { server, url } = await startServer(testApp(medicalRecordsRouter, "/api/medical-records"), "/api/medical-records");
  try {
    const token = jwt.sign({ sub: doctorUserId }, process.env.JWT_SECRET);
    const response = await fetch(`${url}?patientId=${patientId}`, { headers: { authorization: `Bearer ${token}` } });
    assert.equal(response.status, 200);
    assert.deepEqual(queriedFilter, {
      patient: patientId,
      $or: [{ doctor: doctorId }, { sharedWith: doctorId }],
    });
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("admin medical-record monitoring exposes counts and audit metadata, never record contents", async (context) => {
  restoreEnvironment(context, ["JWT_SECRET"]);
  process.env.JWT_SECRET = "medical-record-audit-metadata-test";
  const actorId = "507f1f77bcf86cd799439041";
  context.mock.method(User, "findById", async (id) => ({ _id: id, name: "Records Admin", role: "admin", isActive: true }));
  context.mock.method(MedicalRecord, "aggregate", async () => [{ totalRecords: 12, privateFiles: 4, storedBytes: 1200 }]);
  context.mock.method(MedicalAccessLog, "countDocuments", async () => 2);
  context.mock.method(MedicalAccessLog, "find", () => queryResult([{
    _id: "507f1f77bcf86cd799439042",
    actor: { _id: actorId, name: "Records Admin" },
    actorRole: "admin",
    patient: "507f1f77bcf86cd799439043",
    record: "507f1f77bcf86cd799439044",
    action: "upload-failed",
    reasonCode: "storage_provider_failed",
    createdAt: new Date("2026-12-05T00:00:00Z"),
  }]));
  const { server, url } = await startServer(testApp(adminRouter, "/api/admin"), "/api/admin/medical-records/overview");
  try {
    const token = jwt.sign({ sub: actorId }, process.env.JWT_SECRET);
    const response = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body.storage, { totalRecords: 12, privateFiles: 4, storedBytes: 1200 });
    assert.equal(body.uploadFailuresLast7Days, 2);
    assert.deepEqual(body.retentionPolicy, {
      mode: "manual",
      automaticDeletion: false,
      description: "Files are not automatically deleted. Patients can delete files they uploaded.",
    });
    assert.equal(body.accessLogs[0].reasonCode, "storage_provider_failed");
    assert.equal("content" in body.accessLogs[0], false);
    assert.equal("title" in body.accessLogs[0], false);
    assert.equal("file" in body.accessLogs[0], false);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("patients can save self-reported history in their own encrypted record", async (context) => {
  restoreEnvironment(context, ["JWT_SECRET", "MEDICAL_RECORD_ENCRYPTION_KEY"]);
  process.env.JWT_SECRET = "medical-record-patient-entry-test";
  process.env.MEDICAL_RECORD_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
  const userId = "507f1f77bcf86cd799439051";
  const patientId = "507f1f77bcf86cd799439052";
  let created;
  context.mock.method(User, "findById", async (id) => ({ _id: id, role: "patient", isActive: true }));
  context.mock.method(Patient, "findOne", async () => ({ _id: patientId, user: userId }));
  context.mock.method(MedicalAccessLog, "create", async () => ({}));
  context.mock.method(MedicalRecord, "create", async (record) => {
    created = record;
    return { ...record, _id: "507f1f77bcf86cd799439053", recordDate: new Date("2026-12-01T00:00:00Z"), createdAt: new Date("2026-12-05T00:00:00Z") };
  });
  const { server, url } = await startServer(testApp(medicalRecordsRouter, "/api/medical-records"), "/api/medical-records");
  try {
    const token = jwt.sign({ sub: userId }, process.env.JWT_SECRET);
    const response = await fetch(url, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ recordType: "allergy", title: "Seasonal allergy", content: "Patient-reported pollen allergy", recordDate: "2026-12-01" }),
    });
    assert.equal(response.status, 201);
    assert.equal(created.patient, patientId);
    assert.equal(created.recordType, "allergy");
    assert.match(created.content, /^v1\./);
    assert.equal(JSON.stringify(await response.json()).includes("Patient-reported pollen allergy"), false);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("patients can grant and revoke doctor access to a record they own", async (context) => {
  restoreEnvironment(context, ["JWT_SECRET"]);
  process.env.JWT_SECRET = "medical-record-sharing-test";
  const userId = "507f1f77bcf86cd799439061";
  const patientId = "507f1f77bcf86cd799439062";
  const doctorId = "507f1f77bcf86cd799439063";
  const recordId = "507f1f77bcf86cd799439064";
  const updates = [];
  const logs = [];
  context.mock.method(User, "findById", async (id) => ({ _id: id, role: "patient", isActive: true }));
  context.mock.method(Patient, "findOne", async () => ({ _id: patientId, user: userId }));
  context.mock.method(MedicalRecord, "findOne", async (filter) => {
    assert.deepEqual(filter, { _id: recordId, patient: patientId });
    return { _id: recordId };
  });
  context.mock.method(MedicalRecord, "updateOne", async (filter, update) => {
    updates.push({ filter, update });
    return { modifiedCount: 1 };
  });
  context.mock.method(Doctor, "findOne", () => ({ select: async () => ({ _id: doctorId }) }));
  context.mock.method(Appointment, "exists", async () => ({ _id: "507f1f77bcf86cd799439065" }));
  context.mock.method(MedicalAccessLog, "create", async (entry) => { logs.push(entry); return entry; });
  const { server, url } = await startServer(testApp(medicalRecordsRouter, "/api/medical-records"), "/api/medical-records");
  try {
    const token = jwt.sign({ sub: userId }, process.env.JWT_SECRET);
    const grant = await fetch(`${url}/${recordId}/share`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ doctorId, consent: true }),
    });
    assert.equal(grant.status, 200);
    assert.deepEqual(await grant.json(), { shared: true, doctorId });
    const revoke = await fetch(`${url}/${recordId}/share`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ doctorId, consent: false }),
    });
    assert.equal(revoke.status, 200);
    assert.deepEqual(updates.map(({ update }) => update), [
      { $addToSet: { sharedWith: doctorId } },
      { $pull: { sharedWith: doctorId } },
    ]);
    assert.deepEqual(logs.map(({ action }) => action), ["shared", "share-revoked"]);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("patient deletion removes only their own private Cloudinary asset and record", async (context) => {
  restoreEnvironment(context, ["JWT_SECRET", "CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"]);
  process.env.JWT_SECRET = "medical-record-delete-test";
  process.env.CLOUDINARY_CLOUD_NAME = "test-cloud";
  process.env.CLOUDINARY_API_KEY = "test-key";
  process.env.CLOUDINARY_API_SECRET = "test-secret";
  const userId = "507f1f77bcf86cd799439071";
  const patientId = "507f1f77bcf86cd799439072";
  const recordId = "507f1f77bcf86cd799439073";
  let recordFilter;
  let deletionOptions;
  context.mock.method(User, "findById", async (id) => ({ _id: id, role: "patient", isActive: true }));
  context.mock.method(Patient, "findOne", async () => ({ _id: patientId, user: userId }));
  context.mock.method(MedicalAccessLog, "create", async () => ({}));
  context.mock.method(MedicalRecord, "findOne", async (filter) => {
    recordFilter = filter;
    return { _id: recordId, file: { publicId: "private/patient-file", resourceType: "raw" } };
  });
  context.mock.method(MedicalRecord, "deleteOne", async () => ({ deletedCount: 1 }));
  context.mock.method(cloudinary.uploader, "destroy", async (_publicId, options) => {
    deletionOptions = options;
    return { result: "ok" };
  });
  const { server, url } = await startServer(testApp(medicalRecordsRouter, "/api/medical-records"), "/api/medical-records");
  try {
    const token = jwt.sign({ sub: userId }, process.env.JWT_SECRET);
    const response = await fetch(`${url}/${recordId}`, { method: "DELETE", headers: { authorization: `Bearer ${token}` } });
    assert.equal(response.status, 204);
    assert.deepEqual(recordFilter, { _id: recordId, patient: patientId, createdBy: userId, recordType: "document" });
    assert.deepEqual(deletionOptions, { resource_type: "raw", type: "authenticated" });
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
