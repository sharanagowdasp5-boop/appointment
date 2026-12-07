export function hospitalClock(timeZone = "Asia/Kolkata", instant = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return { date: `${values.year}-${values.month}-${values.day}`, time: `${values.hour}:${values.minute}` };
}

export function isPastSlot(date, slot, timeZone = "Asia/Kolkata", instant = new Date()) {
  const calendarDate = date instanceof Date ? date.toISOString().slice(0, 10) : date;
  const current = hospitalClock(timeZone, instant);
  return calendarDate < current.date || (calendarDate === current.date && slot <= current.time);
}
