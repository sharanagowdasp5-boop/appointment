import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { v2 as cloudinary } from "cloudinary";
import { MedicalAccessLog, MedicalRecord, Patient, User } from "../src/models/index.js";
import { errorHandler } from "../src/middleware/index.js";
import medicalRecordsRouter from "../src/routes/records.js";

function restoreEnvironment(context, keys) {
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  context.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

async function startServer(app) {
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  return {
    server,
    url: `http://127.0.0.1:${server.address().port}/api/medical-records`,
  };
}

test("patient report upload persists a private document record without exposing Cloudinary identifiers", async (context) => {
  restoreEnvironment(context, ["JWT_SECRET", "MEDICAL_RECORD_ENCRYPTION_KEY", "CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"]);
  process.env.JWT_SECRET = "test-medical-record-upload-secret";
  process.env.MEDICAL_RECORD_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  process.env.CLOUDINARY_CLOUD_NAME = "test-cloud";
  process.env.CLOUDINARY_API_KEY = "test-key";
  process.env.CLOUDINARY_API_SECRET = "test-secret";

  const userId = "507f1f77bcf86cd799439011";
  const patientId = "507f1f77bcf86cd799439012";
  let createdRecord;
  let cloudinaryCalls = 0;
  context.mock.method(User, "findById", async (id) => ({ _id: id, role: "patient", isActive: true }));
  context.mock.method(Patient, "findOne", async () => ({ _id: patientId, user: userId }));
  context.mock.method(MedicalAccessLog, "create", async () => ({}));
  context.mock.method(MedicalRecord, "create", async (record) => {
    createdRecord = record;
    return { ...record, _id: "507f1f77bcf86cd799439013", createdAt: new Date("2026-12-05T00:00:00Z") };
  });
  context.mock.method(cloudinary.uploader, "upload_stream", (_options, callback) => {
    cloudinaryCalls += 1;
    callback(null, { public_id: "private/report", resource_type: "raw", format: "pdf", bytes: 42 });
    return { end() {} };
  });

  const app = express();
  app.use("/api/medical-records", medicalRecordsRouter);
  app.use(errorHandler);
  const { server, url } = await startServer(app);
  try {
    const token = jwt.sign({ sub: userId }, process.env.JWT_SECRET);
    const form = new FormData();
    form.append("file", new Blob(["%PDF-1.7\nreport"], { type: "application/pdf" }), "blood-report.pdf");
    form.append("title", "Blood test");
    form.append("category", "lab-result");
    form.append("description", "Annual blood panel");
    form.append("recordDate", "2026-12-01");
    const response = await fetch(`${url}/upload`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: form });
    assert.equal(response.status, 201);
    const body = await response.json();
    assert.equal(body.record.title, "Blood test");
    assert.equal(body.record.file.name, "blood-report.pdf");
    assert.equal(createdRecord.patient, patientId);
    assert.equal(createdRecord.recordType, "document");
    assert.equal(createdRecord.category, "lab-result");
    assert.equal(createdRecord.title, "Blood test");
    assert.equal(createdRecord.recordDate.toISOString(), "2026-12-01T00:00:00.000Z");
    assert.equal(createdRecord.file.publicId, "private/report");
    assert.equal(createdRecord.file.resourceType, "raw");
    assert.match(createdRecord.content, /^v1\./);
    assert.equal(JSON.stringify(body).includes("private/report"), false);

    const invalidForm = new FormData();
    invalidForm.append("file", new Blob(["not a PDF"], { type: "application/pdf" }), "invalid.pdf");
    const invalidResponse = await fetch(`${url}/upload`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: invalidForm });
    assert.equal(invalidResponse.status, 400);
    assert.equal(cloudinaryCalls, 1);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("patient report download is scoped to the signed-in patient and creates an expiring URL", async (context) => {
  restoreEnvironment(context, ["JWT_SECRET", "CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"]);
  process.env.JWT_SECRET = "test-medical-record-download-secret";
  process.env.CLOUDINARY_CLOUD_NAME = "test-cloud";
  process.env.CLOUDINARY_API_KEY = "test-key";
  process.env.CLOUDINARY_API_SECRET = "test-secret";

  const userId = "507f1f77bcf86cd799439021";
  const patientId = "507f1f77bcf86cd799439022";
  const recordId = "507f1f77bcf86cd799439023";
  let queriedFilter;
  let downloadOptions;
  context.mock.method(User, "findById", async (id) => ({ _id: id, role: "patient", isActive: true }));
  context.mock.method(Patient, "findOne", async () => ({ _id: patientId, user: userId }));
  context.mock.method(MedicalAccessLog, "create", async () => ({}));
  context.mock.method(MedicalRecord, "findOne", async (filter) => {
    queriedFilter = filter;
    return { file: { publicId: "private/report", format: "pdf", resourceType: "raw" } };
  });
  context.mock.method(cloudinary.utils, "private_download_url", (_publicId, _format, options) => {
    downloadOptions = options;
    return "https://example.test/temporary-report";
  });

  const app = express();
  app.use("/api/medical-records", medicalRecordsRouter);
  app.use(errorHandler);
  const { server, url } = await startServer(app);
  try {
    const token = jwt.sign({ sub: userId }, process.env.JWT_SECRET);
    const requestTime = Math.floor(Date.now() / 1000);
    const response = await fetch(`${url}/${recordId}/download`, { headers: { authorization: `Bearer ${token}` } });
    assert.equal(response.status, 200);
    assert.deepEqual(queriedFilter, { _id: recordId, patient: patientId, recordType: "document" });
    assert.equal(downloadOptions.resource_type, "raw");
    assert.equal(downloadOptions.attachment, true);
    assert.ok(downloadOptions.expires_at > requestTime && downloadOptions.expires_at <= requestTime + 300);
    assert.deepEqual(await response.json(), { downloadUrl: "https://example.test/temporary-report" });
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("patient private-file preview is scoped and expires after five minutes", async (context) => {
  restoreEnvironment(context, ["JWT_SECRET", "CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"]);
  process.env.JWT_SECRET = "test-medical-record-preview-secret";
  process.env.CLOUDINARY_CLOUD_NAME = "test-cloud";
  process.env.CLOUDINARY_API_KEY = "test-key";
  process.env.CLOUDINARY_API_SECRET = "test-secret";

  const userId = "507f1f77bcf86cd799439081";
  const patientId = "507f1f77bcf86cd799439082";
  const recordId = "507f1f77bcf86cd799439083";
  let previewOptions;
  context.mock.method(User, "findById", async (id) => ({ _id: id, role: "patient", isActive: true }));
  context.mock.method(Patient, "findOne", async () => ({ _id: patientId, user: userId }));
  context.mock.method(MedicalAccessLog, "create", async () => ({}));
  context.mock.method(MedicalRecord, "findOne", async (filter) => {
    assert.deepEqual(filter, { _id: recordId, patient: patientId, recordType: "document" });
    return { _id: recordId, patient: patientId, file: { publicId: "private/scan", format: "png", resourceType: "image" } };
  });
  context.mock.method(cloudinary.utils, "private_download_url", (_publicId, _format, options) => {
    previewOptions = options;
    return "https://example.test/temporary-preview";
  });

  const app = express();
  app.use("/api/medical-records", medicalRecordsRouter);
  app.use(errorHandler);
  const { server, url } = await startServer(app);
  try {
    const token = jwt.sign({ sub: userId }, process.env.JWT_SECRET);
    const requestTime = Math.floor(Date.now() / 1000);
    const response = await fetch(`${url}/${recordId}/preview`, { headers: { authorization: `Bearer ${token}` } });
    assert.equal(response.status, 200);
    assert.deepEqual(previewOptions.resource_type, "image");
    assert.equal(previewOptions.attachment, false);
    assert.ok(previewOptions.expires_at > requestTime && previewOptions.expires_at <= requestTime + 300);
    assert.deepEqual(await response.json(), { previewUrl: "https://example.test/temporary-preview" });
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
