import { z } from "zod";
import { PERMISSION_KEYS } from "../constants/permissions.js";

const permissionList = z.array(z.enum(PERMISSION_KEYS)).max(PERMISSION_KEYS.length)
  .refine((permissions) => new Set(permissions).size === permissions.length, "Permissions must not contain duplicates.");

export const rolePermissionPolicySchema = z.object({
  permissions: permissionList,
}).strict();

export const userPermissionOverrideSchema = z.object({
  permissions: permissionList.nullable(),
}).strict();
