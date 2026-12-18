import { CONFIGURABLE_ROLE_PERMISSION_CEILINGS, DEFAULT_ROLE_PERMISSIONS, HOSPITAL_STAFF_PERMISSION_CEILINGS, PERMISSION_ACTIONS, PERMISSION_RESOURCES } from "../constants/permissions.js";
import { AppError } from "../middleware/index.js";
import { AuditLog, RolePermissionPolicy, User } from "../models/index.js";
import { normalizePermissionRole, permissionsForUser } from "../helpers/permissions.js";

const configurableRoles = ["hospital_admin", "nurse"];
const platformAdminRoles = new Set(["super_admin", "admin", "staff_admin"]);

function isPlatformAdmin(user) {
  return platformAdminRoles.has(user.role);
}

function sameHospital(first, second) {
  const firstId = first?.hospital?._id?.toString?.() || first?.hospital?.toString?.();
  const secondId = second?.hospital?._id?.toString?.() || second?.hospital?.toString?.();
  return Boolean(firstId && secondId && firstId === secondId);
}

async function writePermissionAudit(request, action, resourceId, metadata) {
  await AuditLog.create({
    actor: request.user._id,
    action,
    resourceType: "UserPermission",
    ...(resourceId ? { resourceId } : {}),
    metadata,
  });
}

export async function listRolePermissionPolicies(_request, response) {
  const policies = await RolePermissionPolicy.find({}).select("role permissions updatedAt").lean();
  const savedPolicies = new Map(policies.map((policy) => [policy.role, policy]));
  return response.json({
    resources: PERMISSION_RESOURCES,
    actions: PERMISSION_ACTIONS,
    roles: configurableRoles.map((role) => {
      const saved = savedPolicies.get(role);
      const availablePermissions = CONFIGURABLE_ROLE_PERMISSION_CEILINGS[role] || [];
      return {
        role,
        permissions: (saved?.permissions || DEFAULT_ROLE_PERMISSIONS[role] || [])
          .filter((permission) => availablePermissions.includes(permission)),
        availablePermissions,
        isCustomized: Boolean(saved),
        updatedAt: saved?.updatedAt || null,
      };
    }),
  });
}

export async function updateRolePermissionPolicy(request, response) {
  const role = normalizePermissionRole(request.params.role);
  if (!configurableRoles.includes(role)) throw new AppError(400, "Choose a configurable account role.");
  const allowedPermissions = CONFIGURABLE_ROLE_PERMISSION_CEILINGS[role];
  if (request.body.permissions.some((permission) => !allowedPermissions.includes(permission))) {
    throw new AppError(403, "Those permissions exceed the role’s permitted access.");
  }

  const policy = await RolePermissionPolicy.findOneAndUpdate(
    { role },
    { $set: { permissions: request.body.permissions, updatedBy: request.user._id } },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
  ).select("role permissions updatedAt");
  await writePermissionAudit(request, "permissions.role_policy_updated", policy._id, {
    role,
    permissionCount: policy.permissions.length,
  });
  return response.json({ role: policy.role, permissions: policy.permissions, updatedAt: policy.updatedAt });
}

async function findManagedStaff(request) {
  const id = request.params.id;
  const user = await User.findById(id).select("name email role hospital +permissionOverrides");
  if (!user || !HOSPITAL_STAFF_PERMISSION_CEILINGS[user.role]) {
    throw new AppError(404, "Hospital staff account was not found.");
  }
  if (!isPlatformAdmin(request.user) && (request.user.role !== "hospital_admin" || !sameHospital(user, request.user))) {
    throw new AppError(404, "Hospital staff account was not found.");
  }
  return user;
}

export async function getStaffPermissionOverride(request, response) {
  const user = await findManagedStaff(request);
  const availablePermissions = HOSPITAL_STAFF_PERMISSION_CEILINGS[user.role];
  const effective = await permissionsForUser(user);
  return response.json({
    resources: PERMISSION_RESOURCES,
    actions: PERMISSION_ACTIONS,
    user: { id: user._id, name: user.name, email: user.email, role: user.role },
    permissions: effective.filter((permission) => availablePermissions.includes(permission)),
    availablePermissions,
    hasOverride: Array.isArray(user.permissionOverrides),
  });
}

export async function updateStaffPermissionOverride(request, response) {
  const user = await findManagedStaff(request);
  const allowed = new Set(HOSPITAL_STAFF_PERMISSION_CEILINGS[user.role]);
  const requested = request.body.permissions;
  if (requested && requested.some((permission) => !allowed.has(permission))) {
    throw new AppError(403, "Those permissions exceed the staff role’s permitted hospital access.");
  }

  if (requested === null) user.set("permissionOverrides", undefined);
  else user.permissionOverrides = requested;
  await user.save();

  await writePermissionAudit(request, "permissions.staff_override_updated", user._id, {
    role: user.role,
    permissionCount: requested?.length ?? DEFAULT_ROLE_PERMISSIONS[user.role]?.length ?? 0,
    resetToRoleDefault: requested === null,
  });
  const availablePermissions = HOSPITAL_STAFF_PERMISSION_CEILINGS[user.role];
  const effective = await permissionsForUser(user);
  return response.json({
    resources: PERMISSION_RESOURCES,
    actions: PERMISSION_ACTIONS,
    user: { id: user._id, name: user.name, email: user.email, role: user.role },
    permissions: effective.filter((permission) => availablePermissions.includes(permission)),
    availablePermissions,
    hasOverride: Array.isArray(user.permissionOverrides),
  });
}
