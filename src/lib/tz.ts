import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

export interface ZonedNowInfo {
  todayISO: string;
  /** 0 = Sunday … 6 = Saturday in the tenant timezone. */
  weekday: number;
  /** Minutes since local midnight. */
  minutes: number;
}

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function readZonedParts(now: Date, timeZone: string): ZonedNowInfo {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    weekday: "short",
  }).formatToParts(now);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const hour = Number(pick("hour")) % 24;
  const minute = Number(pick("minute"));
  return {
    todayISO: `${pick("year")}-${pick("month")}-${pick("day")}`,
    weekday: WEEKDAY_INDEX[pick("weekday")] ?? 0,
    minutes: hour * 60 + (Number.isFinite(minute) ? minute : 0),
  };
}

/** Current local date, weekday and minute-of-day for a tenant timezone. */
export function getZonedNowInfo(timeZone: string, now: Date = new Date()): ZonedNowInfo {
  try {
    return readZonedParts(now, timeZone);
  } catch {
    return readZonedParts(now, "UTC");
  }
}

/** Converts a local datetime input ("2026-12-24T18:00") in the tenant timezone to UTC. */
export function localInputToUtc(local: string, timeZone: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  try {
    const date = fromZonedTime(local, timeZone);
    return Number.isNaN(date.getTime()) ? null : date;
  } catch {
    return null;
  }
}

/** UTC ISO timestamp → local datetime input value in the tenant timezone. */
export function utcToLocalInput(iso: string, timeZone: string): string {
  try {
    return formatInTimeZone(new Date(iso), timeZone, "yyyy-MM-dd'T'HH:mm");
  } catch {
    return "";
  }
}

export function formatLocalDateTime(iso: string, timeZone: string): string {
  try {
    return formatInTimeZone(new Date(iso), timeZone, "EEE, MMM d · h:mm a");
  } catch {
    return iso;
  }
}

export function formatLocalDateRange(startIso: string, endIso: string, timeZone: string): string {
  try {
    const start = new Date(startIso);
    const end = new Date(endIso);
    const sameDay =
      formatInTimeZone(start, timeZone, "yyyy-MM-dd") ===
      formatInTimeZone(end, timeZone, "yyyy-MM-dd");
    if (sameDay) {
      return `${formatInTimeZone(start, timeZone, "EEE, MMM d")} · ${formatInTimeZone(start, timeZone, "h:mm a")} – ${formatInTimeZone(end, timeZone, "h:mm a")}`;
    }
    return `${formatInTimeZone(start, timeZone, "EEE, MMM d, h:mm a")} – ${formatInTimeZone(end, timeZone, "EEE, MMM d, h:mm a")}`;
  } catch {
    return `${startIso} – ${endIso}`;
  }
}
