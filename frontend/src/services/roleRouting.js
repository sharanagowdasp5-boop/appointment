const ROLE_DASHBOARDS = Object.freeze({
  patient: "/patient",
  doctor: "/dashboard",
  nurse: "/nurse/dashboard",
  receptionist: "/reception",
  hospital_admin: "/hospital-admin/dashboard",
  super_admin: "/admin/dashboard",
});

const ROLE_ALIASES = Object.freeze({
  patient: "patient",
  doctor: "doctor",
  nurse: "nurse",
  receptionist: "receptionist",
  hospital_admin: "hospital_admin",
  hospitaladmin: "hospital_admin",
  super_admin: "super_admin",
  superadmin: "super_admin",
  staff_admin: "super_admin",
  staffadmin: "super_admin",
  admin: "super_admin",
});

export const ADMIN_ROLES = Object.freeze(["hospital_admin", "super_admin"]);
export const PLATFORM_ADMIN_ROLES = Object.freeze(["super_admin"]);
export const STAFF_LOGIN_OPTIONS = Object.freeze([
  { value: "doctor", label: "Doctor" },
  { value: "nurse", label: "Nurse" },
  { value: "receptionist", label: "Receptionist" },
  { value: "hospital_admin", label: "Hospital Admin" },
  { value: "super_admin", label: "Super Admin" },
]);
export const STAFF_LOGIN_ROLES = Object.freeze(["doctor", "nurse", "receptionist", "staff_admin", "admin", "hospital_admin", "super_admin"]);

export function normalizeUserRole(role) {
  const key = String(role || "").normalize("NFKC").trim().toLowerCase().replace(/[\s-]+/g, "_");
  return ROLE_ALIASES[key] || null;
}

export function isAdminRole(role) {
  return ADMIN_ROLES.includes(normalizeUserRole(role));
}

export function isPlatformAdminRole(role) {
  return PLATFORM_ADMIN_ROLES.includes(normalizeUserRole(role));
}

export function isStaffRoleAllowedForPortal(role, portalRole) {
  const assignedRole = normalizeUserRole(role);
  return Boolean(assignedRole && assignedRole === normalizeUserRole(portalRole));
}

export function getRoleDashboard(role) {
  const normalizedRole = normalizeUserRole(role);
  return normalizedRole ? ROLE_DASHBOARDS[normalizedRole] : "/";
}

export function getLoginDestination(role, { requestedPath, staffLogin = false } = {}) {
  return staffLogin ? getRoleDashboard(role) : requestedPath || getRoleDashboard(role);
}
