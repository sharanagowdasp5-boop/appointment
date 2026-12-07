import assert from "node:assert/strict";
import test from "node:test";
import { isE164PhoneNumber, isWhatsAppConfigured, sendAppointmentBookingSlip } from "../src/services/whatsapp.js";

const settings = {
  WHATSAPP_ACCESS_TOKEN: "test-token",
  WHATSAPP_PHONE_NUMBER_ID: "1234567890",
  WHATSAPP_TEMPLATE_NAME: "appointment_booking_slip",
  WHATSAPP_TEMPLATE_LANGUAGE: "en",
  WHATSAPP_GRAPH_API_VERSION: "v22.0",
};

test("WhatsApp delivery requires an international phone number", () => {
  assert.equal(isE164PhoneNumber("+919876543210"), true);
  assert.equal(isE164PhoneNumber("9876543210"), false);
  assert.equal(isWhatsAppConfigured(settings), true);
  assert.equal(isWhatsAppConfigured({}), false);
});

test("appointment slip uses the configured Meta template and queue details", async () => {
  let requestUrl;
  let requestOptions;
  const result = await sendAppointmentBookingSlip({
    phone: "+919876543210",
    patientName: "Example Patient",
    doctorName: "Dr. Example",
    hospitalName: "Example Hospital",
    date: "2026-12-10",
    slot: "10:30",
    queueToken: 12,
  }, {
    env: settings,
    fetchImpl: async (url, options) => {
      requestUrl = url;
      requestOptions = options;
      return { ok: true, status: 200, json: async () => ({ messages: [{ id: "wamid.example" }] }) };
    },
  });

  assert.equal(requestUrl, "https://graph.facebook.com/v22.0/1234567890/messages");
  assert.equal(requestOptions.headers.Authorization, "Bearer test-token");
  const body = JSON.parse(requestOptions.body);
  assert.equal(body.to, "919876543210");
  assert.equal(body.template.name, "appointment_booking_slip");
  assert.deepEqual(body.template.components[0].parameters.map(({ text }) => text), [
    "Example Patient",
    "Dr. Example",
    "Example Hospital",
    "2026-12-10",
    "10:30",
    "#12",
    "Pending doctor confirmation",
  ]);
  assert.deepEqual(result, { messageId: "wamid.example" });
});

test("confirmed appointments use the confirmation status parameter", async () => {
  let requestOptions;
  await sendAppointmentBookingSlip({
    phone: "+919876543210",
    patientName: "Example Patient",
    doctorName: "Dr. Example",
    hospitalName: "Example Hospital",
    date: "2026-12-10",
    slot: "10:30",
    queueToken: 12,
    confirmationStatus: "Confirmed",
  }, {
    env: settings,
    fetchImpl: async (_url, options) => {
      requestOptions = options;
      return { ok: true, status: 200, json: async () => ({ messages: [{ id: "wamid.confirmed" }] }) };
    },
  });
  const body = JSON.parse(requestOptions.body);
  assert.equal(body.template.components[0].parameters.at(-1).text, "Confirmed");
});
