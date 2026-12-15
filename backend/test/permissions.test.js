import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { DEFAULT_ROLE_PERMISSIONS, getAdminRoutePermission } from "../src/constants/permissions.js";
import { permissionsForUser } from "../src/helpers/permissions.js";
import { errorHandler } from "../src/middleware/index.js";
import { Appointment, AuditLog, RolePermissionPolicy, User } from "../src/models/index.js";
import { adminRouter } from "../src/routes/management.js";
import { listRolePermissionPolicies, updateRolePermissionPolicy } from "../src/controllers/permissions.js";

const actorId = "507f1f77bcf86cd799439081";
const staffId = "507f1f77bcf86cd799439082";
const hospitalId = "507f1f77bcf86cd799439083";
const otherHospitalId = "507f1f77bcf86cd799439084";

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

function staffUser(overrides = {}) {
  return {
    _id: staffId,
    name: "Assigned Nurse",
    email: "nurse@example.test",
    role: "nurse",
    hospital: hospitalId,
    isActive: true,
    tokenVersion: 0,
    async save() { return this; },
    set(key, value) { this[key] = value; },
    ...overrides,
  };
}

async function startPermissionApi(context, actor, target) {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "permission-policy-test-secret";
  context.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  context.mock.method(User, "findById", (id) => ({
    select: async () => id.toString() === actorId ? actor : target,
  }));
  context.mock.method(RolePermissionPolicy, "findOne", () => queryResult(null));
  context.mock.method(AuditLog, "create", async (entry) => entry);

  const app = express();
  app.use(express.json());
  app.use("/api/admin", adminRouter);
  app.use(errorHandler);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  context.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  return `http://127.0.0.1:${server.address().port}/api/admin`;
}

test("nurse role defaults provide only the operations-only permission set", async (context) => {
  context.mock.method(RolePermissionPolicy, "findOne", () => queryResult(null));
  const permissions = await permissionsForUser({ role: "nurse" });
  assert.deepEqual(permissions, DEFAULT_ROLE_PERMISSIONS.nurse);
  assert.ok(permissions.includes("admissions.view"));
  assert.ok(permissions.includes("beds.edit"));
  assert.ok(permissions.includes("emergencies.view"));
  assert.ok(!permissions.some((permission) => permission.startsWith("records.")));
});

test("an explicit empty user override disables the role defaults", async () => {
  assert.deepEqual(await permissionsForUser({ role: "nurse", permissionOverrides: [] }), []);
});

test("legacy nurse overrides cannot exceed the operations-only permission ceiling", async () => {
  assert.deepEqual(
    await permissionsForUser({ role: "nurse", permissionOverrides: ["beds.view", "records.view"] }),
    ["beds.view"],
  );
});

test("saved role policies cannot grant permissions outside the configurable role ceiling", async (context) => {
  context.mock.method(RolePermissionPolicy, "findOne", () => queryResult({
    permissions: ["beds.view", "settings.edit"],
  }));
  assert.deepEqual(await permissionsForUser({ role: "hospital_admin" }), ["beds.view"]);
});

test("the permission editor exposes only roles and permissions enforced by these APIs", async (context) => {
  context.mock.method(RolePermissionPolicy, "find", () => queryResult([]));
  const result = await listRolePermissionPolicies({}, { json: (body) => body });
  assert.deepEqual(result.roles.map(({ role }) => role), ["hospital_admin", "nurse"]);
  const nursePolicy = result.roles.find(({ role }) => role === "nurse");
  assert.ok(!nursePolicy.availablePermissions.some((permission) => permission.startsWith("records.")));
  await assert.rejects(
    () => updateRolePermissionPolicy({ params: { role: "doctor" }, body: { permissions: [] } }, {}),
    (error) => error.status === 400,
  );
});

test("nurse appointment views are hospital-scoped and omit private profile and clinical fields", async (context) => {
  const nurse = { ...staffUser(), _id: actorId };
  const appointment = {
    _id: "507f1f77bcf86cd799439085",
    hospital: { _id: hospitalId, name: "Assigned Hospital" },
    date: new Date("2026-06-07T10:00:00.000Z"),
    slot: "10:00",
    status: "confirmed",
    visitType: "in-person",
    reasonForVisit: "Private clinical detail",
    patientDetails: { fullName: "Assigned Patient", email: "private@example.test", address: "private address" },
    patient: { user: { name: "Assigned Patient", email: "private@example.test" }, phone: "5551234567", age: 48 },
    doctor: { name: "Dr. Example", speciality: "Cardiology" },
    amount: 900,
    paymentStatus: "paid",
  };
  let appointmentFilter;
  context.mock.method(Appointment, "find", (filter) => {
    appointmentFilter = filter;
    return queryResult([appointment]);
  });
  context.mock.method(Appointment, "countDocuments", async () => 1);
  const api = await startPermissionApi(context, nurse, nurse);
  const token = jwt.sign({ sub: actorId, role: "nurse", tokenVersion: 0 }, process.env.JWT_SECRET);
  const response = await fetch(`${api}/appointments`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(response.status, 200);
  assert.equal(appointmentFilter.hospital, hospitalId);
  const result = await response.json();
  assert.deepEqual(result.appointments[0], {
    _id: appointment._id,
    date: appointment.date.toISOString(),
    slot: "10:00",
    status: "confirmed",
    visitType: "in-person",
    patient: { user: { name: "Assigned Patient" } },
    doctor: { name: "Dr. Example", speciality: "Cardiology" },
    hospital: { name: "Assigned Hospital" },
  });
});

test("admin route actions map to granular permission keys", () => {
  assert.equal(getAdminRoutePermission("GET", "/patients/export.csv"), "patients.export");
  assert.equal(getAdminRoutePermission("PATCH", "/doctors/507f1f77bcf86cd799439001/approval"), "doctors.approve");
  assert.equal(getAdminRoutePermission("GET", "/medical-records/overview"), "records.view");
  assert.equal(getAdminRoutePermission("DELETE", "/audit-logs"), null);
});

test("hospital administrators can override only assigned nurse permissions within the operations ceiling", async (context) => {
  const actor = {
    _id: actorId,
    role: "hospital_admin",
    hospital: hospitalId,
    isActive: true,
    tokenVersion: 0,
  };
  const target = staffUser();
  const api = await startPermissionApi(context, actor, target);
  const token = jwt.sign({ sub: actorId, role: actor.role, tokenVersion: 0 }, process.env.JWT_SECRET);
  const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };

  let response = await fetch(`${api}/users/${staffId}/permissions`, { headers });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).hasOverride, false);

  response = await fetch(`${api}/users/${staffId}/permissions`, {
    method: "PUT",
    headers,
    body: JSON.stringify({ permissions: ["beds.view", "emergencies.view"] }),
  });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).permissions.sort(), ["beds.view", "emergencies.view"]);

  response = await fetch(`${api}/users/${staffId}/permissions`, {
    method: "PUT",
    headers,
    body: JSON.stringify({ permissions: ["records.view"] }),
  });
  assert.equal(response.status, 403);

  target.hospital = otherHospitalId;
  response = await fetch(`${api}/users/${staffId}/permissions`, { headers });
  assert.equal(response.status, 404);
});
