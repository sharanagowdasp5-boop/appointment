import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { Patient, User } from "../models.js";
import { AppError, asyncHandler, requireAuth, validate } from "../middleware.js";

const router = Router();
const loginLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false });
const registrationLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 8, standardHeaders: "draft-7", legacyHeaders: false });
const credentials = z.object({
  email: z.string().email().max(254).transform((value) => value.toLowerCase().trim()),
  password: z.string().min(8).max(128),
});
export const registrationSchema = credentials.extend({
  name: z.string().trim().min(2).max(80),
  role: z.literal("patient").optional(),
}).strict();

function issueToken(user) {
  return jwt.sign({ sub: user._id.toString(), role: user.role }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || "1d" });
}

function publicUser(user) {
  return { id: user._id, name: user.name, email: user.email, role: user.role };
}

router.post("/register", registrationLimit, validate(registrationSchema), asyncHandler(async (request, response) => {
  const { name, email, password } = request.body;
  if (await User.exists({ email })) throw new AppError(409, "An account with this email already exists.");
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await User.create({ name, email, passwordHash, role: "patient" });
  try {
    await Patient.create({ user: user._id });
  } catch (error) {
    await User.deleteOne({ _id: user._id });
    throw error;
  }
  return response.status(201).json({ token: issueToken(user), user: publicUser(user) });
}));

router.post("/login", loginLimit, validate(credentials), asyncHandler(async (request, response) => {
  const user = await User.findOne({ email: request.body.email }).select("+passwordHash");
  if (!user || !user.isActive || !(await bcrypt.compare(request.body.password, user.passwordHash))) {
    throw new AppError(401, "Email or password is incorrect.");
  }
  return response.json({ token: issueToken(user), user: publicUser(user) });
}));

router.get("/me", requireAuth, (request, response) => response.json({ user: publicUser(request.user) }));

export default router;
