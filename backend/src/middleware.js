import jwt from "jsonwebtoken";
import { z } from "zod";
import { Patient, User } from "./models.js";

export class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const asyncHandler = (handler) => (request, response, next) => {
  Promise.resolve(handler(request, response, next)).catch(next);
};

export const validate = (schema, source = "body") => (request, response, next) => {
  const result = schema.safeParse(request[source]);
  if (!result.success) return next(new AppError(400, result.error.issues.map((issue) => issue.message).join(", ")));
  request[source] = result.data;
  return next();
};

export const requireAuth = asyncHandler(async (request, _response, next) => {
  const token = request.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) throw new AppError(401, "Please sign in to continue.");
  let claims;
  try {
    claims = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    throw new AppError(401, "Your session has expired. Please sign in again.");
  }
  const user = await User.findById(claims.sub);
  if (!user || !user.isActive) throw new AppError(401, "This account is unavailable.");
  request.user = user;
  request.patient = user.role === "patient" ? await Patient.findOne({ user: user._id }) : null;
  return next();
});

export const authorize = (...roles) => (request, _response, next) => {
  if (!request.user || !roles.includes(request.user.role)) return next(new AppError(403, "You don’t have permission to perform this action."));
  return next();
};

export const requirePatient = (request, _response, next) => {
  if (!request.patient) return next(new AppError(403, "A patient account is required for this action."));
  return next();
};

export const notFound = (_request, _response, next) => next(new AppError(404, "The requested resource was not found."));

export const errorHandler = (error, _request, response, _next) => {
  if (error?.code === 11000) {
    const message = error.keyPattern?.email
      ? "An account with this email already exists."
      : "That appointment time is no longer available.";
    return response.status(409).json({ message });
  }
  if (error?.name === "ValidationError") return response.status(400).json({ message: "Please check the information you provided." });
  const status = Number.isInteger(error?.status) ? error.status : 500;
  if (status >= 500) console.error(error);
  return response.status(status).json({ message: status >= 500 ? "An unexpected error occurred. Please try again." : error.message });
};

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, "A valid ID is required.");
