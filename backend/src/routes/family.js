import { Router } from "express";
import { asyncHandler, requireAuth, requirePatient, validate } from "../middleware/index.js";
import { familyHandler1, familyHandler2, familyHandler3 } from "../controllers/family.js";
import { familyRequestSchema1 } from "../validators/family.js";

const router = Router();
router.use(requireAuth, requirePatient);

router.get("/", asyncHandler(familyHandler1));

router.post("/", validate(familyRequestSchema1), asyncHandler(familyHandler2));

router.delete("/:id", asyncHandler(familyHandler3));

export default router;
