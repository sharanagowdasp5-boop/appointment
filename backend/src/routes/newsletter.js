import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { asyncHandler, validate } from "../middleware/index.js";
import { newsletterHandler1, newsletterHandler2 } from "../controllers/newsletter.js";
import { emailSchema, subscriptionSchema } from "../validators/newsletter.js";

const router = Router();
const subscriptionLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: "draft-7", legacyHeaders: false });



router.post("/", subscriptionLimit, validate(subscriptionSchema), asyncHandler(newsletterHandler1));

router.post("/unsubscribe", subscriptionLimit, validate(emailSchema), asyncHandler(newsletterHandler2));

export default router;
