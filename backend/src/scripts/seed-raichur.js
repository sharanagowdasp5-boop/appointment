import "../config/load-env.js";
import mongoose from "mongoose";
import { connectDB } from "../config/database.js";
import { isValidSamplePassword, SAMPLE_PASSWORD_MESSAGE, seedRaichurSampleNetwork } from "../services/raichur-seed.js";

if (process.env.NODE_ENV === "production") {
  throw new Error("Sample seed data cannot be run from CLI when NODE_ENV is production.");
}

const initialPassword = process.env.DEMO_USER_PASSWORD;
if (!isValidSamplePassword(initialPassword)) {
  throw new Error(`Set DEMO_USER_PASSWORD in your environment before running this script. ${SAMPLE_PASSWORD_MESSAGE}`);
}

const connected = await connectDB();
if (!connected) {
  throw new Error("Could not connect to MongoDB. Check MONGODB_URI and network access.");
}

try {
  const { summary } = await seedRaichurSampleNetwork({ initialPassword });
  console.log("Raichur sample network seed complete:", JSON.stringify(summary));
} finally {
  await mongoose.disconnect();
}
