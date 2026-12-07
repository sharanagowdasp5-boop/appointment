import test from "node:test";
import assert from "node:assert/strict";
import { AppError } from "../src/middleware/index.js";
import { cloudinaryDepartmentUploadError, cloudinaryHospitalUploadError, cloudinaryUploadError, isSupportedDepartmentImage, isSupportedDoctorImage, uploadDepartmentImage, uploadDoctorImage, uploadHospitalImage } from "../src/services/doctor-images.js";

test("doctor profile uploads accept image signatures matching JPEG, PNG, or WebP MIME types", () => {
  assert.equal(isSupportedDoctorImage({
    mimetype: "image/jpeg",
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0x00]),
  }), true);
  assert.equal(isSupportedDoctorImage({
    mimetype: "image/png",
    buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  }), true);
  assert.equal(isSupportedDoctorImage({
    mimetype: "image/webp",
    buffer: Buffer.from("RIFF0000WEBP", "ascii"),
  }), true);
});

test("doctor profile uploads reject mismatched or unsupported file types", () => {
  assert.equal(isSupportedDoctorImage({
    mimetype: "image/png",
    buffer: Buffer.from("not an image"),
  }), false);
  assert.equal(isSupportedDoctorImage({
    mimetype: "application/pdf",
    buffer: Buffer.from("%PDF"),
  }), false);
});

test("department image uploads validate image signatures and report missing Cloudinary configuration", async (context) => {
  const credentials = ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"];
  const previous = Object.fromEntries(credentials.map((key) => [key, process.env[key]]));
  context.after(() => {
    for (const key of credentials) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });
  for (const key of credentials) delete process.env[key];

  const png = {
    mimetype: "image/png",
    buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  };
  assert.equal(isSupportedDepartmentImage(png), true);
  assert.equal(isSupportedDepartmentImage({ mimetype: "image/png", buffer: Buffer.from("not an image") }), false);
  await assert.rejects(
    uploadDepartmentImage(png, "507f1f77bcf86cd799439013"),
    (error) => error instanceof AppError
      && error.status === 503
      && error.message.includes("Department image uploads"),
  );
  assert.equal(cloudinaryDepartmentUploadError({ http_code: 500 }).message, "The department image could not be stored securely.");
});

test("doctor image uploads report missing Cloudinary credentials without contacting the provider", async (context) => {
  const credentials = ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"];
  const previous = Object.fromEntries(credentials.map((key) => [key, process.env[key]]));
  context.after(() => {
    for (const key of credentials) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });
  for (const key of credentials) delete process.env[key];

  await assert.rejects(
    uploadDoctorImage({
      mimetype: "image/png",
      buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    }, "507f1f77bcf86cd799439011"),
    (error) => error instanceof AppError
      && error.status === 503
      && error.message.includes("Cloudinary credentials"),
  );
});

test("hospital image uploads require Cloudinary credentials and use hospital-specific storage errors", async (context) => {
  const credentials = ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"];
  const previous = Object.fromEntries(credentials.map((key) => [key, process.env[key]]));
  context.after(() => {
    for (const key of credentials) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });
  for (const key of credentials) delete process.env[key];

  await assert.rejects(
    uploadHospitalImage({
      mimetype: "image/png",
      buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    }, "507f1f77bcf86cd799439012"),
    (error) => error instanceof AppError
      && error.status === 503
      && error.message.includes("Hospital image uploads"),
  );
  assert.equal(cloudinaryHospitalUploadError({ http_code: 500 }).message, "The hospital image could not be stored securely.");
});

test("Cloudinary authentication and cloud-name failures return actionable configuration errors", () => {
  assert.equal(cloudinaryUploadError({ http_code: 401 }).status, 503);
  assert.match(cloudinaryUploadError({ http_code: 401 }).message, /credentials/);
  assert.equal(cloudinaryUploadError({ http_code: 404 }).status, 503);
  assert.match(cloudinaryUploadError({ http_code: 404 }).message, /CLOUDINARY_CLOUD_NAME/);
  assert.equal(cloudinaryUploadError({ http_code: 500 }).status, 502);
  assert.equal(cloudinaryUploadError({ http_code: 500 }).message, "The profile image could not be stored securely.");
});
