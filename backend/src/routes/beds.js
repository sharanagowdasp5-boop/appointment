import { Router } from "express";
import { assignBed, createBed, dischargeBed, listBedOptions, listBeds, updateBed } from "../controllers/beds.js";
import { asyncHandler, authorize, requireAuth, validate } from "../middleware/index.js";
import { requirePermission } from "../helpers/permissions.js";
import { bedListQuerySchema, createBedSchema, updateBedSchema } from "../validators/bed-management.js";

const router = Router();
const managementRoles = ["staff_admin", "admin", "super_admin", "hospital_admin"];

router.use(requireAuth);
router.get("/options", authorize(...managementRoles, "receptionist", "nurse"), requirePermission("beds.view", ["hospital_admin", "nurse"]), asyncHandler(listBedOptions));
router.get("/", authorize(...managementRoles, "receptionist", "nurse"), requirePermission("beds.view", ["hospital_admin", "nurse"]), validate(bedListQuerySchema, "query"), asyncHandler(listBeds));
router.post("/", authorize(...managementRoles), requirePermission("beds.create", ["hospital_admin"]), validate(createBedSchema), asyncHandler(createBed));
router.patch("/:id", authorize(...managementRoles), requirePermission("beds.edit", ["hospital_admin"]), validate(updateBedSchema), asyncHandler(updateBed));
router.post("/:id/assign", authorize(...managementRoles, "receptionist", "nurse"), requirePermission("beds.edit", ["hospital_admin", "nurse"]), asyncHandler(assignBed));
router.post("/:id/discharge", authorize(...managementRoles, "receptionist", "nurse"), requirePermission("beds.edit", ["hospital_admin", "nurse"]), asyncHandler(dischargeBed));

export default router;
