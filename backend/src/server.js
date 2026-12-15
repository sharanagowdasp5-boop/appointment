import "dotenv/config";
import express from "express";
import http from "node:http";
import os from "node:os";
import { Server as SocketServer } from "socket.io";
import jwt from "jsonwebtoken";
import cors from "cors";
import helmet from "helmet";
import mongoose from "mongoose";
import { rateLimit } from "express-rate-limit";
import { connectDB } from "./config/database.js";
import { User } from "./models/index.js";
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

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error("Set a JWT_SECRET of at least 32 characters before starting the API.");
}

const app = express();
const defaultClientOrigin = process.env.NODE_ENV === "production"
  ? "https://medibook-frontend.onrender.com"
  : "http://localhost:5173";
const allowedOrigins = [
  ...new Set(
    (process.env.CLIENT_ORIGIN || defaultClientOrigin).split(",").map((origin) => origin.trim()),
  ),
];
if (process.env.NODE_ENV === "production" && !allowedOrigins.includes(defaultClientOrigin)) {
  allowedOrigins.push(defaultClientOrigin);
}
if (process.env.NODE_ENV !== "production") {
  allowedOrigins.push("http://127.0.0.1:5173");
  for (const addresses of Object.values(os.networkInterfaces())) {
    for (const address of addresses || []) {
      if (address.family === "IPv4" && !address.internal) allowedOrigins.push(`http://${address.address}:5173`);
    }
  }
}
const httpServer = http.createServer(app);
const io = new SocketServer(httpServer, {
  cors: { origin: allowedOrigins, credentials: true },
});
app.locals.io = io;
io.use(async (socket, next) => {
  let claims;
  try {
    const token = socket.handshake.auth?.token;
    claims = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return next(new Error("Authentication required."));
  }
  if (!claims?.sub) return next(new Error("Authentication required."));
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
  socket.join("availability");
  if (["staff_admin", "admin", "super_admin"].includes(socket.user.role)) socket.join("staff");
  if (["receptionist", "hospital_admin", "nurse"].includes(socket.user.role) && socket.user.hospital) {
    socket.join(`hospital:${socket.user.hospital}`);
  }
});
app.disable("x-powered-by");
app.set("trust proxy", process.env.NODE_ENV === "production" ? 1 : false);
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    const error = new Error("This origin is not allowed by the API. Add it to CLIENT_ORIGIN.");
    error.status = 403;
    return callback(error);
  },
  credentials: true,
}));
app.use(express.json({
  limit: "20kb",
  verify(request, _response, buffer) {
    if (request.originalUrl.split("?")[0] === "/api/payments/webhook") request.rawBody = Buffer.from(buffer);
  },
}));
app.use("/api", rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: "draft-7", legacyHeaders: false }));

app.get("/", (_request, response) => response.send("Hospital Appointment Backend Running"));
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
app.use(notFound);
app.use(errorHandler);

const port = Number(process.env.PORT) || 4001;

const startServer = async () => {
  try {
    await connectDB();
    await Promise.all(Object.values(mongoose.models).map((registeredModel) => registeredModel.createIndexes()));
    httpServer.on("error", (error) => {
      console.error("API server listen error:", error.code || error.message);
      process.exitCode = 1;
    });
    const server = httpServer.listen(port, () => console.log(`MediBook API listening on http://localhost:${port}`));

    for (const signal of ["SIGINT", "SIGTERM"]) {
      process.on(signal, () => {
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
