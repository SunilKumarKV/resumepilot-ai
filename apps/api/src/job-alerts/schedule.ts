import type { JobDigestFrequency } from "../generated/prisma/enums.js";

export function validTimezone(value: string) {
  if (value.startsWith("+") || value.startsWith("-")) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function wallTime(date: Date, zone: string) {
  const format = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  const parts = Object.fromEntries(format.formatToParts(date).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
}

export function nextDigest(now: Date, frequency: JobDigestFrequency, zone: string) {
  const local = new Date(wallTime(now, zone));
  local.setUTCDate(local.getUTCDate() + (frequency === "daily" ? 1 : 7));
  local.setUTCHours(9, 0, 0, 0);
  const target = local.getTime();
  // Resolve the offset at the scheduled local time, including daylight-saving changes.
  const first = target + target - wallTime(local, zone);
  return new Date(first + target - wallTime(new Date(first), zone));
}
