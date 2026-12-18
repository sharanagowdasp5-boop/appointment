import { Router } from "express";
import { asyncHandler, authorize, requireAuth, requirePatient, validate } from "../middleware/index.js";
import { paymentOptions, paymentsHandler1, paymentsHandler2, paymentsHandler3, paymentsHandler4, paymentsHandler5, paymentsHandler6, paymentsHandler7, paymentsHandler8 } from "../controllers/payments.js";
import { paymentOrderSchema, paymentsRequestSchema1, paymentsRequestSchema2, paymentsRequestSchema3, paymentsRequestSchema4 } from "../validators/payments.js";

const router = Router();



router.post("/webhook", asyncHandler(paymentsHandler1));

router.get("/options", requireAuth, requirePatient, asyncHandler(paymentOptions));

router.get("/me", requireAuth, requirePatient, asyncHandler(paymentsHandler2));


router.post("/order", requireAuth, requirePatient, validate(paymentOrderSchema), asyncHandler(paymentsHandler3));

router.post("/verify", requireAuth, requirePatient, validate(paymentsRequestSchema1), asyncHandler(paymentsHandler4));

router.post("/failure", requireAuth, requirePatient, validate(paymentsRequestSchema2), asyncHandler(paymentsHandler5));

router.get("/:id/receipt", requireAuth, requirePatient, asyncHandler(paymentsHandler6));

router.post("/:id/refund", requireAuth, authorize("staff_admin", "admin", "super_admin", "hospital_admin"), validate(paymentsRequestSchema3), asyncHandler(paymentsHandler7));

router.patch("/:id/refund/confirm", requireAuth, authorize("staff_admin", "admin", "super_admin", "hospital_admin"), validate(paymentsRequestSchema4), asyncHandler(paymentsHandler8));

export default router;
