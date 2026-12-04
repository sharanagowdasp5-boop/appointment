import mongoose from "mongoose";
import dns from "node:dns";

export async function connectDB() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("Set MONGODB_URI before starting the API.");

  try {
    const dnsServers = (process.env.DNS_SERVERS || "")
      .split(",")
      .map((server) => server.trim())
      .filter(Boolean);
    if (dnsServers.length) dns.setServers(dnsServers);

    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000,
      ...(process.env.DB_NAME ? { dbName: process.env.DB_NAME } : {}),
    });
    console.log("MongoDB connected successfully.");
  } catch (error) {
    console.error("MongoDB connection failed:", error instanceof Error ? error.name : "Unknown error");
    throw error;
  }
}
