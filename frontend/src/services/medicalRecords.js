export function parsePrescriptionContent(content) {
  try {
    const data = JSON.parse(content);
    return data?.formatVersion === "medibook-prescription-v1" ? data : null;
  } catch {
    return null;
  }
}

export function formatPrescriptionContent(content) {
  const prescription = parsePrescriptionContent(content);
  if (!prescription) return content;
  return [
    `Diagnosis: ${prescription.diagnosis}`,
    ...(prescription.medicines || []).flatMap((medicine, index) => [
      `Medicine ${index + 1}: ${medicine.name}`,
      `Dosage: ${medicine.dosage}`,
      `Frequency: ${medicine.frequency}`,
      `Duration: ${medicine.duration}`,
    ]),
    `Instructions: ${prescription.instructions}`,
  ].join("\n");
}
