export const PERMISSION_RESOURCES = Object.freeze([
  { key: "appointments", label: "Appointments" },
  { key: "admissions", label: "Admissions" },
  { key: "beds", label: "Beds" },
  { key: "departments", label: "Departments" },
  { key: "doctors", label: "Doctors" },
  { key: "emergencies", label: "Emergency requests" },
  { key: "hospitals", label: "Hospitals" },
  { key: "notifications", label: "Notifications" },
  { key: "patients", label: "Patients" },
  { key: "payments", label: "Payments" },
  { key: "reports", label: "Reports" },
  { key: "rooms", label: "Rooms" },
  { key: "settings", label: "Settings" },
  { key: "staff", label: "Staff" },
  { key: "audit_logs", label: "Audit logs" },
  { key: "records", label: "Medical records" },
  { key: "schedules", label: "Schedules" },
  { key: "permissions", label: "Permissions" },
]);

export const PERMISSION_ACTIONS = Object.freeze([
  { key: "view", label: "View" },
  { key: "create", label: "Create" },
  { key: "edit", label: "Edit" },
  { key: "delete", label: "Delete" },
  { key: "approve", label: "Approve" },
  { key: "export", label: "Export" },
]);

export const PERMISSION_KEYS = Object.freeze(PERMISSION_RESOURCES.flatMap(({ key }) =>
  PERMISSION_ACTIONS.map(({ key: action }) => `${key}.${action}`),
));

const permissions = (...values) => Object.freeze(values);

export const DEFAULT_ROLE_PERMISSIONS = Object.freeze({
  hospital_admin: permissions(
    "appointments.view", "appointments.edit", "appointments.export",
    "admissions.view", "admissions.edit", "admissions.approve",
    "beds.view", "beds.create", "beds.edit",
    "departments.view", "departments.create", "departments.edit", "departments.delete",
    "doctors.view", "doctors.create", "doctors.edit", "doctors.delete", "doctors.approve",
    "emergencies.view", "emergencies.edit",
    "hospitals.view", "hospitals.edit",
    "patients.view", "patients.create", "patients.edit", "patients.export",
    "payments.view", "payments.edit",
    "reports.view",
    "rooms.view", "rooms.create", "rooms.edit", "rooms.delete",
    "schedules.view", "schedules.create", "schedules.edit", "schedules.delete", "schedules.approve",
    "staff.view", "staff.create", "staff.edit",
  ),
  receptionist: permissions(
    "appointments.view", "appointments.edit",
    "admissions.view", "admissions.edit",
    "beds.view", "beds.edit",
    "emergencies.view",
    "notifications.view",
    "patients.view", "patients.create",
    "payments.view", "payments.edit",
    "rooms.view",
    "schedules.view",
  ),
  doctor: permissions(
    "appointments.view", "appointments.edit",
    "emergencies.view",
    "notifications.view",
    "patients.view",
    "records.view", "records.edit",
    "schedules.view", "schedules.edit",
  ),
  nurse: permissions(
    "appointments.view",
    "admissions.view", "admissions.edit", "admissions.approve",
    "beds.view", "beds.edit",
    "emergencies.view", "emergencies.edit",
  ),
  patient: permissions("appointments.view", "notifications.view", "patients.view", "records.view"),
});

export const HOSPITAL_STAFF_PERMISSION_CEILINGS = Object.freeze({
  nurse: DEFAULT_ROLE_PERMISSIONS.nurse,
});

const objectIdPattern = "[a-f\\d]{24}";
const adminRoutePermissions = [
  ["GET", /^\/queues\/live\/?$/, "reports.view"],
  ["GET", /^\/payments\/?$/, "payments.view"],
  ["PATCH", new RegExp(`^/payments/${objectIdPattern}/cash-collected/?$`, "i"), "payments.edit"],
  ["GET", /^\/medical-records\/overview\/?$/, "records.view"],
  ["GET", /^\/hospitals\/?$/, "hospitals.view"],
  ["GET", new RegExp(`^/hospitals/${objectIdPattern}/?$`, "i"), "hospitals.view"],
  ["POST", /^\/hospitals\/?$/, "hospitals.create"],
  ["PATCH", new RegExp(`^/hospitals/${objectIdPattern}/beds/?$`, "i"), "beds.edit"],
  ["PATCH", new RegExp(`^/hospitals/${objectIdPattern}/?$`, "i"), "hospitals.edit"],
  ["POST", new RegExp(`^/hospitals/${objectIdPattern}/(?:image|gallery|logo|cover-image)/?$`, "i"), "hospitals.edit"],
  ["POST", new RegExp(`^/hospitals/${objectIdPattern}/documents/?$`, "i"), "hospitals.create"],
  ["GET", new RegExp(`^/hospitals/${objectIdPattern}/documents/${objectIdPattern}/?$`, "i"), "hospitals.create"],
  ["DELETE", new RegExp(`^/hospitals/${objectIdPattern}/documents/${objectIdPattern}/?$`, "i"), "hospitals.create"],
  ["POST", new RegExp(`^/hospitals/${objectIdPattern}/submit/?$`, "i"), "hospitals.create"],
  ["POST", new RegExp(`^/hospitals/${objectIdPattern}/(?:approve|reject|suspend|activate)/?$`, "i"), "hospitals.approve"],
  ["POST", new RegExp(`^/hospitals/${objectIdPattern}/invite-admin/?$`, "i"), "staff.create"],
  ["POST", new RegExp(`^/hospitals/${objectIdPattern}/admins/${objectIdPattern}/resend-invite/?$`, "i"), "staff.create"],
  ["DELETE", new RegExp(`^/hospitals/${objectIdPattern}/?$`, "i"), "hospitals.delete"],
  ["GET", /^\/departments\/?$/, "departments.view"],
  ["POST", /^\/departments\/?$/, "departments.create"],
  ["POST", new RegExp(`^/departments/${objectIdPattern}/image/?$`, "i"), "departments.edit"],
  ["PATCH", new RegExp(`^/departments/${objectIdPattern}/?$`, "i"), "departments.edit"],
  ["DELETE", new RegExp(`^/departments/${objectIdPattern}/?$`, "i"), "departments.delete"],
  ["GET", /^\/bed-availability\/?$/, "beds.view"],
  ["GET", /^\/specializations\/?$/, "departments.view"],
  ["POST", /^\/specializations\/?$/, "departments.create"],
  ["PATCH", new RegExp(`^/specializations/${objectIdPattern}/?$`, "i"), "departments.edit"],
  ["GET", /^\/analytics\/?$/, "reports.view"],
  ["GET", /^\/users\/?$/, "staff.view"],
  ["POST", /^\/receptionists\/?$/, "staff.create"],
  ["POST", /^\/nurses\/?$/, "staff.create"],
  ["POST", /^\/hospital-admins\/?$/, "staff.create"],
  ["PATCH", new RegExp(`^/receptionists/${objectIdPattern}/hospital/?$`, "i"), "staff.edit"],
  ["GET", /^\/audit-logs\/?$/, "audit_logs.view"],
  ["GET", /^\/patients\/export\.csv\/?$/, "patients.export"],
  ["GET", /^\/patients\/?$/, "patients.view"],
  ["POST", /^\/patients\/?$/, "patients.create"],
  ["GET", new RegExp(`^/patients/${objectIdPattern}/?$`, "i"), "patients.view"],
  ["PATCH", new RegExp(`^/patients/${objectIdPattern}/?$`, "i"), "patients.edit"],
  ["PATCH", new RegExp(`^/users/${objectIdPattern}/status/?$`, "i"), "staff.edit"],
  ["PATCH", new RegExp(`^/users/${objectIdPattern}/unlock/?$`, "i"), "staff.edit"],
  ["GET", /^\/appointments\/export\.csv\/?$/, "appointments.export"],
  ["GET", /^\/appointments\/?$/, "appointments.view"],
  ["PATCH", new RegExp(`^/appointments/${objectIdPattern}/(?:status|reschedule)/?$`, "i"), "appointments.edit"],
  ["GET", /^\/doctors\/?$/, "doctors.view"],
  ["POST", /^\/doctors\/?$/, "doctors.create"],
  ["POST", new RegExp(`^/doctors/${objectIdPattern}/image/?$`, "i"), "doctors.edit"],
  ["PATCH", new RegExp(`^/doctors/${objectIdPattern}/approval/?$`, "i"), "doctors.approve"],
  ["PATCH", new RegExp(`^/doctors/${objectIdPattern}/?$`, "i"), "doctors.edit"],
  ["DELETE", new RegExp(`^/doctors/${objectIdPattern}/?$`, "i"), "doctors.delete"],
  ["GET", /^\/newsletter\/?$/, "notifications.view"],
  ["GET", /^\/permission-policies\/?$/, "permissions.view"],
  ["PUT", /^\/permission-policies\/[^/]+\/?$/, "permissions.edit"],
  ["GET", new RegExp(`^/users/${objectIdPattern}/permissions/?$`, "i"), "staff.view"],
  ["PUT", new RegExp(`^/users/${objectIdPattern}/permissions/?$`, "i"), "staff.edit"],
  ["POST", /^\/seed-sample-network\/?$/, "settings.create"],
];

export const CONFIGURABLE_ROLE_PERMISSION_CEILINGS = Object.freeze({
  hospital_admin: DEFAULT_ROLE_PERMISSIONS.hospital_admin,
  nurse: DEFAULT_ROLE_PERMISSIONS.nurse,
});

export function getAdminRoutePermission(method, path) {
  return adminRoutePermissions.find(([allowedMethod, route]) =>
    allowedMethod === method && route.test(path),
  )?.[2] || null;
}

export function defaultPermissionsForRole(role) {
  if (["super_admin", "admin", "staff_admin"].includes(role)) return PERMISSION_KEYS;
  return DEFAULT_ROLE_PERMISSIONS[role] || [];
}
