const appointmentIdPattern = /^[a-f\d]{24}$/i;
const appointmentQrPattern = /^medibook:appointment:([a-f\d]{24})$/i;

export function appointmentQrValue(appointmentId) {
  return `medibook:appointment:${appointmentId}`;
}

export function appointmentIdFromInput(value) {
  const input = String(value || "").trim();
  const qrMatch = appointmentQrPattern.exec(input);
  if (qrMatch) return qrMatch[1];
  return appointmentIdPattern.test(input) ? input : "";
}
