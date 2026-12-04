import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { NewsletterSubscription } from "../models.js";
import { asyncHandler, validate } from "../middleware.js";

const router = Router();
const subscriptionLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: "draft-7", legacyHeaders: false });
const subscriptionSchema = z.object({
  email: z.string().email().max(254).transform((value) => value.toLowerCase().trim()),
  consent: z.literal(true),
}).strict();
const emailSchema = z.object({
  email: z.string().email().max(254).transform((value) => value.toLowerCase().trim()),
}).strict();

router.post("/", subscriptionLimit, validate(subscriptionSchema), asyncHandler(async (request, response) => {
  await NewsletterSubscription.findOneAndUpdate(
    { email: request.body.email },
    { $set: { status: "subscribed", subscribedAt: new Date(), consentAt: new Date() }, $setOnInsert: { email: request.body.email } },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
  );
  return response.status(200).json({ message: "Your newsletter subscription has been saved." });
}));

router.post("/unsubscribe", subscriptionLimit, validate(emailSchema), asyncHandler(async (request, response) => {
  await NewsletterSubscription.updateOne({ email: request.body.email }, { $set: { status: "unsubscribed" } });
  return response.status(200).json({ message: "If that address was subscribed, it has been removed." });
}));

export default router;
