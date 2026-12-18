import { Router } from "express";
import { asyncHandler, authorize, requireAuth, requirePatient, validate } from "../middleware/index.js";
import { appointmentsHandler1, appointmentsHandler2, appointmentsHandler3, appointmentsHandler4, appointmentsHandler5, appointmentsHandler6, appointmentsHandler7, appointmentsHandler8, appointmentsHandler9, appointmentsHandler10, appointmentsHandler11, appointmentsHandler12, appointmentsHandler13, appointmentsHandler14, appointmentsHandler15 } from "../controllers/appointments.js";
import { appointmentsRequestSchema1, bookingSchema, cancellationSchema, daySchema, followUpSchema, listQuerySchema, prioritySchema, queuePauseSchema, statusSchema } from "../validators/appointments.js";

const router = Router();

router.use(requireAuth);

router.get("/me", validate(listQuerySchema, "query"), asyncHandler(appointmentsHandler1));

router.get("/queue/today", authorize("doctor"), asyncHandler(appointmentsHandler2));

router.patch("/queue/today", authorize("doctor"), validate(queuePauseSchema), asyncHandler(appointmentsHandler3));

router.post("/queue/today/call-next", authorize("doctor"), asyncHandler(appointmentsHandler4));

router.get("/:id/queue", authorize("patient"), asyncHandler(appointmentsHandler5));

router.patch("/:id/priority", authorize("doctor", "staff_admin", "admin", "super_admin", "hospital_admin"), validate(prioritySchema), asyncHandler(appointmentsHandler6));

router.get("/:id/details", authorize("doctor", "staff_admin", "admin", "super_admin", "hospital_admin", "receptionist"), asyncHandler(appointmentsHandler7));

router.post("/", requirePatient, validate(bookingSchema), asyncHandler(appointmentsHandler8));

router.patch("/:id/status", authorize("doctor", "staff_admin", "admin", "super_admin", "hospital_admin"), validate(statusSchema), asyncHandler(appointmentsHandler9));

router.patch("/:id/cancel", authorize("patient", "doctor", "staff_admin", "admin", "super_admin", "hospital_admin", "receptionist"), validate(cancellationSchema), asyncHandler(appointmentsHandler10));

router.patch("/:id/complete", authorize("doctor", "staff_admin", "admin", "super_admin"), asyncHandler(appointmentsHandler11));

router.patch("/:id/reschedule", authorize("patient", "doctor", "receptionist", "staff_admin", "admin", "super_admin", "hospital_admin"), validate(appointmentsRequestSchema1), asyncHandler(appointmentsHandler12));

router.post("/:id/follow-up", authorize("doctor"), validate(followUpSchema), asyncHandler(appointmentsHandler13));

export default router;

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);
notificationsRouter.get("/", asyncHandler(appointmentsHandler14));
notificationsRouter.patch("/:id/read", asyncHandler(appointmentsHandler15));
