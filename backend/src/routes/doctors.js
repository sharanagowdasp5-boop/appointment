import { Router } from "express";
import { asyncHandler, authorize, requireAuth, requirePatient, validate } from "../middleware/index.js";
import { receiveDoctorImage } from "../services/doctor-images.js";
import { doctorsHandler1, doctorsHandler2, doctorsHandler3, doctorsHandler4, doctorsHandler5, doctorsHandler6, doctorsHandler7, doctorsHandler8, doctorsHandler9, doctorsHandler10, doctorsHandler11 } from "../controllers/doctors.js";
import { serveHospitalMedia } from "../controllers/hospitals-registration.js";
import { dashboardQuerySchema, doctorsRequestSchema1, doctorsRequestSchema2, doctorsRequestSchema3 } from "../validators/doctors.js";

const router = Router();







router.get("/", asyncHandler(doctorsHandler1));

router.get("/recommendations/nearby", requireAuth, requirePatient, validate(doctorsRequestSchema1, "query"), asyncHandler(doctorsHandler2));

router.get("/me", requireAuth, authorize("doctor"), asyncHandler(doctorsHandler3));

router.get("/me/dashboard", requireAuth, authorize("doctor"), validate(dashboardQuerySchema, "query"), asyncHandler(doctorsHandler4));

router.get("/me/reviews", requireAuth, authorize("doctor"), asyncHandler(doctorsHandler5));

router.post("/me/image", requireAuth, authorize("doctor"), receiveDoctorImage, asyncHandler(doctorsHandler6));

router.patch("/me", requireAuth, authorize("doctor"), validate(doctorsRequestSchema2), asyncHandler(doctorsHandler7));

router.get("/:id/availability", asyncHandler(doctorsHandler8));

router.post("/:id/availability", requireAuth, authorize("doctor", "staff_admin", "admin", "super_admin", "hospital_admin"), validate(doctorsRequestSchema3), asyncHandler(doctorsHandler9));

router.get("/:id", asyncHandler(doctorsHandler10));

export const hospitalsRouter = Router();
hospitalsRouter.get("/media/:filename", asyncHandler(serveHospitalMedia));
hospitalsRouter.get("/", asyncHandler(doctorsHandler11));

export const doctorsRouter = router;
export default router;
