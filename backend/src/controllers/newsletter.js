import { NewsletterSubscription } from "../models/index.js";
import { asyncHandler, validate } from "../middleware/index.js";



export async function newsletterHandler1(request, response) {
  await NewsletterSubscription.findOneAndUpdate(
    { email: request.body.email },
    { $set: { status: "subscribed", subscribedAt: new Date(), consentAt: new Date() }, $setOnInsert: { email: request.body.email } },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
  );
  return response.status(200).json({ message: "Your newsletter subscription has been saved." });
}

export async function newsletterHandler2(request, response) {
  await NewsletterSubscription.updateOne({ email: request.body.email }, { $set: { status: "unsubscribed" } });
  return response.status(200).json({ message: "If that address was subscribed, it has been removed." });
}
