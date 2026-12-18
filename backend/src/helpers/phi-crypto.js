import crypto from "node:crypto";

let derivedFallbackKey = null;

function resolveEncryptionKey() {
  const base64Key = process.env.MEDICAL_RECORD_ENCRYPTION_KEY?.trim();
  if (base64Key) {
    const decoded = Buffer.from(base64Key, "base64");
    if (decoded.length === 32) return decoded;
  }
  const secretSource = process.env.PHI_ENCRYPTION_KEY?.trim() || process.env.JWT_SECRET?.trim();
  if (!secretSource) {
    throw new Error("PHI encryption secret is not configured.");
  }
  if (!derivedFallbackKey) {
    derivedFallbackKey = crypto.scryptSync(secretSource, "mediflow-phi-salt-v1", 32);
  }
  return derivedFallbackKey;
}

export function encryptPhi(plaintext) {
  if (plaintext == null) return "";
  const text = String(plaintext);
  if (!text) return "";
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", resolveEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return `mfv1.${iv.toString("base64")}.${cipher.getAuthTag().toString("base64")}.${encrypted.toString("base64")}`;
}

export function decryptPhi(payload) {
  if (!payload || typeof payload !== "string") return "";
  if (!payload.startsWith("mfv1.")) return payload;
  const [, ivB64, tagB64, dataB64] = payload.split(".");
  if (!ivB64 || !tagB64 || !dataB64) return "";
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", resolveEncryptionKey(), Buffer.from(ivB64, "base64"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(dataB64, "base64")), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
}

export function hashOtpCode(phone, otp) {
  const normalizedPhone = String(phone || "").replace(/\D/g, "");
  return crypto
    .createHmac("sha256", resolveEncryptionKey())
    .update(`${normalizedPhone}:${String(otp || "").trim()}`)
    .digest("hex");
}

export function signQrCheckInToken(payload) {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = crypto
    .createHmac("sha256", resolveEncryptionKey())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${signature}`;
}

export function verifyQrCheckInToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", resolveEncryptionKey())
    .update(encoded)
    .digest("base64url");
  const providedBuf = Buffer.from(providedSig);
  const expectedBuf = Buffer.from(expectedSig);
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }
  try {
    return JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}
