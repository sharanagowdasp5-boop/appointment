import assert from "node:assert/strict";
import test from "node:test";
import { canAccessAdminRoute, isPlatformAdminRole } from "../src/helpers/role-access.js";

const hospitalId = "507f1f77bcf86cd799439042";
const appointmentId = "507f1f77bcf86cd799439043";

test("platform administrator roles retain platform-wide admin access", () => {
  for (const role of ["super_admin", "admin", "staff_admin"]) {
    assert.equal(isPlatformAdminRole(role), true);
    assert.equal(canAccessAdminRoute({ role }, "GET", "/audit-logs"), true);
    assert.equal(canAccessAdminRoute({ role }, "POST", "/hospitals"), true);
  }
});

test("hospital administrators receive only the scoped management API surface", () => {
  const user = { role: "hospital_admin", hospital: hospitalId };
  assert.equal(canAccessAdminRoute(user, "GET", "/hospitals"), true);
  assert.equal(canAccessAdminRoute(user, "PATCH", `/appointments/${appointmentId}/status`), true);
  assert.equal(canAccessAdminRoute(user, "POST", "/receptionists"), true);
  assert.equal(canAccessAdminRoute(user, "POST", "/nurses"), true);
  assert.equal(canAccessAdminRoute(user, "GET", "/audit-logs"), false);
  assert.equal(canAccessAdminRoute(user, "POST", "/hospitals"), false);
  assert.equal(canAccessAdminRoute(user, "PATCH", `/receptionists/${appointmentId}/hospital`), false);
  assert.equal(canAccessAdminRoute(user, "PATCH", `/users/${appointmentId}/unlock`), false);
  assert.equal(canAccessAdminRoute(user, "GET", "/medical-records/overview"), false);
});

test("receptionists can access only the cash collection action in admin APIs", () => {
  const user = { role: "receptionist", hospital: hospitalId };
  assert.equal(canAccessAdminRoute(user, "PATCH", `/payments/${appointmentId}/cash-collected`), true);
  assert.equal(canAccessAdminRoute(user, "GET", "/payments"), false);
  assert.equal(canAccessAdminRoute(user, "GET", "/users"), false);
});

test("nurses can view only their hospital's operational admin data", () => {
  const user = { role: "nurse", hospital: hospitalId };
  assert.equal(canAccessAdminRoute(user, "GET", "/appointments"), true);
  assert.equal(canAccessAdminRoute(user, "GET", "/bed-availability"), true);
  assert.equal(canAccessAdminRoute(user, "GET", "/patients"), false);
  assert.equal(canAccessAdminRoute(user, "GET", "/audit-logs"), false);
  assert.equal(canAccessAdminRoute(user, "PATCH", `/appointments/${appointmentId}/status`), false);
});
