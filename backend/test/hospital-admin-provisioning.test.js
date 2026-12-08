import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { Appointment, AuditLog, Department, Doctor, Hospital, User } from "../src/models/index.js";
import { errorHandler } from "../src/middleware/index.js";
import { adminRouter } from "../src/routes/management.js";

const actorId = "507f1f77bcf86cd799439041";
const hospitalId = "507f1f77bcf86cd799439042";
const newUserId = "507f1f77bcf86cd799439043";

function queryResult(value) {
  return {
    select() { return this; },
    sort() { return this; },
    populate() { return this; },
    lean() { return Promise.resolve(value); },
    then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
  };
}

async function startApi(context, role) {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "hospital-admin-provisioning-test-secret";
  context.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  context.mock.method(User, "findById", () => queryResult({
    _id: actorId,
    role,
    isActive: true,
    tokenVersion: 0,
  }));
  const app = express();
  app.use(express.json());
  app.use("/api/admin", adminRouter);
  app.use(errorHandler);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  context.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    authorization: `Bearer ${jwt.sign({ sub: actorId }, process.env.JWT_SECRET)}`,
  };
}

test("system administrators create hospital-admin accounts scoped to active hospitals", async (context) => {
  const hospital = { _id: hospitalId, name: "Community Hospital" };
  let createdUser;
  let auditEntry;
  context.mock.method(Hospital, "findOne", () => queryResult(hospital));
  context.mock.method(User, "exists", async () => null);
  context.mock.method(User, "create", async (details) => {
    createdUser = { ...details, _id: newUserId, isActive: true };
    return createdUser;
  });
  context.mock.method(AuditLog, "create", async (entry) => { auditEntry = entry; });

  const api = await startApi(context, "admin");
  const response = await fetch(`${api.url}/api/admin/hospital-admins`, {
    method: "POST",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({
      name: "Jordan Lee",
      email: "JORDAN@EXAMPLE.COM",
      phone: "+1 555 0100",
      password: "temporary-password-123",
      hospitalId,
    }),
  });

  assert.equal(response.status, 201);
  assert.equal(createdUser.role, "hospital_admin");
  assert.equal(createdUser.email, "jordan@example.com");
  assert.equal(createdUser.hospital, hospitalId);
  assert.equal(await bcrypt.compare("temporary-password-123", createdUser.passwordHash), true);
  assert.equal(auditEntry.action, "hospital_admin.created");
  assert.equal(auditEntry.metadata.hospitalId, hospitalId);
  const result = await response.json();
  assert.equal(result.user.role, "hospital_admin");
  assert.equal(result.user.hospital.name, "Community Hospital");
  assert.equal("passwordHash" in result.user, false);
});

test("admins can list active and offline hospital departments", async (context) => {
  const departments = [
    { _id: "507f1f77bcf86cd799439044", name: "Cardiology", isActive: true, hospital: { name: "Central Hospital" } },
    { _id: "507f1f77bcf86cd799439045", name: "Oncology", isActive: false, hospital: { name: "Central Hospital" } },
  ];
  context.mock.method(Department, "find", () => queryResult(departments));
  context.mock.method(Doctor, "find", () => queryResult([]));
  context.mock.method(Appointment, "aggregate", async () => []);

  const api = await startApi(context, "admin");
  const response = await fetch(`${api.url}/api/admin/departments`, {
    headers: { authorization: api.authorization },
  });

  assert.equal(response.status, 200);
  assert.deepEqual(
    (await response.json()).departments.map(({ _id, name, isActive, departmentName, doctorCount, appointmentCount }) =>
      ({ _id, name, isActive, departmentName, doctorCount, appointmentCount })),
    departments.map((department) => ({
      _id: department._id,
      name: department.name,
      isActive: department.isActive,
      departmentName: department.name,
      doctorCount: 0,
      appointmentCount: 0,
    })),
  );
});

test("a newly created department is available in the admin department list", async (context) => {
  const department = {
    _id: "507f1f77bcf86cd799439046",
    name: "Cardiology",
    hospital: hospitalId,
    isActive: true,
  };
  context.mock.method(Hospital, "exists", async (filter) => filter._id === hospitalId && filter.isActive === true);
  context.mock.method(Department, "exists", async () => null);
  context.mock.method(Department, "create", async (input) => ({ ...input, ...department }));
  context.mock.method(Department, "find", () => queryResult([department]));
  context.mock.method(Department, "findById", () => queryResult(department));
  context.mock.method(Doctor, "find", () => queryResult([]));
  context.mock.method(Doctor, "updateMany", async () => ({ modifiedCount: 0 }));
  context.mock.method(Appointment, "aggregate", async () => []);
  context.mock.method(AuditLog, "create", async (entry) => entry);

  const api = await startApi(context, "admin");
  const createdResponse = await fetch(`${api.url}/api/admin/departments`, {
    method: "POST",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({ name: "Cardiology", hospital: hospitalId }),
  });
  assert.equal(createdResponse.status, 201);
  assert.equal((await createdResponse.json()).department.name, "Cardiology");

  const listResponse = await fetch(`${api.url}/api/admin/departments`, {
    headers: { authorization: api.authorization },
  });
  assert.equal(listResponse.status, 200);
  assert.equal((await listResponse.json()).departments[0].name, "Cardiology");
});

test("hospital contact settings can be published with a verified emergency phone", async (context) => {
  const existingHospital = {
    _id: hospitalId,
    name: "Community Hospital",
    address: {},
  };
  let savedHospital;
  context.mock.method(Hospital, "findById", () => queryResult(existingHospital));
  context.mock.method(Hospital, "findByIdAndUpdate", (id, update) => {
    savedHospital = { ...existingHospital, ...update.$set };
    return queryResult(savedHospital);
  });

  const api = await startApi(context, "admin");
  const response = await fetch(`${api.url}/api/admin/hospitals/${hospitalId}`, {
    method: "PATCH",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({
      phone: "",
      emergencyPhone: "+1 555 0100",
      email: "",
      address: {},
      socialLinks: {},
      contactDetailsVerified: true,
    }),
  });

  assert.equal(response.status, 200);
  assert.equal(savedHospital.emergencyPhone, "+1 555 0100");
  assert.equal(savedHospital.contactDetailsVerified, true);
  assert.equal((await response.json()).hospital.emergencyPhone, "+1 555 0100");
});

test("hospital administrators cannot create other hospital-admin accounts", async (context) => {
  let hospitalLookupCount = 0;
  context.mock.method(Hospital, "findOne", () => {
    hospitalLookupCount += 1;
    return queryResult({ _id: hospitalId, name: "Community Hospital" });
  });
  const api = await startApi(context, "hospital_admin");
  const response = await fetch(`${api.url}/api/admin/hospital-admins`, {
    method: "POST",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({
      name: "Jordan Lee",
      email: "jordan@example.com",
      password: "temporary-password-123",
      hospitalId,
    }),
  });

  assert.equal(response.status, 403);
  assert.equal(hospitalLookupCount, 0);
});

test("hospital-admin creation rejects inactive hospitals and duplicate email addresses", async (context) => {
  let hospitalIsActive = false;
  let emailAlreadyExists = false;
  context.mock.method(Hospital, "findOne", () => queryResult(
    hospitalIsActive ? { _id: hospitalId, name: "Community Hospital" } : null,
  ));
  context.mock.method(User, "exists", async () => emailAlreadyExists);
  const api = await startApi(context, "staff_admin");
  const request = () => fetch(`${api.url}/api/admin/hospital-admins`, {
    method: "POST",
    headers: { authorization: api.authorization, "content-type": "application/json" },
    body: JSON.stringify({
      name: "Jordan Lee",
      email: "jordan@example.com",
      password: "temporary-password-123",
      hospitalId,
    }),
  });

  const inactiveHospitalResponse = await request();
  assert.equal(inactiveHospitalResponse.status, 404);
  hospitalIsActive = true;
  emailAlreadyExists = true;
  const duplicateEmailResponse = await request();
  assert.equal(duplicateEmailResponse.status, 409);
});
