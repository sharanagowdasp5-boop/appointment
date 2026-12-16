import mongoose from "mongoose";
import dns from "node:dns";

mongoose.set("bufferCommands", false);

let reconnectTimer = null;

function applyConfiguredDns() {
  const dnsServers = (process.env.DNS_SERVERS || "")
    .split(",")
    .map((server) => server.trim())
    .filter(Boolean);
  if (dnsServers.length) dns.setServers(dnsServers);
}

export async function connectDB({ silent = false } = {}) {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    if (!silent) console.warn("[AI Studio] MONGODB_URI not set — MongoDB not connected, running with offline fallback.");
    return false;
  }

  try {
    applyConfiguredDns();
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000,
      ...(process.env.DB_NAME ? { dbName: process.env.DB_NAME } : {}),
    });
    if (reconnectTimer) {
      clearInterval(reconnectTimer);
      reconnectTimer = null;
    }
    console.log("MongoDB connected successfully.");
    return true;
  } catch (error) {
    if (!silent) {
      console.warn("MongoDB connection pending — retrying in background:", error instanceof Error ? error.name : "Unknown error");
    }
    if (!reconnectTimer) {
      reconnectTimer = setInterval(async () => {
        if (mongoose.connection.readyState === 1) {
          clearInterval(reconnectTimer);
          reconnectTimer = null;
          return;
        }
        await connectDB({ silent: true });
      }, 15000);
      reconnectTimer.unref?.();
    }
    return false;
  }
}
