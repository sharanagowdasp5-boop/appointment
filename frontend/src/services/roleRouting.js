const ROLE_DASHBOARDS = Object.freeze({
  patient: "/patient",
  doctor: "/dashboard",
  receptionist: "/reception",
  staff_admin: "/admin",
  admin: "/admin",
  hospital_admin: "/admin",
  super_admin: "/admin",
});

export const ADMIN_ROLES = Object.freeze(["staff_admin", "admin", "hospital_admin", "super_admin"]);
export const STAFF_LOGIN_OPTIONS = Object.freeze([
  { value: "doctor", label: "Doctor" },
  { value: "receptionist", label: "Receptionist" },
  { value: "hospital_admin", label: "Hospital Admin" },
]);
export const STAFF_LOGIN_ROLES = Object.freeze(["doctor", "receptionist", "staff_admin", "admin", "hospital_admin"]);
const STAFF_PORTAL_ACCOUNT_ROLES = Object.freeze({
  patient: ["patient"],
  doctor: ["doctor"],
  receptionist: ["receptionist"],
  hospital_admin: ["staff_admin", "admin", "hospital_admin"],
});

export function isAdminRole(role) {
  return ADMIN_ROLES.includes(role);
}

export function isStaffRoleAllowedForPortal(role, portalRole) {
  return STAFF_PORTAL_ACCOUNT_ROLES[portalRole]?.includes(role) || false;
}

export function getRoleDashboard(role) {
  return Object.hasOwn(ROLE_DASHBOARDS, role) ? ROLE_DASHBOARDS[role] : "/";
}

export function getLoginDestination(role, { requestedPath, staffLogin = false } = {}) {
  return staffLogin ? getRoleDashboard(role) : requestedPath || getRoleDashboard(role);
}
