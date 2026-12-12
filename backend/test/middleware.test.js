import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { AppError, errorHandler, validate } from "../src/middleware/index.js";

function invokeErrorHandler(error, nodeEnv) {
  const previousNodeEnv = process.env.NODE_ENV;
  const originalConsoleError = console.error;
  let statusCode;
  let body;
  process.env.NODE_ENV = nodeEnv;
  console.error = () => {};
  try {
    errorHandler(error, {}, {
      status(code) {
        statusCode = code;
        return this;
      },
      json(value) {
        body = value;
        return this;
      },
    }, () => {});
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    console.error = originalConsoleError;
  }
  return { statusCode, body };
}

test("development errors include sanitized diagnostics", () => {
  const result = invokeErrorHandler(
    new Error("Connection failed for mongodb+srv://user:secret@cluster.example/app"),
    "development",
  );
  assert.equal(result.statusCode, 500);
  assert.equal(result.body.message, "Connection failed for mongodb+srv://[REDACTED]@cluster.example/app");
  assert.deepEqual(result.body.error, { name: "Error" });
});

test("production errors keep internal details out of the response", () => {
  const result = invokeErrorHandler(new Error("Sensitive internal detail"), "production");
  assert.equal(result.statusCode, 500);
  assert.deepEqual(result.body, { message: "An unexpected error occurred. Please try again." });
});

test("production can expose explicitly safe upstream-service errors", () => {
  const result = invokeErrorHandler(
    new AppError(503, "The AI assistant credentials are invalid or not authorized.", undefined, { expose: true }),
    "production",
  );
  assert.equal(result.statusCode, 503);
  assert.deepEqual(result.body, { message: "The AI assistant credentials are invalid or not authorized." });
});

test("query validation stores parsed values without mutating Express request.query", () => {
  const request = {};
  const query = { latitude: "12.5", longitude: "77.6" };
  Object.defineProperty(request, "query", { get: () => query });
  let continued = false;
  validate(z.object({
    latitude: z.coerce.number(),
    longitude: z.coerce.number(),
  }), "query")(request, {}, (error) => {
    assert.equal(error, undefined);
    continued = true;
  });
  assert.equal(continued, true);
  assert.deepEqual(request.query, query);
  assert.deepEqual(request.validatedQuery, { latitude: 12.5, longitude: 77.6 });
});
