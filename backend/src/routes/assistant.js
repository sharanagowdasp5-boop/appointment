import { Router } from "express";
import { asyncHandler, validate } from "../middleware/index.js";
import { assistantHandler1 } from "../controllers/assistant.js";
import { assistantRequestSchema1 } from "../validators/assistant.js";

const router = Router();

router.post("/chat", validate(assistantRequestSchema1), asyncHandler(assistantHandler1));

export default router;
