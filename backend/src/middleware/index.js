import jwt from "jsonwebtoken";
import { z } from "zod";
import { Patient, User } from "../models/index.js";

export class AppError extends Error {
  constructor(status, message, details, { expose = status < 500 } = {}) {
    super(message);
    this.status = status;
    this.details = details;
    this.expose = expose;
  }
}

export const asyncHandler = (handler) => (request, response, next) => {
  Promise.resolve(handler(request, response, next)).catch(next);
};

export const validate = (schema, source = "body") => (request, response, next) => {
  const result = schema.safeParse(request[source]);
  if (!result.success) return next(new AppError(400, result.error.issues.map((issue) => issue.message).join(", ")));
  if (source === "query") request.validatedQuery = result.data;
  else request[source] = result.data;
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
  const userQuery = User.findById(claims.sub);
  const user = typeof userQuery?.select === "function"
    ? await userQuery.select("+tokenVersion +permissionOverrides")
    : await userQuery;
  if (!user || !user.isActive) throw new AppError(401, "This account is unavailable.");
  if (claims.role && claims.role !== user.role) throw new AppError(401, "Your session is no longer valid.");
  if ((claims.tokenVersion || 0) !== (user.tokenVersion || 0)) throw new AppError(401, "Your session has expired. Please sign in again.");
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

const sanitizeErrorText = (value) => String(value ?? "Unknown server error")
  .replace(/(mongodb(?:\+srv)?:\/\/)[^@\s]+@/gi, "$1[REDACTED]@")
  .replace(/(\b(?:password|token|secret|api[_-]?key)\b\s*[:=]\s*)[^,\s]+/gi, "$1[REDACTED]");

export const errorHandler = (error, _request, response, _next) => {
  if (error?.code === 11000) {
    const message = error.keyPattern?.email
      ? "An account with this email already exists."
      : error.keyPattern?.phoneIdentity
        ? "An account with this mobile number already exists."
        : error.keyPattern?.licenseNumber
          ? "That medical license number is already registered."
          : error.keyPattern?.registrationNumber
            ? "That hospital registration number is already registered."
            : error.keyPattern?.activeSlotKey
              ? "That appointment time is no longer available."
              : "This record conflicts with an existing item.";
    return response.status(409).json({ message });
  }
  if (error?.name === "ValidationError") return response.status(400).json({ message: "Please check the information you provided." });
  const status = Number.isInteger(error?.status) ? error.status : 500;
  const isProduction = process.env.NODE_ENV === "production";
  if (status >= 500) {
    const details = {
      name: error?.name || "Error",
      ...(error?.code !== undefined ? { code: error.code } : {}),
      message: sanitizeErrorText(error?.message),
      ...(!isProduction && error?.stack ? { stack: sanitizeErrorText(error.stack) } : {}),
    };
    console.error("API request failed:", details);
  }
  const message = status >= 500 && isProduction && !error?.expose
    ? "An unexpected error occurred. Please try again."
    : sanitizeErrorText(error?.message);
  return response.status(status).json({
    message,
    ...(error?.details && status < 500 ? { details: error.details } : {}),
    ...(status >= 500 && !isProduction ? {
      error: {
        name: error?.name || "Error",
        ...(error?.code !== undefined ? { code: error.code } : {}),
      },
    } : {}),
  });
};

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, "A valid ID is required.");
