import { Router } from "express";
import { assignBed, createBed, dischargeBed, listBedOptions, listBeds, updateBed } from "../controllers/beds.js";
import { asyncHandler, authorize, requireAuth, validate } from "../middleware/index.js";
import { bedListQuerySchema, createBedSchema, updateBedSchema } from "../validators/bed-management.js";

const router = Router();
const managementRoles = ["staff_admin", "admin", "super_admin", "hospital_admin"];

router.use(requireAuth);
router.get("/options", authorize(...managementRoles, "receptionist"), asyncHandler(listBedOptions));
router.get("/", authorize(...managementRoles, "receptionist"), validate(bedListQuerySchema, "query"), asyncHandler(listBeds));
router.post("/", authorize(...managementRoles), validate(createBedSchema), asyncHandler(createBed));
router.patch("/:id", authorize(...managementRoles), validate(updateBedSchema), asyncHandler(updateBed));
router.post("/:id/assign", authorize(...managementRoles, "receptionist"), asyncHandler(assignBed));
router.post("/:id/discharge", authorize(...managementRoles, "receptionist"), asyncHandler(dischargeBed));

export default router;
