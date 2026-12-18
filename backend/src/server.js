import "./config/load-env.js";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import http from "node:http";
import os from "node:os";
import { Server as SocketServer } from "socket.io";
import jwt from "jsonwebtoken";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import mongoose from "mongoose";
import { rateLimit } from "express-rate-limit";
import { connectDB } from "./config/database.js";
import { User } from "./models/index.js";
import { ensureInitialEnvSuperAdmin } from "./controllers/auth.js";
import authRouter from "./routes/auth.js";
import doctorsRouter, { hospitalsRouter } from "./routes/doctors.js";
import appointmentsRouter, { notificationsRouter } from "./routes/appointments.js";
import paymentsRouter from "./routes/payments.js";
import assistantRouter from "./routes/assistant.js";
import newsletterRouter from "./routes/newsletter.js";
import medicalRecordsRouter, { reviewsRouter } from "./routes/records.js";
import { adminRouter, departmentRouter, specializationRouter } from "./routes/management.js";
import receptionRouter from "./routes/reception.js";
import { errorHandler, notFound } from "./middleware/index.js";
import emergencyRouter from "./routes/emergency.js";
import familyRouter from "./routes/family.js";
import patientsRouter from "./routes/patients.js";
import bedsRouter from "./routes/beds.js";
import admissionsRouter from "./routes/admissions.js";
import schedulesRouter from "./routes/schedules.js";
import iotRouter from "./routes/iot.js";
import clinicalAiRouter from "./routes/clinical-ai.js";
import guestRouter from "./routes/guest.js";
import coordinationRouter from "./routes/coordination.js";
import { startIotServices, stopIotServices } from "./services/iot-mqtt.js";
import { startEscalationWatchdog, stopEscalationWatchdog } from "./services/coordination.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDistDir = path.resolve(__dirname, "../../frontend/dist");

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.warn("[AI Studio] JWT_SECRET not configured — generating ephemeral secret for this session.");
  process.env.JWT_SECRET = crypto.randomBytes(32).toString("hex");
}

const app = express();
app.use(morgan("dev"));
const defaultClientOrigin = process.env.NODE_ENV === "production"
  ? "https://medibook-frontend.onrender.com"
  : "http://localhost:5173";
const configuredClientOrigin = process.env.CLIENT_ORIGIN || process.env.CLIENT_URL;
const allowedOrigins = [
  ...new Set(
    (configuredClientOrigin || defaultClientOrigin).split(",").map((origin) => origin.trim()).filter(Boolean),
  ),
];
if (process.env.APP_URL) {
  try {
    const appOrigin = new URL(process.env.APP_URL).origin;
    if (!allowedOrigins.includes(appOrigin)) allowedOrigins.push(appOrigin);
  } catch {
    // Ignore malformed APP_URL
  }
}
if (process.env.NODE_ENV === "production" && !allowedOrigins.includes(defaultClientOrigin)) {
  allowedOrigins.push(defaultClientOrigin);
}
if (process.env.NODE_ENV !== "production") {
  for (const devOrigin of [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:8080",
    "http://127.0.0.1:8080",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
  ]) {
    if (!allowedOrigins.includes(devOrigin)) allowedOrigins.push(devOrigin);
  }
  for (const addresses of Object.values(os.networkInterfaces())) {
    for (const address of addresses || []) {
      if (address.family === "IPv4" && !address.internal) {
        allowedOrigins.push(`http://${address.address}:3000`, `http://${address.address}:5173`);
      }
    }
  }
}

const isSameHostOrigin = (origin, headers = {}) => {
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const candidates = [headers["x-forwarded-host"], headers.host]
      .filter(Boolean)
      .flatMap((value) => String(value).split(","))
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean);
    return candidates.includes(originHost);
  } catch {
    return false;
  }
};

const isOriginAllowed = (origin, headers = {}) => {
  if (!origin || !configuredClientOrigin) return true;
  if (allowedOrigins.includes(origin)) return true;
  return isSameHostOrigin(origin, headers);
};

const httpServer = http.createServer(app);
const io = new SocketServer(httpServer, {
  allowRequest(request, callback) {
    callback(null, isOriginAllowed(request.headers.origin, request.headers));
  },
  cors: {
    origin: true,
    credentials: true,
  },
});
app.locals.io = io;
io.use(async (socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) {
    socket.user = { sub: `viewer:${socket.id}`, role: "guest" };
    return next();
  }
  let claims;
  try {
    claims = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return next(new Error("Authentication required."));
  }
  if (!claims?.sub) return next(new Error("Authentication required."));
  if (mongoose.connection.readyState !== 1) {
    socket.user = {
      sub: String(claims.sub),
      role: claims.role || "patient",
      hospital: claims.hospital ? String(claims.hospital) : undefined,
    };
    return next();
  }
  try {
    const userQuery = User.findById(claims.sub);
    const user = typeof userQuery?.select === "function"
      ? await userQuery.select("role hospital isActive +tokenVersion")
      : await userQuery;
    if (!user || !user.isActive || (claims.role && claims.role !== user.role) || (claims.tokenVersion || 0) !== (user.tokenVersion || 0)) {
      return next(new Error("Authentication required."));
    }
    socket.user = {
      sub: user._id.toString(),
      role: user.role,
      hospital: user.hospital?.toString(),
    };
    return next();
  } catch (error) {
    console.error("Socket account authentication failed", {
      name: error?.name || "Error",
      ...(error?.code !== undefined ? { code: error.code } : {}),
    });
    return next(new Error("Socket authentication is temporarily unavailable."));
  }
});
io.on("connection", (socket) => {
  socket.join(socket.user.sub);
  if (["doctor", "nurse", "receptionist", "staff_admin", "admin", "super_admin", "hospital_admin"].includes(socket.user.role)) {
    socket.join("iot-monitoring");
  }
  if (socket.user.role !== "guest") {
    socket.join("availability");
  }
  if (["doctor", "nurse", "staff_admin", "admin", "super_admin", "hospital_admin"].includes(socket.user.role)) {
    socket.join("staff");
  }
  if (socket.user.role === "nurse") {
    socket.join("nurses");
    if (socket.user.hospital) socket.join(`hospital:${socket.user.hospital}:nurses`);
  }
  if (["hospital_admin", "staff_admin", "admin", "super_admin"].includes(socket.user.role)) {
    socket.join("escalation");
    if (socket.user.hospital) socket.join(`hospital:${socket.user.hospital}:escalation`);
  }
  if (["receptionist", "hospital_admin", "nurse", "doctor"].includes(socket.user.role) && socket.user.hospital) {
    socket.join(`hospital:${socket.user.hospital}`);
  }
});
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(helmet({
  contentSecurityPolicy: false,
  frameguard: false,
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: false,
  crossOriginResourcePolicy: false,
}));
app.use(cors((request, callback) => {
  const origin = request.header("Origin");
  if (!request.path.startsWith("/api") || isOriginAllowed(origin, request.headers)) {
    return callback(null, { origin: true, credentials: true });
  }
  const error = new Error("This origin is not allowed by the API. Add it to CLIENT_ORIGIN or CLIENT_URL.");
  error.status = 403;
  return callback(error);
}));
app.use(express.json({
  limit: "20kb",
  verify(request, _response, buffer) {
    if (request.originalUrl.split("?")[0] === "/api/payments/webhook") request.rawBody = Buffer.from(buffer);
  },
}));
app.use("/api", rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: "draft-7", legacyHeaders: false }));

app.get("/api/health", (_request, response) => {
  const connected = mongoose.connection.readyState === 1;
  return response.status(connected ? 200 : 503).json({
    success: connected,
    message: connected ? "Backend is running" : "Database is unavailable",
    status: connected ? "ok" : "unavailable",
    database: connected ? "connected" : "disconnected",
  });
});
app.use("/api/auth", authRouter);
app.use("/api/doctors", doctorsRouter);
app.use("/api/hospitals", hospitalsRouter);
app.use("/api/departments", departmentRouter);
app.use("/api/specializations", specializationRouter);
app.use("/api/appointments", appointmentsRouter);
app.use("/api/notifications", notificationsRouter);
app.use("/api/payments", paymentsRouter);
app.use("/api/assistant", rateLimit({ windowMs: 60 * 1000, limit: 12, standardHeaders: "draft-7", legacyHeaders: false }), assistantRouter);
app.use("/api/newsletter", newsletterRouter);
app.use("/api/medical-records", medicalRecordsRouter);
app.use("/api/reviews", reviewsRouter);
app.use("/api/admin", adminRouter);
app.use("/api/reception", receptionRouter);
app.use("/api/emergency", emergencyRouter);
app.use("/api/family", familyRouter);
app.use("/api/patients", patientsRouter);
app.use("/api/beds", bedsRouter);
app.use("/api/admissions", admissionsRouter);
app.use("/api/schedules", schedulesRouter);
app.use("/api/iot", iotRouter);
app.use("/api/clinical-ai", clinicalAiRouter);
app.use("/api/guest", guestRouter);
app.use("/api/coordination", coordinationRouter);

if (fs.existsSync(frontendDistDir)) {
  app.use(express.static(frontendDistDir));
  app.use((request, response, next) => {
    if (
      request.method === "GET"
      && !request.path.startsWith("/api")
      && !request.path.startsWith("/socket.io")
    ) {
      return response.sendFile(path.join(frontendDistDir, "index.html"));
    }
    return next();
  });
}

app.use(notFound);
app.use((err, req, res, next) => {
  const message = String(err?.message || "");
  if (
    err?.name === "MongooseError"
    || err?.name === "MongoNetworkError"
    || err?.name === "MongoNotConnectedError"
    || err?.name === "MongoServerSelectionError"
    || message.includes("buffering timed out")
    || message.includes("Client must be connected")
  ) {
    console.warn("[AI Studio] Database offline — returning mock empty response");
    if (req.method === "GET") {
      return res.json({});
    }
    return res.status(503).json({
      success: false,
      message: "Service temporarily unavailable (database offline)",
      error: "Service temporarily unavailable (database offline)",
    });
  }
  return next(err);
});
app.use(errorHandler);

const port = Number(process.env.PORT) || 5000;

const startServer = async () => {
  try {
    let postConnectRan = false;
    const runPostConnectSetup = async () => {
      if (postConnectRan) return;
      postConnectRan = true;
      try {
        await Promise.all(Object.values(mongoose.models).map((registeredModel) => registeredModel.createIndexes()));
      } catch (indexError) {
        console.warn("Could not ensure MongoDB indexes:", indexError instanceof Error ? indexError.message : "Unknown error");
      }
      try {
        await ensureInitialEnvSuperAdmin();
      } catch (bootstrapError) {
        console.warn("Could not provision initial Super Admin:", bootstrapError instanceof Error ? bootstrapError.message : "Unknown error");
      }
    };
    const connected = await connectDB();
    if (!connected) throw new Error("MongoDB connection failed. The API server was not started.");
    await runPostConnectSetup();
    httpServer.on("error", (error) => {
      console.error("API server listen error:", error.code || error.message);
      process.exitCode = 1;
    });
    const server = httpServer.listen(port, "0.0.0.0", () => {
      console.log(`MediBook API listening on http://0.0.0.0:${port}`);
      startIotServices(io);
      startEscalationWatchdog(io);
    });

    for (const signal of ["SIGINT", "SIGTERM"]) {
      process.on(signal, () => {
        stopIotServices();
        stopEscalationWatchdog();
        server.close(async () => {
          await mongoose.disconnect();
          process.exit(0);
        });
      });
    }
  } catch (error) {
    console.error("API startup failed:", error);
    process.exit(1);
  }
};

startServer();
