import "dotenv/config";
import express from "express";
import os from "node:os";
import cors from "cors";
import helmet from "helmet";
import mongoose from "mongoose";
import { rateLimit } from "express-rate-limit";
import authRouter from "./routes/auth.js";
import doctorsRouter, { hospitalsRouter } from "./routes/doctors.js";
import appointmentsRouter, { notificationsRouter } from "./routes/appointments.js";
import paymentsRouter from "./routes/payments.js";
import assistantRouter from "./routes/assistant.js";
import medicalRecordsRouter, { reviewsRouter } from "./routes/records.js";
import { adminRouter, departmentRouter } from "./routes/management.js";
import { errorHandler, notFound } from "./middleware.js";

if (!process.env.MONGODB_URI || !process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error("Set MONGODB_URI and a JWT_SECRET of at least 32 characters before starting the API.");
}

const app = express();
const allowedOrigins = (process.env.CLIENT_ORIGIN || "http://localhost:5173").split(",").map((origin) => origin.trim());
if (process.env.NODE_ENV !== "production") {
  allowedOrigins.push("http://127.0.0.1:5173");
  for (const addresses of Object.values(os.networkInterfaces())) {
    for (const address of addresses || []) {
      if (address.family === "IPv4" && !address.internal) allowedOrigins.push(`http://${address.address}:5173`);
    }
  }
}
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
app.use(express.json({ limit: "20kb" }));
app.use("/api", rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: "draft-7", legacyHeaders: false }));

app.get("/api/health", (_request, response) => response.json({ status: "ok", database: mongoose.connection.readyState === 1 ? "connected" : "disconnected" }));
app.use("/api/auth", authRouter);
app.use("/api/doctors", doctorsRouter);
app.use("/api/hospitals", hospitalsRouter);
app.use("/api/departments", departmentRouter);
app.use("/api/appointments", appointmentsRouter);
app.use("/api/notifications", notificationsRouter);
app.use("/api/payments", paymentsRouter);
app.use("/api/assistant", rateLimit({ windowMs: 60 * 1000, limit: 12, standardHeaders: "draft-7", legacyHeaders: false }), assistantRouter);
app.use("/api/medical-records", medicalRecordsRouter);
app.use("/api/reviews", reviewsRouter);
app.use("/api/admin", adminRouter);
app.use(notFound);
app.use(errorHandler);

const port = Number(process.env.PORT) || 4000;
await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
await Promise.all(Object.values(mongoose.models).map((registeredModel) => registeredModel.createIndexes()));
const server = app.listen(port, () => console.log(`MediBook API listening on http://localhost:${port}`));

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(async () => {
      await mongoose.disconnect();
      process.exit(0);
    });
  });
}
