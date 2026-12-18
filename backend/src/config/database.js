import mongoose from "mongoose";
import dns from "node:dns";

mongoose.set("bufferCommands", false);

export const DEFAULT_DB_NAME = "medibook";
const INVALID_DB_NAME_PATTERN = /[/\\. "$*<>:|?\u0000-\u001f\u007f]/;

let reconnectTimer = null;

function applyConfiguredDns() {
  const dnsServers = (process.env.DNS_SERVERS || "")
    .split(",")
    .map((server) => server.trim())
    .filter(Boolean);
  if (dnsServers.length) dns.setServers(dnsServers);
}

function extractDatabaseNameFromUri(uri) {
  if (typeof uri !== "string") return "";
  const withoutQuery = uri.trim().split("?")[0];
  const match = /^mongodb(?:\+srv)?:\/\/[^/]+\/(.+)$/i.exec(withoutQuery);
  if (!match) return "";
  const raw = match[1].replace(/^\/+|\/+$/g, "");
  if (!raw) return "";
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return raw.trim();
  }
}

export function resolveDatabaseName(uri, configuredDbName = process.env.DB_NAME) {
  const trimmedConfigured = typeof configuredDbName === "string" ? configuredDbName.trim() : "";
  if (trimmedConfigured) {
    if (Buffer.byteLength(trimmedConfigured, "utf8") > 63 || INVALID_DB_NAME_PATTERN.test(trimmedConfigured)) {
      throw new Error("Invalid DB_NAME value. Use 1–63 valid MongoDB database name characters without spaces or reserved punctuation.");
    }
    return trimmedConfigured;
  }
  return extractDatabaseNameFromUri(uri) || DEFAULT_DB_NAME;
}

export async function connectDB({ silent = false } = {}) {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    if (!silent) console.warn("[AI Studio] MONGODB_URI not set — MongoDB not connected, running with offline fallback.");
    return false;
  }

  let dbName;
  try {
    dbName = resolveDatabaseName(uri, process.env.DB_NAME);
  } catch (error) {
    if (!silent) console.error(error instanceof Error ? error.message : "Invalid DB_NAME configuration.");
    return false;
  }

  try {
    applyConfiguredDns();
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000,
      dbName,
    });
    if (reconnectTimer) {
      clearInterval(reconnectTimer);
      reconnectTimer = null;
    }
    console.log(`MongoDB connected successfully (database: ${dbName}).`);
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
