export function formatDoctorExperience(experience) {
  const value = typeof experience === "string" || typeof experience === "number"
    ? String(experience).trim()
    : "";
  if (!value) return "Not listed";

  const match = value.match(/^(\d+(?:\.\d+)?)(\+)?(?:\s*(?:years?|yrs?))?$/i);
  if (!match) return value;

  const years = Number(match[1]);
  const suffix = match[2] || "";
  return `${match[1]}${suffix} ${years === 1 && !suffix ? "year" : "years"}`;
}
