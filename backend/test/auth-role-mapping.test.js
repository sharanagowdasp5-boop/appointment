import assert from "node:assert/strict";
import test from "node:test";
import bcrypt from "bcryptjs";
import express from "express";
import { User, ReceptionistAttendance } from "../src/models/index.js";
import { errorHandler } from "../src/middleware/index.js";
import authRouter from "../src/routes/auth.js";
import { normalizeUserRole } from "../src/controllers/auth.js";
import { profileSchema } from "../src/validators/auth.js";

const userId = "507f1f77bcf86cd799439061";
const hospitalId = "507f1f77bcf86cd799439062";
const password = "Role-Mapping-Test!123";

async function startAuthApi(context, fixtures) {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "auth-role-mapping-test-secret";
  context.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  context.mock.method(User, "findOne", (filter) => ({
    select: async () => fixtures.get(filter.email) || null,
  }));
  context.mock.method(ReceptionistAttendance, "create", async (entry) => entry);
  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRouter);
  app.use(errorHandler);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  context.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  return `http://127.0.0.1:${server.address().port}/api/auth/login`;
}

function makeUser(email, role, hospital) {
  return {
    _id: userId,
    name: "Portal Test User",
    email,
    role,
    hospital,
    isActive: true,
    passwordHash: "",
    failedLoginAttempts: 0,
    lockedUntil: null,
    tokenVersion: 0,
    savedRole: null,
    async save() { this.savedRole = this.role; },
  };
}

async function login(url, email, portalRole) {
  return fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email,
      password,
      portalRole,
      ...(portalRole === "receptionist" ? { shiftStartTime: "09:00" } : {}),
    }),
  });
}

test("the backend authenticates and returns the assigned role for all six staff and patient portals", async (context) => {
  const passwordHash = await bcrypt.hash(password, 4);
  const fixtures = new Map();
  const portalRoles = [
    ["patient", "patient", null],
    ["doctor", "doctor", null],
    ["nurse", "nurse", hospitalId],
    ["receptionist", "receptionist", hospitalId],
    ["hospital_admin", "hospital_admin", hospitalId],
    ["super_admin", "super_admin", null],
  ];
  for (const [email, role, hospital] of portalRoles) {
    const user = makeUser(`${email}@example.com`, role, hospital);
    user.passwordHash = passwordHash;
    fixtures.set(user.email, user);
  }
  const url = await startAuthApi(context, fixtures);

  for (const [email, expectedRole, expectedHospitalId] of portalRoles) {
    const response = await login(url, `${email}@example.com`, email);
    assert.equal(response.status, 200, `${email} portal should authenticate`);
    const result = await response.json();
    assert.equal(result.success, true);
    assert.equal(result.message, "Login successful");
    assert.equal(result.user.role, expectedRole);
    assert.equal(result.user.hospitalId, expectedHospitalId);
    assert.equal("passwordHash" in result.user, false);
    assert.ok(result.token);
  }
});

test("legacy role spellings normalize safely and mismatched or unassigned accounts are rejected", async (context) => {
  assert.equal(normalizeUserRole(" Super Admin "), "super_admin");
  assert.equal(normalizeUserRole("hospital-admin"), "hospital_admin");
  assert.equal(normalizeUserRole("staff_admin"), "super_admin");
  assert.equal(normalizeUserRole("unknown-role"), null);

  const passwordHash = await bcrypt.hash(password, 4);
  const legacyAdmin = makeUser("legacy-admin@example.com", "Super Admin", null);
  legacyAdmin.passwordHash = passwordHash;
  const wrongPortalDoctor = makeUser("wrong-portal@example.com", "doctor", null);
  wrongPortalDoctor.passwordHash = passwordHash;
  const unassignedHospitalAdmin = makeUser("unassigned@example.com", "hospital_admin", null);
  unassignedHospitalAdmin.passwordHash = passwordHash;
  const fixtures = new Map([
    [legacyAdmin.email, legacyAdmin],
    [wrongPortalDoctor.email, wrongPortalDoctor],
    [unassignedHospitalAdmin.email, unassignedHospitalAdmin],
  ]);
  const url = await startAuthApi(context, fixtures);

  const legacyResponse = await login(url, legacyAdmin.email, "super_admin");
  assert.equal(legacyResponse.status, 200);
  const legacyResult = await legacyResponse.json();
  assert.equal(legacyResult.user.role, "super_admin");
  assert.equal(legacyAdmin.savedRole, "super_admin");

  const mismatchResponse = await login(url, wrongPortalDoctor.email, "super_admin");
  assert.equal(mismatchResponse.status, 403);
  assert.match((await mismatchResponse.json()).message, /registered as Doctor/);

  const unassignedResponse = await login(url, unassignedHospitalAdmin.email, "hospital_admin");
  assert.equal(unassignedResponse.status, 403);
  assert.match((await unassignedResponse.json()).message, /not assigned to a hospital/);
  assert.equal(profileSchema.safeParse({ role: "super_admin" }).success, false);
});
