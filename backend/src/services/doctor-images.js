import multer from "multer";
import { randomUUID } from "node:crypto";
import { v2 as cloudinary } from "cloudinary";
import { AppError } from "../middleware/index.js";

const imageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

if (process.env.CLOUDINARY_CLOUD_NAME) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
}

function createImageReceiver(imageLabel) {
  const parseImage = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter: (_request, file, callback) => {
      if (!imageTypes.has(file.mimetype)) {
        return callback(new AppError(400, `Choose a JPEG, PNG, or WebP ${imageLabel} image.`));
      }
      return callback(null, true);
    },
  }).single("image");

  return function receiveImage(request, response, next) {
    parseImage(request, response, (error) => {
      const title = `${imageLabel[0].toUpperCase()}${imageLabel.slice(1)}`;
      if (error?.code === "LIMIT_FILE_SIZE") return next(new AppError(413, `${title} images must be 5 MB or smaller.`));
      if (error?.code?.startsWith("LIMIT_")) return next(new AppError(400, `Upload one ${imageLabel} image using the image field.`));
      return next(error);
    });
  };
}

export const receiveDoctorImage = createImageReceiver("profile");
export const receiveHospitalImage = createImageReceiver("hospital");
export const receiveDepartmentImage = createImageReceiver("department");
export const receiveRoomImage = createImageReceiver("room");

function isSupportedImage(file) {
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

export function isSupportedDoctorImage(file) {
  return isSupportedImage(file);
}

export function isSupportedDepartmentImage(file) {
  return isSupportedImage(file);
}

export function cloudinaryUploadError(error) {
  return cloudinaryImageUploadError(error, "profile");
}

export function cloudinaryHospitalUploadError(error) {
  return cloudinaryImageUploadError(error, "hospital");
}

export function cloudinaryDepartmentUploadError(error) {
  return cloudinaryImageUploadError(error, "department");
}

function cloudinaryImageUploadError(error, imageLabel) {
  const status = Number(error?.http_code);
  if (status === 401 || status === 403) {
    return new AppError(503, "Image storage rejected its credentials. Check the Cloudinary cloud name, API key, and API secret.");
  }
  if (status === 404) {
    return new AppError(503, "The configured image storage cloud was not found. Check CLOUDINARY_CLOUD_NAME.");
  }
  return new AppError(502, `The ${imageLabel} image could not be stored securely.`);
}

async function uploadImage(file, id, { folder, publicIdPrefix, imageLabel, ownerLabel, mapUploadError }) {
  if (!file) throw new AppError(400, `Choose a ${imageLabel} image to upload.`);
  if (!isSupportedImage(file)) throw new AppError(400, "The selected file is not a valid JPEG, PNG, or WebP image.");
  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
    throw new AppError(503, `${ownerLabel} image uploads are not configured. Set the Cloudinary credentials on the backend.`);
  }

  const uploaded = await new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({
      folder,
      public_id: `${publicIdPrefix}-${id}`,
      resource_type: "image",
      allowed_formats: ["jpg", "jpeg", "png", "webp"],
      overwrite: true,
      invalidate: true,
    }, (error, result) => {
      if (error) {
        const status = Number(error.http_code);
        console.error(`Cloudinary ${ownerLabel.toLowerCase()} image upload failed:`, {
          ...(Number.isInteger(status) ? { status } : {}),
          errorName: typeof error.name === "string" ? error.name : "CloudinaryError",
        });
        return reject(mapUploadError(error));
      }
      if (!result?.secure_url) return reject(new AppError(502, `The image service did not return a secure ${imageLabel} image.`));
      return resolve(result);
    });
    stream.end(file.buffer);
  });

  return uploaded.secure_url;
}

export async function uploadDoctorImage(file, doctorId) {
  return uploadImage(file, doctorId, {
    folder: "medibook/doctor-profiles",
    publicIdPrefix: "doctor",
    imageLabel: "profile",
    ownerLabel: "Doctor",
    mapUploadError: cloudinaryUploadError,
  });
}

export async function uploadHospitalImage(file, hospitalId) {
  return uploadImage(file, hospitalId, {
    folder: "medibook/hospital-images",
    publicIdPrefix: "hospital",
    imageLabel: "hospital",
    ownerLabel: "Hospital",
    mapUploadError: cloudinaryHospitalUploadError,
  });
}

export async function uploadHospitalGalleryImage(file, hospitalId) {
  return uploadImage(file, `${hospitalId}-${randomUUID()}`, {
    folder: "medibook/hospital-images",
    publicIdPrefix: "hospital-gallery",
    imageLabel: "hospital gallery",
    ownerLabel: "Hospital",
    mapUploadError: cloudinaryHospitalUploadError,
  });
}

export async function uploadDepartmentImage(file, departmentId) {
  return uploadImage(file, departmentId, {
    folder: "medibook/department-images",
    publicIdPrefix: "department",
    imageLabel: "department",
    ownerLabel: "Department",
    mapUploadError: cloudinaryDepartmentUploadError,
  });
}

export async function uploadRoomImage(file, roomId) {
  return uploadImage(file, roomId, {
    folder: "medibook/room-images",
    publicIdPrefix: "room",
    imageLabel: "room",
    ownerLabel: "Room",
    mapUploadError: (error) => cloudinaryImageUploadError(error, "room"),
  });
}

export async function deleteDepartmentImage(departmentId) {
  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
    throw new AppError(503, "Department image storage is not configured. Set the Cloudinary credentials on the backend.");
  }
  try {
    const result = await cloudinary.uploader.destroy(
      `medibook/department-images/department-${departmentId}`,
      { resource_type: "image", invalidate: true },
    );
    if (result?.result !== "ok" && result?.result !== "not found") {
      throw new AppError(502, "The department image could not be removed from Cloudinary.");
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    const status = Number(error?.http_code);
    if (status === 401 || status === 403) {
      throw new AppError(503, "Image storage rejected its credentials. Check the Cloudinary cloud name, API key, and API secret.");
    }
    if (status === 404) {
      throw new AppError(503, "The configured image storage cloud was not found. Check CLOUDINARY_CLOUD_NAME.");
    }
    console.error("Cloudinary department image deletion failed:", {
      ...(Number.isInteger(status) ? { status } : {}),
      errorName: typeof error?.name === "string" ? error.name : "CloudinaryError",
    });
    throw new AppError(502, "The department image could not be removed from Cloudinary.");
  }
}
