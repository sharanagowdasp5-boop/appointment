import "../config/load-env.js";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDB } from "../config/database.js";
import { User } from "../models/index.js";

const platformAdminRoles = new Set(["staff_admin", "admin", "super_admin"]);
const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD;

if (!email || !password) {
  throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD in the backend environment.");
}
if (password.length < 16 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
  throw new Error("ADMIN_PASSWORD must be at least 16 characters and include uppercase, lowercase, a number, and a symbol.");
}

await connectDB();

try {
  const existing = await User.findOne({ email }).select("+passwordHash +tokenVersion");
  if (existing && !platformAdminRoles.has(existing.role)) {
    throw new Error("The configured admin email belongs to a non-platform-admin account; refusing to change its role or password.");
  }

  const passwordHash = await bcrypt.hash(password, 12);
  if (existing) {
    existing.name = process.env.ADMIN_NAME?.trim() || "MediBook Super Admin";
    existing.role = "super_admin";
    existing.passwordHash = passwordHash;
    existing.tokenVersion = (existing.tokenVersion || 0) + 1;
    existing.isActive = true;
    await existing.save();
    console.log("Configured Super Admin account updated in MongoDB.");
  } else {
    await User.create({
      name: process.env.ADMIN_NAME?.trim() || "MediBook Super Admin",
      email,
      role: "super_admin",
      passwordHash,
    });
    console.log("Configured Super Admin account created in MongoDB.");
  }
} finally {
  await mongoose.disconnect();
}
