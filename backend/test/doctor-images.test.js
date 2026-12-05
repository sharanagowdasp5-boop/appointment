import test from "node:test";
import assert from "node:assert/strict";
import { isSupportedDoctorImage } from "../src/doctor-images.js";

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
