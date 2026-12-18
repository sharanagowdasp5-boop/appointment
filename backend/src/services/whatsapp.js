const e164PhonePattern = /^\+[1-9]\d{7,14}$/;

const requiredWhatsAppSettings = [
  "WHATSAPP_ACCESS_TOKEN",
  "WHATSAPP_PHONE_NUMBER_ID",
  "WHATSAPP_TEMPLATE_NAME",
  "WHATSAPP_TEMPLATE_LANGUAGE",
  "WHATSAPP_GRAPH_API_VERSION",
];

export function isE164PhoneNumber(value) {
  return e164PhonePattern.test(value);
}

export function isWhatsAppConfigured(env = process.env) {
  return requiredWhatsAppSettings.every((name) => Boolean(env[name]?.trim()));
}

export async function sendAppointmentBookingSlip({
  phone,
  patientName,
  doctorName,
  hospitalName,
  date,
  slot,
  queueToken,
  confirmationStatus = "Pending doctor confirmation",
}, { env = process.env, fetchImpl = fetch } = {}) {
  if (!isWhatsAppConfigured(env)) throw new Error("WhatsApp Cloud API is not configured.");
  if (!isE164PhoneNumber(phone)) throw new Error("A WhatsApp number in international format is required.");
  if (!/^\d+$/.test(env.WHATSAPP_PHONE_NUMBER_ID)) throw new Error("The WhatsApp phone number ID is invalid.");
  if (!/^v\d+\.\d+$/.test(env.WHATSAPP_GRAPH_API_VERSION)) throw new Error("The WhatsApp Graph API version is invalid.");
  if (!/^[a-z0-9_]+$/.test(env.WHATSAPP_TEMPLATE_NAME)) throw new Error("The WhatsApp template name is invalid.");
  if (!/^([a-z]{2})(?:_([A-Z]{2}))?$/.test(env.WHATSAPP_TEMPLATE_LANGUAGE)) throw new Error("The WhatsApp template language is invalid.");

  const endpoint = `https://graph.facebook.com/${env.WHATSAPP_GRAPH_API_VERSION}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
  const response = await fetchImpl(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: phone.slice(1),
      type: "template",
      template: {
        name: env.WHATSAPP_TEMPLATE_NAME,
        language: { code: env.WHATSAPP_TEMPLATE_LANGUAGE },
        components: [{
          type: "body",
          parameters: [
            patientName,
            doctorName,
            hospitalName,
            date,
            slot,
            `#${queueToken}`,
            confirmationStatus,
          ].map((text) => ({ type: "text", text: String(text) })),
        }],
      },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const payload = await response.json();
  if (!response.ok || !payload.messages?.[0]?.id) {
    const error = new Error("Meta WhatsApp API rejected the appointment slip.");
    error.status = response.status;
    error.code = payload.error?.code;
    throw error;
  }
  return { messageId: payload.messages[0].id };
}
