import "dotenv/config";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import { User } from "./models.js";

const adminRoles = ["staff_admin", "admin", "super_admin", "hospital_admin", "receptionist"];
const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD;

if (!email || !password) {
  throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD in the backend environment.");
}

await connectDB();

try {
  const existing = await User.findOne({ email }).select("+passwordHash");
  if (existing && !adminRoles.includes(existing.role)) {
    throw new Error("The configured admin email belongs to a non-admin account; refusing to change its role.");
  }

  const passwordHash = await bcrypt.hash(password, 12);
  if (existing) {
    existing.name = process.env.ADMIN_NAME?.trim() || "MediBook Admin";
    existing.passwordHash = passwordHash;
    existing.isActive = true;
    await existing.save();
    console.log("Configured admin account updated in MongoDB.");
  } else {
    await User.create({
      name: process.env.ADMIN_NAME?.trim() || "MediBook Admin",
      email,
      role: "admin",
      passwordHash,
    });
    console.log("Configured admin account created in MongoDB.");
  }
} finally {
  await mongoose.disconnect();
}
