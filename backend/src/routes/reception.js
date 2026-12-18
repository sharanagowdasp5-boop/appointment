import { Router } from "express";
import { asyncHandler, authorize, requireAuth } from "../middleware/index.js";
import { receptionHandler1, receptionHandler2, receptionHandler3, receptionHandler4 } from "../controllers/reception.js";

const router = Router();

router.use(requireAuth, authorize("receptionist"));









router.get("/dashboard", asyncHandler(receptionHandler1));

router.get("/cash-payments", asyncHandler(receptionHandler2));

router.get("/appointments/:id", asyncHandler(receptionHandler3));

router.patch("/appointments/:id/check-in", asyncHandler(receptionHandler4));

export default router;
