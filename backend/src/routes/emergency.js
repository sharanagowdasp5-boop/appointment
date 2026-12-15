import { Router } from "express";
import { asyncHandler, authorize, requireAuth, validate } from "../middleware/index.js";
import { requirePermission } from "../helpers/permissions.js";
import { emergencyHandler1, emergencyHandler2, emergencyHandler3, emergencyHandler4, emergencyHandler5, emergencyHandler6 } from "../controllers/emergency.js";
import { emergencyRequestSchema1, emergencyRequestSchema2, emergencyRequestSchema3, emergencyRequestSchema4 } from "../validators/emergency.js";

const router = Router();

router.get("/hospitals", validate(emergencyRequestSchema1, "query"), asyncHandler(emergencyHandler1));

router.use(requireAuth);

router.post("/requests", validate(emergencyRequestSchema2), asyncHandler(emergencyHandler2));

router.get("/requests/me", asyncHandler(emergencyHandler3));

router.get("/requests", authorize("staff_admin", "admin", "super_admin", "hospital_admin", "nurse"), requirePermission("emergencies.view", ["hospital_admin", "nurse"]), asyncHandler(emergencyHandler4));

router.patch("/requests/:id/status", authorize("staff_admin", "admin", "super_admin", "hospital_admin", "nurse"), requirePermission("emergencies.edit", ["hospital_admin", "nurse"]), validate(emergencyRequestSchema3, "params"), validate(emergencyRequestSchema4), asyncHandler(emergencyHandler5));

router.get("/ambulances", asyncHandler(emergencyHandler6));

export default router;
