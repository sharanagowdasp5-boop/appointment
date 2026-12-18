import assert from "node:assert/strict";
import test from "node:test";
import bcrypt from "bcryptjs";
import express from "express";
import jwt from "jsonwebtoken";
import { AuditLog, Patient, User } from "../src/models/index.js";
import { errorHandler } from "../src/middleware/index.js";
import { canAccessAdminRoute } from "../src/helpers/role-access.js";
import { loginSchema, registrationSchema } from "../src/validators/auth.js";

const originalMaxAttempts = process.env.LOGIN_MAX_FAILED_ATTEMPTS;
const originalLockDuration = process.env.LOGIN_LOCK_DURATION_MINUTES;
const originalJwtSecret = process.env.JWT_SECRET;
process.env.LOGIN_MAX_FAILED_ATTEMPTS = "5";
process.env.LOGIN_LOCK_DURATION_MINUTES = "15";
process.env.JWT_SECRET = "authentication-security-test-secret";

const [{ default: authRouter }, { adminRouter }, authController] = await Promise.all([
  import("../src/routes/auth.js"),
  import("../src/routes/management.js"),
  import("../src/controllers/auth.js"),
]);

test.after(() => {
  if (originalMaxAttempts === undefined) delete process.env.LOGIN_MAX_FAILED_ATTEMPTS;
  else process.env.LOGIN_MAX_FAILED_ATTEMPTS = originalMaxAttempts;
  if (originalLockDuration === undefined) delete process.env.LOGIN_LOCK_DURATION_MINUTES;
  else process.env.LOGIN_LOCK_DURATION_MINUTES = originalLockDuration;
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalJwtSecret;
});

const userId = "507f1f77bcf86cd799439071";
const adminId = "507f1f77bcf86cd799439072";
const targetId = "507f1f77bcf86cd799439073";
const testPassword = "Lock-Test-Password!123";

function makeUser(overrides = {}) {
  return {
    _id: userId,
    name: "Test User",
    email: "patient@example.test",
    phone: "+1 555 0100",
    phoneIdentity: "15550100",
    role: "patient",
    hospital: null,
    isActive: true,
    passwordHash: "",
    failedLoginAttempts: 0,
    lockedUntil: null,
    tokenVersion: 0,
    async save() { return this; },
    ...overrides,
  };
}

function makeQuery(resolve) {
  return { select: async () => resolve() };
}

async function startAuthApi(context, users, auditEntries) {
  context.mock.method(User, "findOne", (filter) => makeQuery(() => users.find((user) => user.email === filter.email) || null));
  context.mock.method(User, "findById", (id) => makeQuery(() => users.find((user) => user._id.toString() === id.toString()) || null));
  context.mock.method(User, "exists", async (filter) => {
    if (filter.email) return users.some((user) => user.email === filter.email) ? { _id: userId } : null;
    const duplicatePhone = filter.$or.some((condition) => {
      if (condition.phoneIdentity) return users.some((user) => user.phoneIdentity === condition.phoneIdentity);
      return users.some((user) => condition.phone?.$regex.test(user.phone || ""));
    });
    return duplicatePhone ? { _id: userId } : null;
  });
  context.mock.method(User, "updateOne", async (filter, update) => {
    const user = users.find((entry) => entry._id.toString() === filter._id.toString());
    if (user && user.lockedUntil && user.lockedUntil <= filter.lockedUntil.$lte) {
      Object.assign(user, update.$set);
      return { modifiedCount: 1 };
    }
    return { modifiedCount: 0 };
  });
  context.mock.method(User, "findOneAndUpdate", (filter, update) => makeQuery(() => {
    const user = users.find((entry) => entry._id.toString() === filter._id.toString());
    if (!user || (user.lockedUntil && user.lockedUntil.getTime() > Date.now())) return null;
    if (filter.failedLoginAttempts?.$gte && user.failedLoginAttempts < filter.failedLoginAttempts.$gte) return null;
    if (update.$inc) user.failedLoginAttempts = (user.failedLoginAttempts || 0) + update.$inc.failedLoginAttempts;
    if (update.$set) Object.assign(user, update.$set);
    return user;
  }));
  context.mock.method(User, "create", async (data) => {
    const user = makeUser({ ...data, _id: `507f1f77bcf86cd7994390${String(users.length + 1).padStart(2, "0")}` });
    users.push(user);
    return user;
  });
  context.mock.method(Patient, "create", async (data) => data);
  context.mock.method(Patient, "findOne", async () => null);
  context.mock.method(AuditLog, "create", async (entry) => {
    auditEntries.push(entry);
    return entry;
  });

  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRouter);
  app.use("/api/admin", adminRouter);
  app.use(errorHandler);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  context.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  return `http://127.0.0.1:${server.address().port}/api`;
}

async function postJson(url, body, headers = {}) {
  return fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

test("login locks after repeated failures, expires cleanly, audits attempts, and resets on success", async (context) => {
  const passwordHash = await bcrypt.hash(testPassword, 4);
  const patient = makeUser({ passwordHash, failedLoginAttempts: 2 });
  const users = [patient];
  const auditEntries = [];
  const api = await startAuthApi(context, users, auditEntries);

  const successfulLogin = await postJson(`${api}/auth/login`, {
    email: patient.email,
    password: testPassword,
    portalRole: "patient",
  });
  assert.equal(successfulLogin.status, 200);
  assert.equal(patient.failedLoginAttempts, 0);
  assert.equal(patient.lockedUntil, null);

  let response = await postJson(`${api}/auth/login`, {
    email: patient.email,
    password: "wrong-password-123",
    portalRole: "patient",
  });
  assert.equal(response.status, 401);
  assert.equal(patient.failedLoginAttempts, 1);

  for (let attempt = 2; attempt <= authController.LOGIN_SECURITY.maxFailedAttempts; attempt += 1) {
    response = await postJson(`${api}/auth/login`, {
      email: patient.email,
      password: "wrong-password-123",
      portalRole: "patient",
    });
    assert.equal(response.status, attempt === authController.LOGIN_SECURITY.maxFailedAttempts ? 423 : 401);
  }
  assert.ok(patient.lockedUntil > new Date());
  const lockResponse = await postJson(`${api}/auth/login`, {
    email: patient.email,
    password: testPassword,
    portalRole: "patient",
  });
  assert.equal(lockResponse.status, 423);
  assert.ok(Number(lockResponse.headers.get("retry-after")) > 0);
  const lockBody = await lockResponse.json();
  assert.ok(lockBody.details.retryAfterSeconds > 0);
  assert.equal(lockBody.details.lockedUntil, patient.lockedUntil.toISOString());

  patient.lockedUntil = new Date(Date.now() - 1000);
  patient.failedLoginAttempts = authController.LOGIN_SECURITY.maxFailedAttempts;
  response = await postJson(`${api}/auth/login`, {
    email: patient.email,
    password: "wrong-password-123",
    portalRole: "patient",
  });
  assert.equal(response.status, 401);
  assert.equal(patient.failedLoginAttempts, 1);
  assert.equal(patient.lockedUntil, null);

  response = await postJson(`${api}/auth/login`, {
    email: patient.email,
    password: testPassword,
    portalRole: "patient",
  });
  assert.equal(response.status, 200);
  assert.equal(patient.failedLoginAttempts, 0);
  assert.equal(patient.lockedUntil, null);

  response = await postJson(`${api}/auth/login`, {
    email: "missing@example.test",
    password: testPassword,
    portalRole: "patient",
  });
  assert.equal(response.status, 401);
  assert.ok(auditEntries.some((entry) => entry.action === "auth.login_failed" && entry.metadata.reason === "unknown_account"));
  assert.ok(auditEntries.filter((entry) => entry.action === "auth.login_failed" && entry.resourceType === "User").length >= 6);
  assert.ok(auditEntries.every((entry) => !JSON.stringify(entry.metadata).includes(testPassword)));
});

test("public registration is independent of another account's lock and rejects duplicate email or mobile", async (context) => {
  const lockedUser = makeUser({
    lockedUntil: new Date(Date.now() + 60_000),
    failedLoginAttempts: 5,
  });
  const users = [lockedUser];
  const api = await startAuthApi(context, users, []);
  const registration = {
    name: "New Patient",
    email: "new.patient@example.test",
    password: "Registration-Test!123",
    phone: "+1 555 0199",
    role: "patient",
    age: 30,
    gender: "prefer-not-to-say",
  };

  let response = await postJson(`${api}/auth/register`, registration);
  assert.equal(response.status, 201);
  const created = users.find((user) => user.email === registration.email);
  assert.equal(created.role, "patient");
  assert.equal(created.phoneIdentity, "15550199");

  response = await postJson(`${api}/auth/register`, { ...registration, phone: "+1 555 0188" });
  assert.equal(response.status, 409);
  assert.match((await response.json()).message, /email already exists/i);

  response = await postJson(`${api}/auth/register`, { ...registration, email: "other@example.test", phone: "+1-555-0199" });
  assert.equal(response.status, 409);
  assert.match((await response.json()).message, /mobile number already exists/i);

  response = await postJson(`${api}/auth/register`, { ...registration, email: "admin@example.test", phone: "+1 555 0177", role: "super_admin" });
  assert.equal(response.status, 400);
});

test("account unlock is restricted to platform administrators and audited", async (context) => {
  const admin = makeUser({ _id: adminId, email: "admin@example.test", role: "super_admin" });
  const lockedPatient = makeUser({
    _id: targetId,
    email: "locked.patient@example.test",
    failedLoginAttempts: 5,
    lockedUntil: new Date(Date.now() + 60_000),
    isActive: false,
  });
  const users = [admin, lockedPatient, makeUser({ _id: "507f1f77bcf86cd799439074", role: "patient" })];
  const auditEntries = [];
  const api = await startAuthApi(context, users, auditEntries);
  const adminToken = jwt.sign({ sub: adminId, role: "super_admin", tokenVersion: 0 }, process.env.JWT_SECRET);
  const patientToken = jwt.sign({ sub: users[2]._id, role: "patient", tokenVersion: 0 }, process.env.JWT_SECRET);
  const endpoint = `${api}/admin/users/${targetId}/unlock`;

  let response = await fetch(endpoint, { method: "PATCH", headers: { authorization: `Bearer ${patientToken}` } });
  assert.equal(response.status, 403);
  assert.equal(lockedPatient.failedLoginAttempts, 5);

  response = await fetch(endpoint, { method: "PATCH", headers: { authorization: `Bearer ${adminToken}` } });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.user.failedLoginAttempts, 0);
  assert.equal(result.user.lockedUntil, null);
  assert.equal(lockedPatient.failedLoginAttempts, 0);
  assert.equal(lockedPatient.lockedUntil, null);
  assert.equal(lockedPatient.isActive, false);
  assert.equal(auditEntries.at(-1).action, "user.account_unlocked");
  assert.equal(auditEntries.at(-1).actor, adminId);
  assert.equal(canAccessAdminRoute({ role: "hospital_admin" }, "PATCH", `/users/${targetId}/unlock`), false);
});

test("authentication validation and lock settings accept valid values and reject unsafe configuration", () => {
  const originalTestSetting = process.env.AUTH_TEST_LOCK_SETTING;
  process.env.AUTH_TEST_LOCK_SETTING = "7";
  assert.equal(authController.readPositiveIntegerSetting("AUTH_TEST_LOCK_SETTING", 5, 10), 7);
  process.env.AUTH_TEST_LOCK_SETTING = "0";
  assert.throws(() => authController.readPositiveIntegerSetting("AUTH_TEST_LOCK_SETTING", 5, 10), /positive integer/);
  if (originalTestSetting === undefined) delete process.env.AUTH_TEST_LOCK_SETTING;
  else process.env.AUTH_TEST_LOCK_SETTING = originalTestSetting;

  const credentials = { email: "patient@example.test", password: "password123" };
  assert.equal(loginSchema.safeParse({ ...credentials, portalRole: "patient" }).success, true);
  assert.equal(registrationSchema.safeParse({
    name: "Patient Name",
    email: "patient@example.test",
    password: "password123",
    phone: "+1 (555) 0100",
    role: "patient",
    age: 30,
    gender: "female",
  }).success, true);
  assert.equal(registrationSchema.safeParse({
    name: "Patient Name",
    email: "patient@example.test",
    password: "password123",
    phone: "not-a-phone",
    role: "patient",
    age: 30,
    gender: "female",
  }).success, false);
});
