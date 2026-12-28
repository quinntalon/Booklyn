import { formatMoney } from "./format";

export interface DayInfo {
  iso: string;
  weekdayShort: string;
  weekdayLong: string;
  dayNum: number;
  monthShort: string;
  monthLong: string;
  monthIndex: number;
  year: number;
}

export interface AddonSnapshot {
  id: string;
  name: string;
  durationMin: number;
  priceCents: number;
}

export interface StoredBooking {
  token: string;
  status?: string;
  cancelledAt?: string;
  tenantSlug: string;
  tenantName: string;
  tenantAddress: string;
  tenantCity: string;
  tenantPhone: string;
  tenantPhoneHref: string;
  tenantMapsUrl: string;
  currency: string;
  serviceId: string;
  serviceName: string;
  serviceDurationMin: number;
  addons: AddonSnapshot[];
  dateISO: string;
  time24: string;
  timeLabel: string;
  totalDurationMin: number;
  totalCents: number;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  notes: string;
  staffId: string | null;
  staffLabel: string;
  createdAt: string;
}

export interface ContactDetails {
  name: string;
  phone: string;
  email: string;
}

export interface BookingSummaryAddon {
  id: string | null;
  name: string;
  durationMin: number;
  priceCents: number;
}

export interface BookingSummary {
  id: string;
  manageToken: string;
  status: string;
  cancelledAt?: string | null;
  cancellationReason?: string | null;
  cancelledBy?: string | null;
  startAt: string;
  endAt: string;
  staffId: string;
  staffName: string | null;
  serviceId: string;
  serviceName: string;
  serviceDurationMin: number;
  addonsDurationMin: number;
  durationMin: number;
  servicePriceCents: number;
  addonsPriceCents: number;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  currency: string;
  dateISO: string;
  time24: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  notes: string;
  tenantSlug: string;
  tenantName: string;
  tenantAddress: string;
  tenantCity: string;
  tenantPhone: string;
  createdAt: string;
  addons: BookingSummaryAddon[];
}

export function parseCreateBookingResponse(payload: unknown): BookingSummary | null {
  if (typeof payload !== "object" || payload === null) return null;
  const booking = (payload as { booking?: unknown }).booking;
  if (typeof booking !== "object" || booking === null) return null;
  const value = booking as Partial<BookingSummary>;
  if (
    typeof value.id !== "string" ||
    typeof value.manageToken !== "string" ||
    typeof value.tenantSlug !== "string" ||
    typeof value.dateISO !== "string" ||
    typeof value.time24 !== "string" ||
    typeof value.totalCents !== "number" ||
    typeof value.durationMin !== "number" ||
    typeof value.serviceName !== "string" ||
    !Array.isArray(value.addons)
  ) {
    return null;
  }
  return value as BookingSummary;
}

const STORAGE_KEYS = {
  bookings: "aster.bookings.v2",
  contact: "aster.contact.v1",
} as const;

const MAX_SAVED_BOOKINGS = 12;

/* -------------------------------------------------------------------------- */
/* Date helpers — calendar dates are handled at UTC noon to avoid DST drift.   */
/* -------------------------------------------------------------------------- */

export function parseISODateUTC(iso: string): Date {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12));
}

export function toISODateUTC(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDaysISO(iso: string, days: number): string {
  const date = parseISODateUTC(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return toISODateUTC(date);
}

export function diffDaysISO(a: string, b: string): number {
  return Math.round(
    (parseISODateUTC(a).getTime() - parseISODateUTC(b).getTime()) / 86_400_000,
  );
}

export function minISO(a: string, b: string): string {
  return a <= b ? a : b;
}

export function maxISO(a: string, b: string): string {
  return a >= b ? a : b;
}

export function getDayInfo(iso: string): DayInfo {
  const date = parseISODateUTC(iso);
  return {
    iso,
    weekdayShort: new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      timeZone: "UTC",
    }).format(date),
    weekdayLong: new Intl.DateTimeFormat("en-US", {
      weekday: "long",
      timeZone: "UTC",
    }).format(date),
    dayNum: date.getUTCDate(),
    monthShort: new Intl.DateTimeFormat("en-US", {
      month: "short",
      timeZone: "UTC",
    }).format(date),
    monthLong: new Intl.DateTimeFormat("en-US", {
      month: "long",
      timeZone: "UTC",
    }).format(date),
    monthIndex: date.getUTCMonth(),
    year: date.getUTCFullYear(),
  };
}

export function formatFullDate(iso: string): string {
  const info = getDayInfo(iso);
  return `${info.weekdayLong}, ${info.monthLong} ${info.dayNum}`;
}

export function formatShortDate(iso: string): string {
  const info = getDayInfo(iso);
  return `${info.weekdayShort}, ${info.monthShort} ${info.dayNum}`;
}

export function getCalendarMonthCells(
  year: number,
  monthIndex: number,
): Array<{ iso: string; dayNum: number } | null> {
  const firstWeekday = new Date(Date.UTC(year, monthIndex, 1, 12)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0, 12)).getUTCDate();
  const cells: Array<{ iso: string; dayNum: number } | null> = [];

  for (let index = 0; index < firstWeekday; index += 1) cells.push(null);
  for (let day = 1; day <= daysInMonth; day += 1) {
    const iso = `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    cells.push({ iso, dayNum: day });
  }
  while (cells.length % 7 !== 0) cells.push(null);

  return cells;
}

/* -------------------------------------------------------------------------- */
/* Formatting                                                                  */
/* -------------------------------------------------------------------------- */

export function formatPrice(cents: number, currency = "GHS"): string {
  return formatMoney(cents, currency);
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

export function minutesToTime24(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function formatTimeLabel(time24: string): string {
  const [hourString, minuteString] = time24.split(":");
  const hour = Number(hourString);
  const minute = Number(minuteString);
  const period = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour12}:${String(minute).padStart(2, "0")} ${period}`;
}

/* -------------------------------------------------------------------------- */
/* Selection helpers                                                           */
/* -------------------------------------------------------------------------- */

export function getSelectedAddons<T extends { id: string }>(
  service: { addons: T[] },
  addonIds: string[],
): T[] {
  return service.addons.filter((addon) => addonIds.includes(addon.id));
}

export function getBookingTotals(
  service: { durationMin: number; priceCents: number } | null,
  selectedAddons: Array<{ durationMin: number; priceCents: number }>,
): { durationMin: number; totalCents: number } {
  if (!service) return { durationMin: 0, totalCents: 0 };
  return {
    durationMin:
      service.durationMin +
      selectedAddons.reduce((sum, addon) => sum + addon.durationMin, 0),
    totalCents:
      service.priceCents +
      selectedAddons.reduce((sum, addon) => sum + addon.priceCents, 0),
  };
}

export function isValidPhone(value: string): boolean {
  const digits = value.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15;
}

export function getFirstName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "friend";
  return trimmed.split(/\s+/)[0];
}

/* -------------------------------------------------------------------------- */
/* Local prototype storage                                                     */
/* -------------------------------------------------------------------------- */

function canUseStorage(): boolean {
  return typeof window !== "undefined";
}

export function loadBookings(): StoredBooking[] {
  if (!canUseStorage()) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.bookings);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StoredBooking =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as StoredBooking).token === "string" &&
        typeof (item as StoredBooking).tenantSlug === "string" &&
        typeof (item as StoredBooking).tenantName === "string" &&
        typeof (item as StoredBooking).dateISO === "string",
    );
  } catch {
    return [];
  }
}

export function saveBooking(booking: StoredBooking): void {
  if (!canUseStorage()) return;
  try {
    const next = [
      booking,
      ...loadBookings().filter((item) => item.token !== booking.token),
    ].slice(0, MAX_SAVED_BOOKINGS);
    window.localStorage.setItem(STORAGE_KEYS.bookings, JSON.stringify(next));
  } catch {
    // Local storage can be unavailable in private mode; the flow still works.
  }
}

export function findBookingByToken(token: string): StoredBooking | null {
  const normalized = token.trim().toLowerCase();
  if (!normalized) return null;
  return (
    loadBookings().find(
      (booking) => booking.token.toLowerCase() === normalized,
    ) ?? null
  );
}

export function updateStoredBooking(
  token: string,
  patch: Partial<StoredBooking>,
): StoredBooking | null {
  if (!canUseStorage()) return null;
  const normalized = token.trim().toLowerCase();
  if (!normalized) return null;
  const bookings = loadBookings();
  const index = bookings.findIndex(
    (booking) => booking.token.toLowerCase() === normalized,
  );
  if (index === -1) return null;
  const updated = { ...bookings[index], ...patch };
  bookings[index] = updated;
  try {
    window.localStorage.setItem(STORAGE_KEYS.bookings, JSON.stringify(bookings));
  } catch {
    // Ignore storage failures.
  }
  return updated;
}

/** Short human-friendly reference shown on the confirmation screen. */
export function formatBookingReference(token: string): string {
  const clean = token.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  if (clean.length <= 10) return token.toUpperCase();
  return `${clean.slice(0, 4)}-${clean.slice(4, 8)}`;
}

export function loadContact(): ContactDetails {
  if (!canUseStorage()) return { name: "", phone: "", email: "" };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.contact);
    if (!raw) return { name: "", phone: "", email: "" };
    const parsed = JSON.parse(raw) as Partial<ContactDetails>;
    return {
      name: typeof parsed.name === "string" ? parsed.name : "",
      phone: typeof parsed.phone === "string" ? parsed.phone : "",
      email: typeof parsed.email === "string" ? parsed.email : "",
    };
  } catch {
    return { name: "", phone: "", email: "" };
  }
}

export function saveContact(contact: ContactDetails): void {
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(STORAGE_KEYS.contact, JSON.stringify(contact));
  } catch {
    // Ignore storage failures.
  }
}

/* -------------------------------------------------------------------------- */
/* Calendar file                                                               */
/* -------------------------------------------------------------------------- */

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function toIcsDateTime(iso: string, time24: string, extraMinutes = 0): string {
  const [hour, minute] = time24.split(":").map(Number);
  const total = hour * 60 + minute + extraMinutes;
  const dayShift = Math.floor(total / 1440);
  const shiftedISO = addDaysISO(iso, dayShift);
  const withinDay = ((total % 1440) + 1440) % 1440;
  return `${shiftedISO.replace(/-/g, "")}T${minutesToTime24(withinDay).replace(":", "")}00`;
}

export function buildIcsFile(booking: StoredBooking): string {
  const dtStart = toIcsDateTime(booking.dateISO, booking.time24);
  const dtEnd = toIcsDateTime(booking.dateISO, booking.time24, booking.totalDurationMin);
  const dtStamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
  const lines = [`${booking.serviceName} with ${booking.staffLabel}.`];
  if (booking.addons.length > 0) {
    lines.push(
      `Add-ons: ${booking.addons.map((addon) => addon.name).join(", ")}`,
    );
  }
  lines.push(`Booking reference ${booking.token}. Pay at the studio.`);
  const description = escapeIcsText(lines.join("\n"));
  const location = [booking.tenantAddress, booking.tenantCity]
    .filter(Boolean)
    .join(", ");

  const eventLines = [
    "BEGIN:VEVENT",
    `UID:${booking.token}@${booking.tenantSlug}`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${escapeIcsText(`${booking.serviceName} — ${booking.tenantName}`)}`,
  ];
  if (location) {
    eventLines.push(`LOCATION:${escapeIcsText(location)}`);
  }
  eventLines.push(`DESCRIPTION:${description}`, "END:VEVENT");

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${booking.tenantSlug}//Booking//EN`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...eventLines,
    "END:VCALENDAR",
  ].join("\r\n");
}
