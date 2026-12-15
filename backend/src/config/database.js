import mongoose from "mongoose";
import dns from "node:dns";

mongoose.set("bufferCommands", false);

export async function connectDB() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.warn("[AI Studio] MONGODB_URI not set — MongoDB not connected, running with offline fallback.");
    return false;
  }

  try {
    const dnsServers = (process.env.DNS_SERVERS || "")
      .split(",")
      .map((server) => server.trim())
      .filter(Boolean);
    if (dnsServers.length) dns.setServers(dnsServers);

    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000,
      ...(process.env.DB_NAME ? { dbName: process.env.DB_NAME } : {}),
    });
    console.log("MongoDB connected successfully.");
    return true;
  } catch (error) {
    console.warn("MongoDB not connected — some features may not work:", error instanceof Error ? error.name : "Unknown error");
    return false;
  }
}
