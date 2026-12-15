import { CONFIGURABLE_ROLE_PERMISSION_CEILINGS, DEFAULT_ROLE_PERMISSIONS, HOSPITAL_STAFF_PERMISSION_CEILINGS, PERMISSION_KEYS, defaultPermissionsForRole } from "../constants/permissions.js";
import { RolePermissionPolicy } from "../models/index.js";
import { AppError, asyncHandler } from "../middleware/index.js";

const roleAliases = Object.freeze({
  admin: "super_admin",
  staff_admin: "super_admin",
  hospitaladmin: "hospital_admin",
  superadmin: "super_admin",
});

export function normalizePermissionRole(role) {
  const key = String(role || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  return roleAliases[key] || key;
}

export async function permissionsForUser(user) {
  const role = normalizePermissionRole(user?.role);
  if (["super_admin", "admin", "staff_admin"].includes(role)) return PERMISSION_KEYS;
  const staffCeiling = HOSPITAL_STAFF_PERMISSION_CEILINGS[role];
  if (Array.isArray(user?.permissionOverrides)) {
    return staffCeiling ? user.permissionOverrides.filter((permission) => staffCeiling.includes(permission)) : user.permissionOverrides;
  }

  const policy = await RolePermissionPolicy.findOne({ role }).select("permissions").lean();
  const permissions = policy?.permissions || defaultPermissionsForRole(role) || DEFAULT_ROLE_PERMISSIONS[role] || [];
  const roleCeiling = CONFIGURABLE_ROLE_PERMISSION_CEILINGS[role];
  return roleCeiling ? permissions.filter((permission) => roleCeiling.includes(permission)) : permissions;
}

export async function userHasPermission(user, permission) {
  const permissions = await permissionsForUser(user);
  return permissions.includes(permission);
}

export function requirePermission(permission, roles = null) {
  return asyncHandler(async (request, _response, next) => {
    if (roles && !roles.includes(request.user?.role)) return next();
    if (!await userHasPermission(request.user, permission)) {
      throw new AppError(403, "You don’t have permission to perform this action.");
    }
    return next();
  });
}
