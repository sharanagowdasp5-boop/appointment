const platformAdminRoles = new Set(["staff_admin", "admin", "super_admin"]);
const objectIdPattern = "[a-f\\d]{24}";

const hospitalAdminRoutes = [
  ["GET", /^\/queues\/live\/?$/],
  ["GET", /^\/payments\/?$/],
  ["PATCH", new RegExp(`^/payments/${objectIdPattern}/cash-collected/?$`, "i")],
  ["GET", /^\/hospitals\/?$/],
  ["GET", new RegExp(`^/hospitals/${objectIdPattern}/?$`, "i")],
  ["PATCH", new RegExp(`^/hospitals/${objectIdPattern}/?$`, "i")],
  ["POST", new RegExp(`^/hospitals/${objectIdPattern}/(?:image|gallery)/?$`, "i")],
  ["PATCH", new RegExp(`^/hospitals/${objectIdPattern}/beds/?$`, "i")],
  ["GET", /^\/departments\/?$/],
  ["POST", /^\/departments\/?$/],
  ["PATCH", new RegExp(`^/departments/${objectIdPattern}/?$`, "i")],
  ["POST", new RegExp(`^/departments/${objectIdPattern}/image/?$`, "i")],
  ["DELETE", new RegExp(`^/departments/${objectIdPattern}/?$`, "i")],
  ["GET", /^\/analytics\/?$/],
  ["GET", /^\/users\/?$/],
  ["GET", new RegExp(`^/users/${objectIdPattern}/permissions/?$`, "i")],
  ["PUT", new RegExp(`^/users/${objectIdPattern}/permissions/?$`, "i")],
  ["POST", /^\/receptionists\/?$/],
  ["POST", /^\/nurses\/?$/],
  ["POST", /^\/nurses\/?$/],
  ["PATCH", new RegExp(`^/users/${objectIdPattern}/status/?$`, "i")],
  ["GET", /^\/patients\/?$/],
  ["GET", /^\/patients\/export\.csv\/?$/],
  ["GET", new RegExp(`^/patients/${objectIdPattern}/?$`, "i")],
  ["PATCH", new RegExp(`^/patients/${objectIdPattern}/?$`, "i")],
  ["GET", /^\/appointments\/?$/],
  ["GET", /^\/appointments\/export\.csv\/?$/],
  ["PATCH", new RegExp(`^/appointments/${objectIdPattern}/(?:status|reschedule)/?$`, "i")],
  ["GET", /^\/doctors\/?$/],
  ["POST", /^\/doctors\/?$/],
  ["POST", new RegExp(`^/doctors/${objectIdPattern}/image/?$`, "i")],
  ["PATCH", new RegExp(`^/doctors/${objectIdPattern}(?:/approval)?/?$`, "i")],
  ["DELETE", new RegExp(`^/doctors/${objectIdPattern}/?$`, "i")],
  ["GET", /^\/bed-availability\/?$/],
];

const nurseRoutes = [
  ["GET", /^\/appointments\/?$/],
  ["GET", /^\/bed-availability\/?$/],
];

export function isPlatformAdminRole(role) {
  return platformAdminRoles.has(role);
}

export function assignedHospitalId(user) {
  const hospital = user?.hospital;
  return hospital?._id?.toString?.() || hospital?.toString?.() || null;
}

export function canAccessAdminRoute(user, method, path) {
  if (isPlatformAdminRole(user?.role)) return true;
  if (user?.role === "receptionist") {
    return method === "PATCH" && new RegExp(`^/payments/${objectIdPattern}/cash-collected/?$`, "i").test(path);
  }
  if (user?.role === "nurse") {
    return nurseRoutes.some(([allowedMethod, route]) => allowedMethod === method && route.test(path));
  }
  if (user?.role !== "hospital_admin") return false;
  return hospitalAdminRoutes.some(([allowedMethod, route]) => allowedMethod === method && route.test(path));
}