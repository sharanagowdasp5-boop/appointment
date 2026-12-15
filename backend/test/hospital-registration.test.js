import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import {
  AuditLog,
  Bed,
  Department,
  Doctor,
  Hospital,
  RolePermissionPolicy,
  Room,
  User,
} from "../src/models/index.js";
import { errorHandler } from "../src/middleware/index.js";
import { adminRouter } from "../src/routes/management.js";
import authRouter from "../src/routes/auth.js";

const superAdminId = "507f1f77bcf86cd799439051";
const hospitalAdminActorId = "507f1f77bcf86cd799439052";
const hospitalId = "507f1f77bcf86cd799439053";
const docId = "507f1f77bcf86cd799439054";
const invitedAdminId = "507f1f77bcf86cd799439055";

function queryResult(value) {
  return {
    select() { return this; },
    sort() { return this; },
    skip() { return this; },
    limit() { return this; },
    populate() { return this; },
    lean() { return Promise.resolve(value); },
    then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
  };
}

function makeHospitalDoc(overrides = {}) {
  const docList = [];
  docList.id = (id) => docList.find((item) => String(item._id) === String(id)) || null;
  docList.pull = ({ _id }) => {
    const idx = docList.findIndex((item) => String(item._id) === String(_id));
    if (idx >= 0) docList.splice(idx, 1);
  };
  const originalPush = docList.push.bind(docList);
  docList.push = (entry) => {
    const item = { _id: docId, ...entry };
    return originalPush(item);
  };

  const state = {
    _id: hospitalId,
    name: "Nova Care Multi-Speciality Hospital",
    hospitalName: "Nova Care Multi-Speciality Hospital",
    shortName: "NCMH",
    hospitalType: "multi-speciality",
    ownership: "private",
    registrationNumber: "KA-BLR-2025-9901",
    establishedYear: 2012,
    description: "Tertiary multi-speciality center.",
    address: {
      line1: "42 Residency Road",
      city: "Bengaluru",
      district: "Bengaluru Urban",
      state: "Karnataka",
      region: "Karnataka",
      pinCode: "560025",
      postalCode: "560025",
      country: "India",
    },
    contact: {
      officialPhone: "+91 80 4111 2200",
      officialEmail: "admin@novacare.org",
    },
    phone: "+91 80 4111 2200",
    email: "admin@novacare.org",
    capacity: {
      totalBedCapacity: 250,
      generalWardBeds: 120,
      privateRoomBeds: 40,
      semiPrivateRoomBeds: 40,
      icuBeds: 30,
      emergencyBeds: 20,
      operationTheatres: 8,
      rooms: 80,
      departments: 14,
      doctors: 65,
    },
    facilities: ["24/7 Emergency", "ICU", "Pharmacy"],
    workingHoursSchedule: {
      openingTime: "08:00",
      closingTime: "20:00",
      emergencyAvailability: true,
      weeklyHolidays: ["Sunday"],
      is24x7: false,
    },
    documents: docList,
    verificationStatus: "draft",
    isActive: false,
    contactDetailsVerified: false,
    async save() { return this; },
    toObject() {
      const copy = { ...this };
      delete copy.save;
      delete copy.toObject;
      return copy;
    },
    ...overrides,
  };
  return state;
}

async function startTestApp(context, role = "super_admin") {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "hospital-registration-module-test-secret";
  context.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const actorId = role === "hospital_admin" ? hospitalAdminActorId : superAdminId;
  context.mock.method(User, "findById", () => queryResult({
    _id: actorId,
    role,
    hospital: role === "hospital_admin" ? hospitalId : null,
    isActive: true,
    tokenVersion: 0,
  }));
  context.mock.method(RolePermissionPolicy, "findOne", () => queryResult(null));
  context.mock.method(AuditLog, "create", async (entry) => entry);

  const app = express();
  app.use(express.json());
  app.use("/api/admin", adminRouter);
  app.use("/api/auth", authRouter);
  app.use(errorHandler);

  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  context.after(() => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    authorization: `Bearer ${jwt.sign({ sub: actorId }, process.env.JWT_SECRET)}`,
  };
}

test("Super Admin creates hospital registration draft without fabricating live bed inventory", async (context) => {
  let createdPayload;
  context.mock.method(Hospital, "exists", async () => null);
  context.mock.method(Hospital, "create", async (payload) => {
    createdPayload = payload;
    return makeHospitalDoc({ ...payload, _id: hospitalId });
  });

  const api = await startTestApp(context, "super_admin");
  const response = await fetch(`${api.url}/api/admin/hospitals`, {
    method: "POST",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({
      hospitalName: "Nova Care Multi-Speciality Hospital",
      shortName: "NCMH",
      hospitalType: "multi-speciality",
      ownership: "private",
      registrationNumber: "ka-blr-2025-9901",
      establishedYear: 2012,
      capacity: { totalBedCapacity: 250, icuBeds: 30, emergencyBeds: 20 },
      facilities: ["24/7 Emergency", "ICU"],
      verificationStatus: "draft",
    }),
  });

  assert.equal(response.status, 201);
  assert.equal(createdPayload.verificationStatus, "draft");
  assert.equal(createdPayload.isActive, false);
  assert.equal(createdPayload.registrationNumber, "KA-BLR-2025-9901");
  assert.equal(createdPayload.bedInventory, undefined);
  const body = await response.json();
  assert.equal(body.hospital.hospitalName, "Nova Care Multi-Speciality Hospital");
  assert.equal(body.hospital.verificationStatus, "draft");
});

test("rejects duplicate hospital registration numbers with 409 conflict", async (context) => {
  context.mock.method(Hospital, "exists", async () => ({ _id: hospitalId }));

  const api = await startTestApp(context, "super_admin");
  const response = await fetch(`${api.url}/api/admin/hospitals`, {
    method: "POST",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({
      hospitalName: "Duplicate Hospital",
      hospitalType: "general",
      ownership: "trust",
      registrationNumber: "KA-BLR-2025-9901",
    }),
  });

  assert.equal(response.status, 409);
  const body = await response.json();
  assert.match(body.message, /already registered/i);
});

test("edits hospital registration details and updates working hours summary", async (context) => {
  const existing = makeHospitalDoc();
  let updatedFields;
  context.mock.method(Hospital, "findOne", () => queryResult(existing));
  context.mock.method(Hospital, "exists", async () => null);
  context.mock.method(Hospital, "findByIdAndUpdate", (_id, update) => {
    updatedFields = update.$set;
    return queryResult(makeHospitalDoc({ ...existing.toObject(), ...updatedFields }));
  });

  const api = await startTestApp(context, "super_admin");
  const response = await fetch(`${api.url}/api/admin/hospitals/${hospitalId}`, {
    method: "PATCH",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({
      shortName: "NovaCare HQ",
      workingHoursSchedule: {
        is24x7: true,
        emergencyAvailability: true,
        weeklyHolidays: [],
      },
    }),
  });

  assert.equal(response.status, 200);
  assert.equal(updatedFields.shortName, "NovaCare HQ");
  assert.match(updatedFields.workingHours, /Open 24\/7/);
});

test("uploads, downloads privately with security headers, and deletes verified PDF documents while rejecting invalid signatures", async (context) => {
  const hospital = makeHospitalDoc();
  context.mock.method(Hospital, "findById", () => queryResult(hospital));
  context.after(async () => {
    await rm(path.resolve("storage/hospital-documents", hospitalId), { recursive: true, force: true });
  });

  const api = await startTestApp(context, "super_admin");

  // 1. Reject forged file pretending to be PDF
  const badForm = new FormData();
  badForm.append("docType", "license");
  badForm.append("title", "Hospital License");
  badForm.append("document", new Blob(["NOT_A_REAL_PDF_SCRIPT"], { type: "application/pdf" }), "malicious.pdf");

  const badRes = await fetch(`${api.url}/api/admin/hospitals/${hospitalId}/documents`, {
    method: "POST",
    headers: { authorization: api.authorization },
    body: badForm,
  });
  assert.equal(badRes.status, 400);

  // 2. Upload real PDF magic header
  const validPdfBytes = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n");
  const goodForm = new FormData();
  goodForm.append("docType", "registration_certificate");
  goodForm.append("title", "Registration Certificate");
  goodForm.append("document", new Blob([validPdfBytes], { type: "application/pdf" }), "reg-cert.pdf");

  const uploadRes = await fetch(`${api.url}/api/admin/hospitals/${hospitalId}/documents`, {
    method: "POST",
    headers: { authorization: api.authorization },
    body: goodForm,
  });
  assert.equal(uploadRes.status, 201);
  const uploadBody = await uploadRes.json();
  assert.equal(uploadBody.document.docType, "registration_certificate");
  assert.equal("storageKey" in uploadBody.document, false);
  assert.equal(hospital.documents.length, 1);

  // 3. Download protected file privately
  const downloadRes = await fetch(`${api.url}/api/admin/hospitals/${hospitalId}/documents/${docId}?download=1`, {
    headers: { authorization: api.authorization },
  });
  assert.equal(downloadRes.status, 200);
  assert.equal(downloadRes.headers.get("cache-control"), "private, no-store");
  assert.equal(downloadRes.headers.get("x-content-type-options"), "nosniff");
  assert.match(downloadRes.headers.get("content-disposition") || "", /attachment;/);

  // 4. Delete document
  const deleteRes = await fetch(`${api.url}/api/admin/hospitals/${hospitalId}/documents/${docId}`, {
    method: "DELETE",
    headers: { authorization: api.authorization },
  });
  assert.equal(deleteRes.status, 200);
  assert.equal(hospital.documents.length, 0);
});

test("enforces RBAC: unauthenticated requests and Hospital Admins cannot access registration/workflow/document endpoints", async (context) => {
  const api = await startTestApp(context, "hospital_admin");

  const unauthRes = await fetch(`${api.url}/api/admin/hospitals/${hospitalId}/approve`, { method: "POST" });
  assert.equal(unauthRes.status, 401);

  const createRes = await fetch(`${api.url}/api/admin/hospitals`, {
    method: "POST",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({ hospitalName: "Unauthorized", hospitalType: "general", ownership: "private" }),
  });
  assert.equal(createRes.status, 403);

  const approveRes = await fetch(`${api.url}/api/admin/hospitals/${hospitalId}/approve`, {
    method: "POST",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(approveRes.status, 403);

  const docRes = await fetch(`${api.url}/api/admin/hospitals/${hospitalId}/documents/${docId}`, {
    headers: { authorization: api.authorization },
  });
  assert.equal(docRes.status, 403);

  const inviteRes = await fetch(`${api.url}/api/admin/hospitals/${hospitalId}/invite-admin`, {
    method: "POST",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({ name: "Test Admin", email: "admin@test.org" }),
  });
  assert.equal(inviteRes.status, 403);
});

test("executes complete registration workflow: Submit -> Reject -> Approve -> Suspend -> Activate", async (context) => {
  const hospital = makeHospitalDoc();
  hospital.documents.push({
    docType: "registration_certificate",
    title: "Registration Certificate",
    originalName: "cert.pdf",
    mimeType: "application/pdf",
    bytes: 128,
    storageKey: "fake/cert.pdf",
  });
  context.mock.method(Hospital, "findById", () => queryResult(hospital));

  const api = await startTestApp(context, "super_admin");

  // Submit for verification
  const submitRes = await fetch(`${api.url}/api/admin/hospitals/${hospitalId}/submit`, {
    method: "POST",
    headers: { authorization: api.authorization },
  });
  assert.equal(submitRes.status, 200);
  assert.equal((await submitRes.json()).hospital.verificationStatus, "pending_verification");
  assert.equal(hospital.isActive, false);

  // Reject requires reason
  const badRejectRes = await fetch(`${api.url}/api/admin/hospitals/${hospitalId}/reject`, {
    method: "POST",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({ reason: "" }),
  });
  assert.equal(badRejectRes.status, 400);

  const rejectRes = await fetch(`${api.url}/api/admin/hospitals/${hospitalId}/reject`, {
    method: "POST",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({ reason: "Fire safety certificate expired." }),
  });
  assert.equal(rejectRes.status, 200);
  const rejectedBody = await rejectRes.json();
  assert.equal(rejectedBody.hospital.verificationStatus, "rejected");
  assert.equal(rejectedBody.hospital.rejectionReason, "Fire safety certificate expired.");

  // Approve
  const approveRes = await fetch(`${api.url}/api/admin/hospitals/${hospitalId}/approve`, {
    method: "POST",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(approveRes.status, 200);
  const approvedBody = await approveRes.json();
  assert.equal(approvedBody.hospital.verificationStatus, "approved");
  assert.equal(approvedBody.hospital.isActive, true);
  assert.equal(approvedBody.hospital.contactDetailsVerified, true);

  // Suspend
  const suspendRes = await fetch(`${api.url}/api/admin/hospitals/${hospitalId}/suspend`, {
    method: "POST",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({ reason: "Temporary accreditation audit." }),
  });
  assert.equal(suspendRes.status, 200);
  const suspendedBody = await suspendRes.json();
  assert.equal(suspendedBody.hospital.verificationStatus, "suspended");
  assert.equal(suspendedBody.hospital.isActive, false);

  // Activate
  const activateRes = await fetch(`${api.url}/api/admin/hospitals/${hospitalId}/activate`, {
    method: "POST",
    headers: { authorization: api.authorization },
  });
  assert.equal(activateRes.status, 200);
  const activatedBody = await activateRes.json();
  assert.equal(activatedBody.hospital.verificationStatus, "approved");
  assert.equal(activatedBody.hospital.isActive, true);
});

test("supports search/filtering by verificationStatus, ownership, hospitalType and returns complete 10-tab Hospital Details payload", async (context) => {
  let capturedFilter;
  const hospital = makeHospitalDoc({ verificationStatus: "approved", isActive: true });
  context.mock.method(Hospital, "find", (filter) => {
    capturedFilter = filter;
    return queryResult([hospital]);
  });
  context.mock.method(Hospital, "countDocuments", async () => 1);

  const api = await startTestApp(context, "super_admin");
  const listRes = await fetch(
    `${api.url}/api/admin/hospitals?page=1&pageSize=12&verificationStatus=approved&ownership=private&hospitalType=multi-speciality&search=NCMH`,
    { headers: { authorization: api.authorization } },
  );
  assert.equal(listRes.status, 200);
  assert.equal(capturedFilter.verificationStatus, "approved");
  assert.equal(capturedFilter.ownership, "private");
  assert.equal(capturedFilter.hospitalType, "multi-speciality");
  assert.equal(Array.isArray(capturedFilter.$or), true);

  // Now check full GET /api/admin/hospitals/:id payload
  context.mock.method(Hospital, "findOne", () => queryResult(hospital));
  context.mock.method(Department, "find", () => queryResult([{ _id: "507f1f77bcf86cd799439061", name: "Cardiology" }]));
  context.mock.method(Doctor, "find", () => queryResult([{ _id: "507f1f77bcf86cd799439062", name: "Dr. Rao" }]));
  context.mock.method(Room, "find", () => queryResult([{ _id: "507f1f77bcf86cd799439063", roomNumber: "101", status: "active" }]));
  context.mock.method(Bed, "aggregate", async () => [
    { _id: { status: "available", bedType: "general" }, count: 10 },
    { _id: { status: "occupied", bedType: "icu" }, count: 4 },
  ]);
  context.mock.method(User, "find", () => queryResult([
    { _id: invitedAdminId, name: "Hospital Lead", email: "lead@novacare.org", isActive: true, accountStatus: "active" },
  ]));
  context.mock.method(AuditLog, "find", () => queryResult([
    { _id: "507f1f77bcf86cd799439064", action: "hospital.approved", createdAt: new Date(), metadata: {} },
  ]));

  const detailRes = await fetch(`${api.url}/api/admin/hospitals/${hospitalId}`, {
    headers: { authorization: api.authorization },
  });
  assert.equal(detailRes.status, 200);
  const detail = await detailRes.json();
  assert.equal(detail.departments.length, 1);
  assert.equal(detail.doctors.length, 1);
  assert.equal(detail.rooms.length, 1);
  assert.equal(detail.bedSummary.availableBeds, 10);
  assert.equal(detail.bedSummary.totalBeds, 14);
  assert.equal(detail.hospitalAdmins.length, 1);
  assert.equal(detail.activityHistory.length, 1);
});

test("invites Hospital Admin only after approval and activates account via token", async (context) => {
  const unapprovedHospital = makeHospitalDoc({ verificationStatus: "pending_verification", isActive: false });
  const approvedHospital = makeHospitalDoc({ verificationStatus: "approved", isActive: true });
  let currentHospital = unapprovedHospital;
  let storedUser;

  context.mock.method(Hospital, "findById", () => queryResult(currentHospital));
  context.mock.method(User, "exists", async () => null);
  context.mock.method(User, "create", async (payload) => {
    storedUser = {
      _id: invitedAdminId,
      ...payload,
      tokenVersion: 0,
      async save() { return this; },
    };
    return storedUser;
  });

  const api = await startTestApp(context, "super_admin");

  // Blocked prior to approval
  const blockedRes = await fetch(`${api.url}/api/admin/hospitals/${hospitalId}/invite-admin`, {
    method: "POST",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({ name: "Dr. Kavita Rao", email: "kavita@novacare.org" }),
  });
  assert.equal(blockedRes.status, 409);

  // Allowed after approval
  currentHospital = approvedHospital;
  const inviteRes = await fetch(`${api.url}/api/admin/hospitals/${hospitalId}/invite-admin`, {
    method: "POST",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({ name: "Dr. Kavita Rao", email: "kavita@novacare.org", phone: "+91 98450 11223" }),
  });
  assert.equal(inviteRes.status, 201);
  const inviteBody = await inviteRes.json();
  assert.equal(inviteBody.admin.accountStatus, "pending_activation");
  assert.ok(inviteBody.activationToken);
  assert.match(inviteBody.activationPath, /^\/activate-hospital-admin\?token=/);

  // Verify invitation & activate account
  context.mock.method(User, "findOne", () => queryResult({
    ...storedUser,
    hospital: approvedHospital,
    async save() {
      storedUser = { ...this };
      return this;
    },
  }));

  const checkInviteRes = await fetch(
    `${api.url}/api/auth/hospital-admin-invite?token=${encodeURIComponent(inviteBody.activationToken)}`,
  );
  assert.equal(checkInviteRes.status, 200);
  const checkInviteBody = await checkInviteRes.json();
  assert.equal(checkInviteBody.invitation.email, "kavita@novacare.org");

  const activateRes = await fetch(`${api.url}/api/auth/activate-hospital-admin`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      token: inviteBody.activationToken,
      password: "StrongHospitalAdminPass!2026",
    }),
  });
  assert.equal(activateRes.status, 200);
  const activateBody = await activateRes.json();
  assert.ok(activateBody.token);
  assert.equal(activateBody.user.role, "hospital_admin");
  assert.equal(storedUser.isActive, true);
  assert.equal(storedUser.accountStatus, "active");
  assert.equal(storedUser.invitationTokenHash, undefined);
});
