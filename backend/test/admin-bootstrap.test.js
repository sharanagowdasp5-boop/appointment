import assert from "node:assert/strict";
import test from "node:test";
import bcrypt from "bcryptjs";
import express from "express";
import jwt from "jsonwebtoken";
import { AuditLog, User } from "../src/models/index.js";
import { errorHandler } from "../src/middleware/index.js";
import { ensureInitialEnvSuperAdmin } from "../src/controllers/auth.js";

const originalJwtSecret = process.env.JWT_SECRET;
const originalAdminEmail = process.env.ADMIN_EMAIL;
const originalAdminPassword = process.env.ADMIN_PASSWORD;
const originalAdminName = process.env.ADMIN_NAME;

process.env.JWT_SECRET = "admin-bootstrap-test-secret-value-1234";
delete process.env.ADMIN_EMAIL;
delete process.env.ADMIN_PASSWORD;
delete process.env.ADMIN_NAME;

const { default: authRouter } = await import("../src/routes/auth.js");

const STRONG_PASSWORD = "Strong-Admin-Password!2026";
let requestIpCounter = 1;

function nextClientIp() {
  requestIpCounter += 1;
  return `10.0.0.${requestIpCounter}`;
}

function restoreAdminEnv() {
  if (originalAdminEmail === undefined) delete process.env.ADMIN_EMAIL;
  else process.env.ADMIN_EMAIL = originalAdminEmail;
  if (originalAdminPassword === undefined) delete process.env.ADMIN_PASSWORD;
  else process.env.ADMIN_PASSWORD = originalAdminPassword;
  if (originalAdminName === undefined) delete process.env.ADMIN_NAME;
  else process.env.ADMIN_NAME = originalAdminName;
}

test.after(() => {
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalJwtSecret;
  restoreAdminEnv();
});

async function startBootstrapApi(context, initialUsers = [], options = {}) {
  const users = [...initialUsers];
  const auditEntries = [];
  let idCounter = 1;

  context.mock.method(User, "exists", async (filter = {}) => {
    if (filter.role?.$in) {
      const match = users.find((user) => filter.role.$in.includes(user.role));
      return match ? { _id: match._id } : null;
    }
    if (filter.email) {
      const match = users.find((user) => user.email === filter.email);
      return match ? { _id: match._id } : null;
    }
    return null;
  });

  context.mock.method(User, "countDocuments", async (filter = {}) => {
    if (filter.role?.$in) {
      return users.filter((user) => filter.role.$in.includes(user.role)).length;
    }
    return users.length;
  });

  context.mock.method(User, "create", async (doc) => {
    if (options.simulateBootstrapRace) {
      const duplicateError = new Error("E11000 duplicate key error");
      duplicateError.code = 11000;
      duplicateError.keyPattern = { bootstrapKey: 1 };
      throw duplicateError;
    }
    if (doc.bootstrapKey && users.some((user) => user.bootstrapKey === doc.bootstrapKey)) {
      const duplicateError = new Error("E11000 duplicate key error");
      duplicateError.code = 11000;
      duplicateError.keyPattern = { bootstrapKey: 1 };
      throw duplicateError;
    }
    if (users.some((user) => user.email === doc.email)) {
      const duplicateError = new Error("E11000 duplicate key error");
      duplicateError.code = 11000;
      duplicateError.keyPattern = { email: 1 };
      throw duplicateError;
    }
    const created = {
      _id: `507f1f77bcf86cd7994391${String(idCounter++).padStart(2, "0")}`,
      tokenVersion: 0,
      hospital: null,
      phone: "",
      ...doc,
    };
    users.push(created);
    return created;
  });

  context.mock.method(User, "deleteOne", async (filter) => {
    const index = users.findIndex((user) => user._id.toString() === filter._id.toString());
    if (index >= 0) users.splice(index, 1);
    return { deletedCount: index >= 0 ? 1 : 0 };
  });

  context.mock.method(AuditLog, "create", async (entry) => {
    auditEntries.push(entry);
    return entry;
  });

  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json());
  app.use("/api/auth", authRouter);
  app.use(errorHandler);

  const server = await new Promise((resolve) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });
  context.after(() => new Promise((resolve) => server.close(resolve)));

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  return { baseUrl, users, auditEntries };
}

test("User schema enforces a sparse unique index on bootstrapKey", () => {
  const index = User.schema.indexes().find(([keys]) => keys.bootstrapKey === 1);
  assert.ok(index, "Expected bootstrapKey index on User schema");
  assert.equal(index[1].unique, true);
  assert.equal(index[1].sparse, true);
});

test("GET /api/auth/admin-setup-status is true only when no platform admin exists and env admin is unset", async (context) => {
  delete process.env.ADMIN_EMAIL;
  delete process.env.ADMIN_PASSWORD;

  const { baseUrl, users } = await startBootstrapApi(context, [
    { _id: "507f1f77bcf86cd799439001", email: "patient@example.test", role: "patient" },
    { _id: "507f1f77bcf86cd799439002", email: "hadmin@example.test", role: "hospital_admin" },
  ]);

  let response = await fetch(`${baseUrl}/api/auth/admin-setup-status`, {
    headers: { "X-Forwarded-For": nextClientIp() },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { canBootstrap: true });
  assert.equal(response.headers.get("cache-control"), "no-store");

  process.env.ADMIN_EMAIL = "env-admin@example.test";
  process.env.ADMIN_PASSWORD = STRONG_PASSWORD;
  response = await fetch(`${baseUrl}/api/auth/admin-setup-status`, {
    headers: { "X-Forwarded-For": nextClientIp() },
  });
  assert.deepEqual(await response.json(), { canBootstrap: false });

  delete process.env.ADMIN_EMAIL;
  delete process.env.ADMIN_PASSWORD;
  users.push({ _id: "507f1f77bcf86cd799439003", email: "existing@example.test", role: "super_admin" });
  response = await fetch(`${baseUrl}/api/auth/admin-setup-status`, {
    headers: { "X-Forwarded-For": nextClientIp() },
  });
  assert.deepEqual(await response.json(), { canBootstrap: false });
});

test("POST /api/auth/admin-setup creates the first Super Admin once, hashes password, and locks permanently", async (context) => {
  delete process.env.ADMIN_EMAIL;
  delete process.env.ADMIN_PASSWORD;

  const { baseUrl, users, auditEntries } = await startBootstrapApi(context);

  const first = await fetch(`${baseUrl}/api/auth/admin-setup`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": nextClientIp() },
    body: JSON.stringify({
      name: "Initial Admin",
      email: "Admin@Example.Test",
      password: STRONG_PASSWORD,
    }),
  });
  assert.equal(first.status, 201);
  const firstBody = await first.json();
  assert.equal(firstBody.user.role, "super_admin");
  assert.equal(firstBody.user.email, "admin@example.test");
  assert.equal("passwordHash" in firstBody.user, false);
  assert.ok(firstBody.token);

  const claims = jwt.verify(firstBody.token, process.env.JWT_SECRET);
  assert.equal(claims.role, "super_admin");

  assert.equal(users.length, 1);
  assert.notEqual(users[0].passwordHash, STRONG_PASSWORD);
  assert.equal(await bcrypt.compare(STRONG_PASSWORD, users[0].passwordHash), true);
  assert.equal(users[0].bootstrapKey, "initial-super-admin");
  assert.equal(auditEntries.length, 1);
  assert.equal(auditEntries[0].action, "auth.super_admin_bootstrapped");

  const statusAfter = await fetch(`${baseUrl}/api/auth/admin-setup-status`, {
    headers: { "X-Forwarded-For": nextClientIp() },
  });
  assert.deepEqual(await statusAfter.json(), { canBootstrap: false });

  const second = await fetch(`${baseUrl}/api/auth/admin-setup`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": nextClientIp() },
    body: JSON.stringify({
      name: "Second Admin",
      email: "second@example.test",
      password: STRONG_PASSWORD,
    }),
  });
  assert.equal(second.status, 403);
  assert.equal(users.length, 1);
});

test("POST /api/auth/admin-setup rejects weak passwords, extra fields, duplicate emails, env-configured admins, and duplicate bootstrap race", async (context) => {
  delete process.env.ADMIN_EMAIL;
  delete process.env.ADMIN_PASSWORD;

  const { baseUrl, users } = await startBootstrapApi(context, [
    { _id: "507f1f77bcf86cd799439010", email: "taken@example.test", role: "patient" },
  ]);

  const weak = await fetch(`${baseUrl}/api/auth/admin-setup`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": nextClientIp() },
    body: JSON.stringify({ name: "Admin", email: "new@example.test", password: "short" }),
  });
  assert.equal(weak.status, 400);

  const extraField = await fetch(`${baseUrl}/api/auth/admin-setup`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": nextClientIp() },
    body: JSON.stringify({ name: "Admin", email: "new@example.test", password: STRONG_PASSWORD, role: "super_admin" }),
  });
  assert.equal(extraField.status, 400);

  const duplicateEmail = await fetch(`${baseUrl}/api/auth/admin-setup`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": nextClientIp() },
    body: JSON.stringify({ name: "Admin", email: "taken@example.test", password: STRONG_PASSWORD }),
  });
  assert.equal(duplicateEmail.status, 409);

  process.env.ADMIN_EMAIL = "configured@example.test";
  process.env.ADMIN_PASSWORD = STRONG_PASSWORD;
  const blockedByEnv = await fetch(`${baseUrl}/api/auth/admin-setup`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": nextClientIp() },
    body: JSON.stringify({ name: "Admin", email: "new@example.test", password: STRONG_PASSWORD }),
  });
  assert.equal(blockedByEnv.status, 403);
  assert.equal(users.length, 1);

  delete process.env.ADMIN_EMAIL;
  delete process.env.ADMIN_PASSWORD;
  context.mock.restoreAll();
  const raceApi = await startBootstrapApi(context, [], { simulateBootstrapRace: true });
  const raceResponse = await fetch(`${raceApi.baseUrl}/api/auth/admin-setup`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": nextClientIp() },
    body: JSON.stringify({ name: "Admin", email: "race@example.test", password: STRONG_PASSWORD }),
  });
  assert.equal(raceResponse.status, 403);
});

test("POST /api/auth/register still rejects super_admin role", async (context) => {
  const { baseUrl } = await startBootstrapApi(context);
  const response = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": nextClientIp() },
    body: JSON.stringify({
      role: "super_admin",
      name: "Blocked",
      email: "blocked@example.test",
      password: STRONG_PASSWORD,
      phone: "+1 555 0100",
    }),
  });
  assert.equal(response.status, 400);
});

test("ensureInitialEnvSuperAdmin provisions once without overwriting existing admins or weak configs", async (context) => {
  const { users } = await startBootstrapApi(context, [
    { _id: "507f1f77bcf86cd799439020", email: "patient@example.test", role: "patient" },
  ]);

  process.env.ADMIN_EMAIL = "env@example.test";
  process.env.ADMIN_PASSWORD = "too-weak-password";
  assert.deepEqual(await ensureInitialEnvSuperAdmin(), { status: "invalid_config" });

  process.env.ADMIN_EMAIL = "patient@example.test";
  process.env.ADMIN_PASSWORD = STRONG_PASSWORD;
  assert.deepEqual(await ensureInitialEnvSuperAdmin(), { status: "email_conflict" });

  process.env.ADMIN_EMAIL = "env@example.test";
  process.env.ADMIN_PASSWORD = STRONG_PASSWORD;
  process.env.ADMIN_NAME = "Env Admin";
  assert.deepEqual(await ensureInitialEnvSuperAdmin(), { status: "created" });
  const created = users.find((user) => user.email === "env@example.test");
  assert.equal(created?.role, "super_admin");
  assert.equal(await bcrypt.compare(STRONG_PASSWORD, created.passwordHash), true);

  process.env.ADMIN_PASSWORD = "Different-Strong-Password!9999";
  assert.deepEqual(await ensureInitialEnvSuperAdmin(), { status: "skipped_exists" });
  assert.equal(await bcrypt.compare(STRONG_PASSWORD, created.passwordHash), true);

  delete process.env.ADMIN_EMAIL;
  delete process.env.ADMIN_PASSWORD;
  delete process.env.ADMIN_NAME;
});
