import multer from "multer";
import { v2 as cloudinary } from "cloudinary";
import { AppError } from "./middleware.js";

const imageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

if (process.env.CLOUDINARY_CLOUD_NAME) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
}

const parseImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_request, file, callback) => {
    if (!imageTypes.has(file.mimetype)) {
      return callback(new AppError(400, "Choose a JPEG, PNG, or WebP profile image."));
    }
    return callback(null, true);
  },
}).single("image");

export function receiveDoctorImage(request, response, next) {
  parseImage(request, response, (error) => {
    if (error?.code === "LIMIT_FILE_SIZE") return next(new AppError(413, "Profile images must be 5 MB or smaller."));
    if (error?.code?.startsWith("LIMIT_")) return next(new AppError(400, "Upload one profile image using the image field."));
    return next(error);
  });
}

export function isSupportedDoctorImage(file) {
  const { buffer, mimetype } = file;
  if (mimetype === "image/png") {
    return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
  if (mimetype === "image/jpeg") {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  return mimetype === "image/webp"
    && buffer.length >= 12
    && buffer.toString("ascii", 0, 4) === "RIFF"
    && buffer.toString("ascii", 8, 12) === "WEBP";
}

export function cloudinaryUploadError(error) {
  const status = Number(error?.http_code);
  if (status === 401 || status === 403) {
    return new AppError(503, "Image storage rejected its credentials. Check the Cloudinary cloud name, API key, and API secret.");
  }
  if (status === 404) {
    return new AppError(503, "The configured image storage cloud was not found. Check CLOUDINARY_CLOUD_NAME.");
  }
  return new AppError(502, "The profile image could not be stored securely.");
}

export async function uploadDoctorImage(file, doctorId) {
  if (!file) throw new AppError(400, "Choose a profile image to upload.");
  if (!isSupportedDoctorImage(file)) throw new AppError(400, "The selected file is not a valid JPEG, PNG, or WebP image.");
  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
    throw new AppError(503, "Doctor image uploads are not configured. Set the Cloudinary credentials on the backend.");
  }

  const uploaded = await new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({
      folder: "medibook/doctor-profiles",
      public_id: `doctor-${doctorId}`,
      resource_type: "image",
      allowed_formats: ["jpg", "jpeg", "png", "webp"],
      overwrite: true,
      invalidate: true,
    }, (error, result) => {
      if (error) {
        const status = Number(error.http_code);
        console.error("Cloudinary doctor image upload failed:", {
          ...(Number.isInteger(status) ? { status } : {}),
          errorName: typeof error.name === "string" ? error.name : "CloudinaryError",
        });
        return reject(cloudinaryUploadError(error));
      }
      if (!result?.secure_url) return reject(new AppError(502, "The image service did not return a secure profile image."));
      return resolve(result);
    });
    stream.end(file.buffer);
  });

  return uploaded.secure_url;
}
