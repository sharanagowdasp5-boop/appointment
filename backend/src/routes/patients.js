import { Router } from "express";
import { asyncHandler, requireAuth, requirePatient, validate } from "../middleware/index.js";
import { patientsHandler1, patientsHandler2, patientsHandler3, patientsHandler4 } from "../controllers/patients.js";
import { addressSchema, updateAddressSchema } from "../validators/patients.js";

const router = Router();



router.use(requireAuth, requirePatient);

router.get("/me/addresses", asyncHandler(patientsHandler1));

router.post("/me/addresses", validate(addressSchema), asyncHandler(patientsHandler2));

router.patch("/me/addresses/:addressId", validate(updateAddressSchema), asyncHandler(patientsHandler3));

router.delete("/me/addresses/:addressId", asyncHandler(patientsHandler4));

export default router;
