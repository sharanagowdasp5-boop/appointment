export const BED_STATUSES = Object.freeze([
  "available",
  "occupied",
  "reserved",
  "cleaning",
  "maintenance",
  "blocked",
]);

export const BED_EDITABLE_STATUSES = Object.freeze(BED_STATUSES.filter((status) => status !== "occupied"));

export const BED_TYPES = Object.freeze([
  "general",
  "semi_private",
  "private",
  "icu",
  "emergency",
  "maternity",
  "pediatric",
  "isolation",
  "other",
]);
