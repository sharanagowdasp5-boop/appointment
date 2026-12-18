import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { asyncHandler, requireAuth, validate } from "../middleware/index.js";
import { receiveDoctorImage } from "../services/doctor-images.js";
import { activateHospitalAdmin, authCurrentUser, authHandler1, authHandler2, authHandler3, authHandler4, bootstrapSuperAdmin, ensureAdminBootstrapAllowed, getAdminBootstrapStatus, getHospitalAdminInvitation } from "../controllers/auth.js";
import { activateHospitalAdminSchema, bootstrapSuperAdminSchema, loginSchema, profileSchema, registrationSchema } from "../validators/auth.js";

const router = Router();
const loginLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false });
const registrationLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 8, standardHeaders: "draft-7", legacyHeaders: false });
const adminSetupStatusLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: "draft-7", legacyHeaders: false });
const adminSetupLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: "draft-7", legacyHeaders: false });

router.get("/admin-setup-status", adminSetupStatusLimit, asyncHandler(getAdminBootstrapStatus));

router.post("/admin-setup", adminSetupLimit, asyncHandler(ensureAdminBootstrapAllowed), validate(bootstrapSuperAdminSchema), asyncHandler(bootstrapSuperAdmin));

router.post("/register", registrationLimit, receiveDoctorImage, validate(registrationSchema), asyncHandler(authHandler1));

router.post("/login", loginLimit, validate(loginSchema), asyncHandler(authHandler2));

router.get("/hospital-admin-invite", asyncHandler(getHospitalAdminInvitation));

router.post("/activate-hospital-admin", validate(activateHospitalAdminSchema), asyncHandler(activateHospitalAdmin));

router.get("/me", requireAuth, asyncHandler(authCurrentUser));

router.get("/profile", requireAuth, asyncHandler(authHandler3));

router.patch("/me", requireAuth, validate(profileSchema), asyncHandler(authHandler4));

export default router;
