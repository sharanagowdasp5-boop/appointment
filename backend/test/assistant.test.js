import test from "node:test";
import assert from "node:assert/strict";
import { generateAssistantReply } from "../src/controllers/assistant.js";

function withGeminiConfig(callback, { apiKey = "test-gemini-key", model = "gemini-3.5-flash-lite" } = {}) {
  const previousKey = process.env.GEMINI_API_KEY;
  const previousModel = process.env.GEMINI_MODEL;
  process.env.GEMINI_API_KEY = apiKey;
  process.env.GEMINI_MODEL = model;
  return Promise.resolve()
    .then(callback)
    .finally(() => {
      if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = previousKey;
      if (previousModel === undefined) delete process.env.GEMINI_MODEL;
      else process.env.GEMINI_MODEL = previousModel;
    });
}

test("Gemini request trims the key and sends it in a header without putting it in the URL", () => withGeminiConfig(async () => {
  let requestUrl;
  let requestOptions;
  const reply = await generateAssistantReply("How do I book?", "{}", async (url, options) => {
    requestUrl = url;
    requestOptions = options;
    return {
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: "Choose a doctor and request a slot." }] } }] }),
    };
  });

  assert.equal(reply, "Choose a doctor and request a slot.");
  assert.equal(requestUrl, "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent");
  assert.equal(requestUrl.includes("test-gemini-key"), false);
  assert.equal(requestOptions.method, "POST");
  assert.equal(requestOptions.headers["x-goog-api-key"], "test-gemini-key");
  assert.equal(JSON.parse(requestOptions.body).contents[0].parts[0].text, "How do I book?");
}, { apiKey: " test-gemini-key " }));

test("Gemini authorization, model, quota, and server failures map to safe actionable responses", () => withGeminiConfig(async () => {
  const originalConsoleError = console.error;
  console.error = () => {};
  try {
    const cases = [
      [401, 503, "credentials are invalid"],
      [403, 503, "credentials are invalid"],
      [404, 503, "model was not found"],
      [429, 503, "busy right now"],
      [500, 502, "temporarily unavailable"],
    ];
    for (const [providerStatus, expectedStatus, expectedMessage] of cases) {
      await assert.rejects(
        generateAssistantReply("How do I book?", "{}", async () => ({
          ok: false,
          status: providerStatus,
          json: async () => ({ error: { message: "Provider detail" } }),
        })),
        (error) => error.status === expectedStatus && error.expose === true && error.message.includes(expectedMessage),
      );
    }
  } finally {
    console.error = originalConsoleError;
  }
}));

test("Gemini network errors and timeouts return explicit safe failures", () => withGeminiConfig(async () => {
  const originalConsoleError = console.error;
  console.error = () => {};
  try {
    await assert.rejects(
      generateAssistantReply("How do I book?", "{}", async () => {
        throw Object.assign(new Error("request timed out"), { name: "TimeoutError" });
      }),
      (error) => error.status === 502 && error.message.includes("timed out"),
    );
    await assert.rejects(
      generateAssistantReply("How do I book?", "{}", async () => {
        throw new Error("network down");
      }),
      (error) => error.status === 502 && error.message.includes("could not connect"),
    );
  } finally {
    console.error = originalConsoleError;
  }
}));

test("missing Gemini configuration is reported without making a provider request", async () => {
  const previousKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  const originalConsoleError = console.error;
  console.error = () => {};
  try {
    await assert.rejects(
      generateAssistantReply("How do I book?", "{}", async () => {
        throw new Error("Provider must not be called");
      }),
      (error) => error.status === 503 && error.expose === true && error.message.includes("not configured"),
    );
  } finally {
    console.error = originalConsoleError;
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }
});
