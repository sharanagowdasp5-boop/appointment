import assert from "node:assert/strict";
import test from "node:test";
import {
  getLoginDestination,
  getRoleDashboard,
  isAdminRole,
  isStaffRoleAllowedForPortal,
  normalizeUserRole,
  STAFF_LOGIN_OPTIONS,
  STAFF_LOGIN_ROLES,
} from "../src/services/roleRouting.js";

test("authenticated users are routed to their role dashboard", () => {
  assert.equal(getRoleDashboard("patient"), "/patient");
  assert.equal(getRoleDashboard("doctor"), "/dashboard");
  assert.equal(getRoleDashboard("nurse"), "/nurse/dashboard");
  assert.equal(getRoleDashboard("receptionist"), "/reception");
  assert.equal(getRoleDashboard("hospital_admin"), "/hospital-admin/dashboard");
  assert.equal(getRoleDashboard("super_admin"), "/admin/dashboard");
  assert.equal(getRoleDashboard("Super Admin"), "/admin/dashboard");
  assert.equal(getRoleDashboard("staff-admin"), "/admin/dashboard");
  assert.equal(getRoleDashboard("toString"), "/");
  assert.equal(getRoleDashboard("unknown"), "/");
  for (const role of ["staff_admin", "admin", "hospital_admin", "super_admin"]) {
    assert.equal(isAdminRole(role), true);
  }
});

test("login honors an intended page except when using the staff portal", () => {
  assert.equal(getLoginDestination("doctor", { requestedPath: "/profile" }), "/profile");
  assert.equal(getLoginDestination("hospital_admin", { requestedPath: "/profile", staffLogin: true }), "/hospital-admin/dashboard");
  assert.equal(getLoginDestination("super_admin", { staffLogin: true }), "/admin/dashboard");
  assert.equal(getLoginDestination("receptionist", { staffLogin: true }), "/reception");
  assert.equal(getLoginDestination("nurse", { staffLogin: true }), "/nurse/dashboard");
  assert.ok(STAFF_LOGIN_ROLES.includes("doctor"));
  assert.ok(STAFF_LOGIN_ROLES.includes("nurse"));
  assert.ok(STAFF_LOGIN_ROLES.includes("receptionist"));
  assert.ok(STAFF_LOGIN_ROLES.includes("hospital_admin"));
  assert.ok(STAFF_LOGIN_ROLES.includes("super_admin"));
  assert.equal(STAFF_LOGIN_ROLES.includes("patient"), false);
});

test("staff portal selection includes a distinct platform administrator portal", () => {
  assert.deepEqual(STAFF_LOGIN_OPTIONS.map(({ value }) => value), ["doctor", "nurse", "receptionist", "hospital_admin", "super_admin"]);
  assert.equal(isStaffRoleAllowedForPortal("patient", "patient"), true);
  assert.equal(isStaffRoleAllowedForPortal("doctor", "doctor"), true);
  assert.equal(isStaffRoleAllowedForPortal("nurse", "nurse"), true);
  assert.equal(isStaffRoleAllowedForPortal("receptionist", "receptionist"), true);
  assert.equal(isStaffRoleAllowedForPortal("staff_admin", "hospital_admin"), false);
  assert.equal(isStaffRoleAllowedForPortal("staff_admin", "super_admin"), true);
  assert.equal(isStaffRoleAllowedForPortal("admin", "super_admin"), true);
  assert.equal(isStaffRoleAllowedForPortal("super_admin", "super_admin"), true);
  assert.equal(isStaffRoleAllowedForPortal("Super Admin", "super_admin"), true);
  assert.equal(isStaffRoleAllowedForPortal("hospital-admin", "hospital_admin"), true);
  assert.equal(isStaffRoleAllowedForPortal("super_admin", "hospital_admin"), false);
  assert.equal(isStaffRoleAllowedForPortal("doctor", "receptionist"), false);
  assert.equal(normalizeUserRole("staff_admin"), "super_admin");
  assert.equal(normalizeUserRole("unknown-role"), null);
  assert.ok(STAFF_LOGIN_ROLES.includes("super_admin"));
});
