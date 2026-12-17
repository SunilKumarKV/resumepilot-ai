import { BadRequestException } from "@nestjs/common";

export function interviewInstant(local: string, timezone: string) {
  const invalid = () => new BadRequestException("Choose a valid interview date, time, and IANA timezone.");
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(local)) throw invalid();
  const utc = new Date(`${local}:00Z`);
  if (!Number.isFinite(+utc) || utc.toISOString().slice(0, 16) !== local) throw invalid();
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    });
  } catch { throw invalid(); }
  const localAt = (date: Date) => {
    const parts = Object.fromEntries(formatter.formatToParts(date).map(({ type, value }) => [type, value]));
    return `${parts.year.padStart(4, "0")}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  };
  const instants = new Set<number>();
  for (const days of [-1, 0, 1]) {
    const sample = new Date(+utc + days * 86_400_000);
    const offset = +new Date(`${localAt(sample)}:00Z`) - +sample;
    const candidate = +utc - offset;
    if (localAt(new Date(candidate)) === local) instants.add(candidate);
  }
  if (instants.size !== 1) {
    throw new BadRequestException("That time is skipped or repeated in this timezone. Choose another time.");
  }
  return new Date([...instants][0]);
}
