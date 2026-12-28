import { formatInTimeZone } from "date-fns-tz";
import {
  formatDuration,
  formatShortDate,
  formatTimeLabel,
  minutesToTime24,
} from "@/lib/booking";
import type { AvailabilityResponse, AvailabilitySlot } from "@/lib/storefront-types";
import type { ServiceRow, StaffRow } from "@/lib/data/types";

export interface AdminBookingServiceOption {
  id: string;
  name: string;
  durationMin: number;
  priceCents: number;
  addons: Array<{ id: string; name: string; durationMin: number; priceCents: number }>;
}

export interface AdminBookingStaffOption {
  id: string;
  displayName: string;
  serviceIds: string[];
}

export function toBookingServiceOptions(services: ServiceRow[]): AdminBookingServiceOption[] {
  return services
    .filter((service) => service.isActive)
    .map((service) => ({
      id: service.id,
      name: service.name,
      durationMin: service.durationMin,
      priceCents: service.priceCents,
      addons: service.addons
        .filter((addon) => addon.isActive)
        .map((addon) => ({
          id: addon.id,
          name: addon.name,
          durationMin: addon.durationMin,
          priceCents: addon.priceCents,
        })),
    }));
}

export function toBookingStaffOptions(staff: StaffRow[]): AdminBookingStaffOption[] {
  return staff
    .filter((member) => member.isActive)
    .map((member) => ({
      id: member.id,
      displayName: member.displayName,
      serviceIds: member.serviceIds,
    }));
}

export function localDateISO(iso: string, timeZone: string): string {
  return formatInTimeZone(new Date(iso), timeZone, "yyyy-MM-dd");
}

export function localTime24(iso: string, timeZone: string): string {
  return formatInTimeZone(new Date(iso), timeZone, "HH:mm");
}

export function localMinutes(iso: string, timeZone: string): number {
  const [hour, minute] = localTime24(iso, timeZone).split(":").map(Number);
  return hour * 60 + minute;
}

export function localTimeLabel(iso: string, timeZone: string): string {
  return formatTimeLabel(localTime24(iso, timeZone));
}

export function localTimeRangeLabel(startIso: string, endIso: string, timeZone: string): string {
  return `${localTimeLabel(startIso, timeZone)} – ${localTimeLabel(endIso, timeZone)}`;
}

/** "Wed, Dec 16 · 10:00 AM – 10:45 AM" in the tenant timezone. */
export function localDateTimeRangeLabel(
  startIso: string,
  endIso: string,
  timeZone: string,
): string {
  const day = formatShortDate(localDateISO(startIso, timeZone));
  return `${day} · ${localTimeRangeLabel(startIso, endIso, timeZone)}`;
}

/** "09:00:00" → 540 */
export function timeStringToMinutes(time: string): number {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
}

export function shiftsSummary(
  availability: Array<{ dayOfWeek: number; startTime: string; endTime: string }>,
  weekday: number,
): string {
  const shifts = availability.filter((block) => block.dayOfWeek === weekday);
  if (shifts.length === 0) return "Off";
  return shifts
    .map((block) => {
      const start = formatTimeLabel(minutesToTime24(timeStringToMinutes(block.startTime)));
      const end = formatTimeLabel(minutesToTime24(timeStringToMinutes(block.endTime)));
      return `${start} – ${end}`;
    })
    .join(", ");
}

export function adminDurationLabel(minutes: number): string {
  return formatDuration(minutes);
}

export function availabilityUrl(params: {
  slug: string;
  serviceId: string;
  addonIds: string[];
  staffId: string | null;
  from: string;
  to: string;
}): string {
  const search = new URLSearchParams({
    slug: params.slug,
    service: params.serviceId,
    from: params.from,
    to: params.to,
  });
  if (params.addonIds.length > 0) {
    search.set("addons", [...params.addonIds].sort().join(","));
  }
  if (params.staffId) search.set("staff", params.staffId);
  return `/api/availability?${search.toString()}`;
}

export function parseAvailabilityResponse(payload: unknown): AvailabilityResponse | null {
  if (
    typeof payload !== "object" ||
    payload === null ||
    !Array.isArray((payload as AvailabilityResponse).days)
  ) {
    return null;
  }
  return payload as AvailabilityResponse;
}

export function availabilityErrorMessage(payload: unknown): string | null {
  if (
    typeof payload === "object" &&
    payload !== null &&
    typeof (payload as { message?: unknown }).message === "string"
  ) {
    return (payload as { message: string }).message;
  }
  return null;
}

export type SlotLoadState = {
  key: string;
  slots: AvailabilitySlot[];
  error: string | null;
};
