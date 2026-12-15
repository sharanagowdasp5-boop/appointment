import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import multer from "multer";
import { v2 as cloudinary } from "cloudinary";
import { AppError } from "../middleware/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STORAGE_ROOT = path.resolve(__dirname, "../../storage");
export const HOSPITAL_DOCUMENTS_DIR = path.join(STORAGE_ROOT, "hospital-documents");
export const HOSPITAL_MEDIA_DIR = path.join(STORAGE_ROOT, "hospital-media");

export const MAX_HOSPITAL_DOCUMENT_BYTES = 10 * 1024 * 1024;
export const MAX_HOSPITAL_MEDIA_BYTES = 5 * 1024 * 1024;

const DOCUMENT_TYPES = new Map([
  ["application/pdf", { ext: "pdf", signature: Buffer.from("%PDF-") }],
  ["image/jpeg", { ext: "jpg", signature: Buffer.from([0xff, 0xd8, 0xff]) }],
  ["image/png", { ext: "png", signature: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) }],
]);

const MEDIA_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function hasCloudinaryConfig() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME
    && process.env.CLOUDINARY_API_KEY
    && process.env.CLOUDINARY_API_SECRET,
  );
}

if (hasCloudinaryConfig()) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
}

function resolveInsideRoot(rootDir, targetPath) {
  const normalizedRoot = path.resolve(rootDir);
  const resolved = path.resolve(normalizedRoot, targetPath);
  if (resolved !== normalizedRoot && !resolved.startsWith(`${normalizedRoot}${path.sep}`)) {
    throw new AppError(400, "Invalid file path.");
  }
  return resolved;
}

export function sanitizeDocumentTitle(value, fallback = "Hospital document") {
  const cleaned = String(value || "")
    .replace(/[\\/\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
  return cleaned || fallback;
}

export function isValidHospitalDocumentFile(file) {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) return false;
  const spec = DOCUMENT_TYPES.get(file.mimetype);
  if (!spec) return false;
  if (file.buffer.length < spec.signature.length) return false;
  return file.buffer.subarray(0, spec.signature.length).equals(spec.signature);
}

export function isValidHospitalMediaFile(file) {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) return false;
  const { buffer, mimetype } = file;
  if (mimetype === "image/png") {
    return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (mimetype === "image/jpeg") {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  return mimetype === "image/webp"
    && buffer.length >= 12
    && buffer.toString("ascii", 0, 4) === "RIFF"
    && buffer.toString("ascii", 8, 12) === "WEBP";
}

export const receiveHospitalDocument = (request, response, next) => {
  const parse = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_HOSPITAL_DOCUMENT_BYTES, files: 1 },
    fileFilter: (_req, file, callback) => {
      if (!DOCUMENT_TYPES.has(file.mimetype)) {
        return callback(new AppError(400, "Only PDF, JPG, and PNG documents are supported."));
      }
      return callback(null, true);
    },
  }).single("document");

  parse(request, response, (error) => {
    if (error?.code === "LIMIT_FILE_SIZE") {
      return next(new AppError(413, "Hospital documents must be 10 MB or smaller."));
    }
    if (error?.code?.startsWith("LIMIT_")) {
      return next(new AppError(400, "Upload one hospital document using the document field."));
    }
    return next(error);
  });
};

export const receiveHospitalMedia = (label = "hospital media") => {
  const parse = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_HOSPITAL_MEDIA_BYTES, files: 1 },
    fileFilter: (_req, file, callback) => {
      if (!MEDIA_TYPES.has(file.mimetype)) {
        return callback(new AppError(400, `Choose a JPEG, PNG, or WebP ${label}.`));
      }
      return callback(null, true);
    },
  }).single("image");

  return (request, response, next) => {
    parse(request, response, (error) => {
      if (error?.code === "LIMIT_FILE_SIZE") {
        return next(new AppError(413, "Hospital images must be 5 MB or smaller."));
      }
      if (error?.code?.startsWith("LIMIT_")) {
        return next(new AppError(400, `Upload one image using the image field.`));
      }
      return next(error);
    });
  };
};

export async function storeHospitalDocument(file, hospitalId) {
  if (!file) throw new AppError(400, "Select a PDF, JPG, or PNG document to upload.");
  if (!isValidHospitalDocumentFile(file)) {
    throw new AppError(400, "The uploaded file content does not match a valid PDF, JPG, or PNG format.");
  }
  const spec = DOCUMENT_TYPES.get(file.mimetype);
  const safeHospitalId = String(hospitalId).replace(/[^a-f0-9]/gi, "");
  if (!safeHospitalId) throw new AppError(400, "Invalid hospital identifier.");

  const relativeKey = path.join(safeHospitalId, `${randomUUID()}.${spec.ext}`);
  const absolutePath = resolveInsideRoot(HOSPITAL_DOCUMENTS_DIR, relativeKey);
  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
  await fs.writeFile(absolutePath, file.buffer, { mode: 0o600 });

  return {
    storageKey: relativeKey.replaceAll(path.sep, "/"),
    mimeType: file.mimetype,
    bytes: file.buffer.length,
    originalName: sanitizeDocumentTitle(file.originalname, `document.${spec.ext}`),
  };
}

export async function readHospitalDocumentBuffer(storageKey) {
  if (!storageKey || typeof storageKey !== "string") {
    throw new AppError(404, "Hospital document file was not found.");
  }
  const absolutePath = resolveInsideRoot(HOSPITAL_DOCUMENTS_DIR, storageKey);
  try {
    return await fs.readFile(absolutePath);
  } catch (error) {
    if (error?.code === "ENOENT") {
      throw new AppError(404, "Hospital document file was not found in secure storage.");
    }
    throw error;
  }
}

export async function deleteHospitalDocumentFile(storageKey) {
  if (!storageKey || typeof storageKey !== "string") return;
  const absolutePath = resolveInsideRoot(HOSPITAL_DOCUMENTS_DIR, storageKey);
  try {
    await fs.unlink(absolutePath);
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
}

export async function storeHospitalMediaImage(file, hospitalId, kind = "logo") {
  if (!file) throw new AppError(400, `Choose a JPEG, PNG, or WebP ${kind} image to upload.`);
  if (!isValidHospitalMediaFile(file)) {
    throw new AppError(400, "The selected file is not a valid JPEG, PNG, or WebP image.");
  }

  if (hasCloudinaryConfig()) {
    const uploaded = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream({
        folder: "medibook/hospital-images",
        public_id: `hospital-${kind}-${hospitalId}-${randomUUID()}`,
        resource_type: "image",
        allowed_formats: ["jpg", "jpeg", "png", "webp"],
        overwrite: true,
        invalidate: true,
      }, (error, result) => {
        if (error) return reject(new AppError(502, `The hospital ${kind} image could not be stored securely.`));
        if (!result?.secure_url) return reject(new AppError(502, `The image service did not return a secure ${kind} image.`));
        return resolve(result);
      });
      stream.end(file.buffer);
    });
    return uploaded.secure_url;
  }

  const extMap = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
  const ext = extMap[file.mimetype] || "png";
  const fileName = `${kind}-${randomUUID()}.${ext}`;
  const absolutePath = resolveInsideRoot(HOSPITAL_MEDIA_DIR, fileName);
  await fs.mkdir(HOSPITAL_MEDIA_DIR, { recursive: true });
  await fs.writeFile(absolutePath, file.buffer, { mode: 0o644 });
  return `/api/hospitals/media/${fileName}`;
}

export async function readHospitalMediaFile(fileName) {
  if (!/^(?:logo|cover|image|gallery)-[a-f0-9-]{36}\.(?:jpg|jpeg|png|webp)$/i.test(String(fileName || ""))) {
    throw new AppError(404, "Hospital media was not found.");
  }
  const absolutePath = resolveInsideRoot(HOSPITAL_MEDIA_DIR, fileName);
  try {
    const buffer = await fs.readFile(absolutePath);
    const ext = path.extname(fileName).toLowerCase();
    const mimeType = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
    return { buffer, mimeType };
  } catch (error) {
    if (error?.code === "ENOENT") throw new AppError(404, "Hospital media was not found.");
    throw error;
  }
}
