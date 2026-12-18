import { Router } from "express";
import { asyncHandler, requireAuth, validate } from "../middleware/index.js";
import { assistantHandler1 } from "../controllers/assistant.js";
import { assistantRequestSchema1 } from "../validators/assistant.js";

const router = Router();

const optionalAuth = (request, response, next) => (
  request.get("authorization")
    ? requireAuth(request, response, next)
    : next()
);

router.post("/chat", optionalAuth, validate(assistantRequestSchema1), asyncHandler(assistantHandler1));

export default router;
