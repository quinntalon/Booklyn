import { WEEKDAYS } from "./format";

export interface DayHours {
  /** Minutes from local midnight. */
  open: number;
  close: number;
}

export type WeeklyHours = ReadonlyArray<DayHours | null>;

export interface HoursEntry {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

export interface HoursRow {
  label: string;
  hours: string;
  closed: boolean;
}

export interface OpenStatus {
  open: boolean;
  label: string;
}

const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export function parseTimeToMinutes(time: string): number {
  const [hourPart = "0", minutePart = "0"] = time.split(":");
  return Number(hourPart) * 60 + Number(minutePart);
}

/** Collapses every staff member's weekly shifts into one opening envelope per weekday. */
export function weeklyHoursFromEntries(entries: readonly HoursEntry[]): WeeklyHours {
  const result: Array<DayHours | null> = Array.from({ length: 7 }, () => null);
  for (const entry of entries) {
    if (!Number.isInteger(entry.dayOfWeek) || entry.dayOfWeek < 0 || entry.dayOfWeek > 6) continue;
    const open = parseTimeToMinutes(entry.startTime);
    const close = parseTimeToMinutes(entry.endTime);
    if (!Number.isFinite(open) || !Number.isFinite(close) || close <= open) continue;
    const existing = result[entry.dayOfWeek];
    result[entry.dayOfWeek] = existing
      ? { open: Math.min(existing.open, open), close: Math.max(existing.close, close) }
      : { open, close };
  }
  return result;
}

export function weekdayOfISO(iso: string): number {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay();
}

function shiftISO(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days, 12));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

export function getDayHours(hours: WeeklyHours, iso: string): DayHours | null {
  return hours[weekdayOfISO(iso)] ?? null;
}

export function isOpenOnDate(hours: WeeklyHours, iso: string): boolean {
  return getDayHours(hours, iso) !== null;
}

export function firstOpenDate(hours: WeeklyHours, fromISO: string, maxLookahead = 14): string {
  for (let offset = 0; offset < maxLookahead; offset += 1) {
    const iso = shiftISO(fromISO, offset);
    if (isOpenOnDate(hours, iso)) return iso;
  }
  return fromISO;
}

export function formatCompactTime(minutes: number): string {
  const hour24 = Math.floor(minutes / 60);
  const minute = minutes % 60;
  const period = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return minute === 0
    ? `${hour12} ${period}`
    : `${hour12}:${String(minute).padStart(2, "0")} ${period}`;
}

export function formatHoursRange(day: DayHours | null): string {
  if (!day) return "Closed";
  return `${formatCompactTime(day.open)} – ${formatCompactTime(day.close)}`;
}

/** Groups consecutive weekdays with identical hours, Monday first. */
export function buildWeeklyHoursRows(hours: WeeklyHours): HoursRow[] {
  const rows: HoursRow[] = [];
  let index = 0;

  while (index < WEEK_ORDER.length) {
    const weekday = WEEK_ORDER[index];
    const day = hours[weekday] ?? null;
    let end = index;
    while (end + 1 < WEEK_ORDER.length) {
      const nextDay = hours[WEEK_ORDER[end + 1]] ?? null;
      const same =
        (day === null && nextDay === null) ||
        (day !== null &&
          nextDay !== null &&
          day.open === nextDay.open &&
          day.close === nextDay.close);
      if (!same) break;
      end += 1;
    }

    const label =
      end === index
        ? WEEKDAYS[weekday]
        : `${SHORT_DAYS[weekday]} – ${SHORT_DAYS[WEEK_ORDER[end]]}`;
    rows.push({ label, hours: formatHoursRange(day), closed: day === null });
    index = end + 1;
  }

  return rows;
}

export function describeClosedDays(hours: WeeklyHours): string | null {
  const closed = WEEK_ORDER.filter((weekday) => !hours[weekday]);
  if (closed.length === 0) return null;
  if (closed.length === 7) return "Closed every day";
  if (closed.length === 1) return `Closed ${WEEKDAYS[closed[0]]}s`;
  return `Closed ${closed.map((weekday) => SHORT_DAYS[weekday]).join(", ")}`;
}

export function openStatusFromLocal(
  hours: WeeklyHours,
  weekday: number,
  minutes: number,
): OpenStatus {
  const today = hours[weekday] ?? null;
  if (today) {
    if (minutes < today.open) {
      return { open: false, label: `Opens today at ${formatCompactTime(today.open)}` };
    }
    if (minutes < today.close) {
      return { open: true, label: `Open today · until ${formatCompactTime(today.close)}` };
    }
  }

  for (let offset = 1; offset <= 7; offset += 1) {
    const nextWeekday = (weekday + offset) % 7;
    if (hours[nextWeekday]) {
      const dayName = offset === 1 ? "tomorrow" : WEEKDAYS[nextWeekday];
      return {
        open: false,
        label: today ? `Closed now · opens ${dayName}` : `Closed today · opens ${dayName}`,
      };
    }
  }

  return { open: false, label: "Closed today" };
}
