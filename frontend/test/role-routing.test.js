import assert from "node:assert/strict";
import test from "node:test";
import {
  getLoginDestination,
  getRoleDashboard,
  isAdminRole,
  isStaffRoleAllowedForPortal,
  STAFF_LOGIN_OPTIONS,
  STAFF_LOGIN_ROLES,
} from "../src/services/roleRouting.js";

test("authenticated users are routed to their role dashboard", () => {
  assert.equal(getRoleDashboard("patient"), "/patient");
  assert.equal(getRoleDashboard("doctor"), "/dashboard");
  assert.equal(getRoleDashboard("receptionist"), "/reception");
  assert.equal(getRoleDashboard("toString"), "/");
  assert.equal(getRoleDashboard("unknown"), "/");
  for (const role of ["staff_admin", "admin", "hospital_admin", "super_admin"]) {
    assert.equal(getRoleDashboard(role), "/admin");
    assert.equal(isAdminRole(role), true);
  }
});

test("login honors an intended page except when using the staff portal", () => {
  assert.equal(getLoginDestination("doctor", { requestedPath: "/profile" }), "/profile");
  assert.equal(getLoginDestination("hospital_admin", { requestedPath: "/profile", staffLogin: true }), "/admin");
  assert.equal(getLoginDestination("receptionist", { staffLogin: true }), "/reception");
  assert.ok(STAFF_LOGIN_ROLES.includes("doctor"));
  assert.ok(STAFF_LOGIN_ROLES.includes("receptionist"));
  assert.ok(STAFF_LOGIN_ROLES.includes("hospital_admin"));
  assert.equal(STAFF_LOGIN_ROLES.includes("super_admin"), false);
  assert.equal(STAFF_LOGIN_ROLES.includes("patient"), false);
});

test("staff portal selection matches account roles without exposing super admin", () => {
  assert.deepEqual(STAFF_LOGIN_OPTIONS.map(({ value }) => value), ["doctor", "receptionist", "hospital_admin"]);
  assert.equal(isStaffRoleAllowedForPortal("patient", "patient"), true);
  assert.equal(isStaffRoleAllowedForPortal("doctor", "doctor"), true);
  assert.equal(isStaffRoleAllowedForPortal("receptionist", "receptionist"), true);
  assert.equal(isStaffRoleAllowedForPortal("staff_admin", "hospital_admin"), true);
  assert.equal(isStaffRoleAllowedForPortal("super_admin", "hospital_admin"), false);
  assert.equal(isStaffRoleAllowedForPortal("doctor", "receptionist"), false);
  assert.equal(STAFF_LOGIN_ROLES.includes("super_admin"), false);
});
