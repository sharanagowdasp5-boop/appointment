import { NewsletterSubscription } from "../models/index.js";
import { AppError } from "../middleware/index.js";

export async function newsletterHandler1(request, response) {
  const existing = await NewsletterSubscription.findOne({ email: request.body.email }).lean();
  if (existing?.status === "subscribed") {
    throw new AppError(409, "This email address is already subscribed to MediBook updates.");
  }

  await NewsletterSubscription.findOneAndUpdate(
    { email: request.body.email },
    { $set: { status: "subscribed", subscribedAt: new Date(), consentAt: new Date() }, $setOnInsert: { email: request.body.email } },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
  );
  return response.status(201).json({ message: "Thank you for subscribing! Your MediBook newsletter subscription is active." });
}

export async function newsletterHandler2(request, response) {
  await NewsletterSubscription.updateOne({ email: request.body.email }, { $set: { status: "unsubscribed" } });
  return response.status(200).json({ message: "If that address was subscribed, it has been removed." });
}
