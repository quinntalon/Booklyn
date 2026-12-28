import { z } from "zod";
import { formatInTimeZone } from "date-fns-tz";
import { withRole } from "@/lib/db";
import { addDaysISO, diffDaysISO, formatTimeLabel } from "@/lib/booking";
import type { AvailabilityResponse, AvailabilitySlot } from "@/lib/storefront-types";

export type AvailabilityErrorCode =
  | "TENANT_UNAVAILABLE"
  | "SERVICE_UNAVAILABLE"
  | "STAFF_UNAVAILABLE"
  | "INVALID_INPUT"
  | "INTERNAL";

export class AvailabilityError extends Error {
  code: AvailabilityErrorCode;

  constructor(code: AvailabilityErrorCode, message: string) {
    super(message);
    this.name = "AvailabilityError";
    this.code = code;
  }
}

export interface AvailabilityInput {
  slug: string;
  serviceId: string;
  addonIds: string[];
  staffId: string | null;
  from: string;
  to: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_RANGE_DAYS = 31;

export const availabilityQuerySchema = z
  .object({
    slug: z.string().min(1).max(60),
    service: z.string().regex(UUID_RE),
    addons: z.string().max(1200).optional().default(""),
    staff: z.string().max(64).optional().default(""),
    from: z.string().regex(DATE_RE),
    to: z.string().regex(DATE_RE),
  })
  .transform((value) => ({
    slug: value.slug.trim().toLowerCase(),
    serviceId: value.service,
    addonIds: Array.from(
      new Set(
        value.addons
          .split(",")
          .map((id) => id.trim())
          .filter(Boolean),
      ),
    ),
    staffId: value.staff.trim() === "" ? null : value.staff.trim(),
    from: value.from,
    to: value.to,
  }))
  .refine((value) => value.slug.length > 0, { message: "Invalid business" })
  .refine((value) => value.staffId === null || UUID_RE.test(value.staffId), {
    message: "Invalid team member",
  })
  .refine((value) => value.addonIds.every((id) => UUID_RE.test(id)), {
    message: "Invalid add-ons",
  });

interface SlotDbRow {
  start_at: Date;
  slot_staff_id: string;
}

function toAvailabilityError(error: unknown): AvailabilityError {
  const message = error instanceof Error ? error.message : "";
  const match = /^([A-Z_]+):\s*([\s\S]*)$/.exec(message);
  const code = match?.[1];
  if (code === "TENANT_UNAVAILABLE" || code === "SERVICE_UNAVAILABLE" || code === "STAFF_UNAVAILABLE" || code === "INVALID_INPUT") {
    return new AvailabilityError(code, (match?.[2] || "Availability could not be loaded.").trim());
  }
  return new AvailabilityError("INTERNAL", "Availability could not be loaded.");
}

/** Calls the `get_available_slots` RPC as anon and groups UTC starts into tenant-local days. */
export async function fetchAvailability(input: AvailabilityInput): Promise<AvailabilityResponse> {
  if (!DATE_RE.test(input.from) || !DATE_RE.test(input.to)) {
    throw new AvailabilityError("INVALID_INPUT", "Choose a valid date range.");
  }
  const span = diffDaysISO(input.to, input.from);
  if (span < 0 || span > MAX_RANGE_DAYS) {
    throw new AvailabilityError("INVALID_INPUT", "Choose a valid date range.");
  }

  const result = await withRole("anon", null, async (client) => {
    const tenantResult = await client.query(
      `select timezone from public.tenants where slug = $1 and status = 'published'`,
      [input.slug],
    );
    if (tenantResult.rows.length === 0) {
      throw new AvailabilityError("TENANT_UNAVAILABLE", "This business is not accepting bookings.");
    }
    const timeZone = tenantResult.rows[0].timezone as string;

    let rows: SlotDbRow[];
    try {
      const query = await client.query(
        `select start_at, slot_staff_id
         from public.get_available_slots($1, $2, $3::uuid[], $4, $5::date, $6::date)`,
        [input.slug, input.serviceId, input.addonIds, input.staffId, input.from, input.to],
      );
      rows = query.rows as SlotDbRow[];
    } catch (error) {
      throw toAvailabilityError(error);
    }
    return { rows, timeZone };
  });

  const { rows, timeZone } = result;
  const daySlots = new Map<string, Map<string, AvailabilitySlot>>();
  for (let offset = 0; offset <= span; offset += 1) {
    daySlots.set(addDaysISO(input.from, offset), new Map());
  }

  for (const row of rows) {
    const start = row.start_at instanceof Date ? row.start_at : new Date(row.start_at);
    if (Number.isNaN(start.getTime())) continue;
    let date: string;
    let time24: string;
    try {
      date = formatInTimeZone(start, timeZone, "yyyy-MM-dd");
      time24 = formatInTimeZone(start, timeZone, "HH:mm");
    } catch {
      continue;
    }

    const slots = daySlots.get(date) ?? new Map<string, AvailabilitySlot>();
    const existing = slots.get(time24);
    if (existing) {
      if (!existing.staffIds.includes(row.slot_staff_id)) {
        existing.staffIds.push(row.slot_staff_id);
      }
    } else {
      const [hour, minute] = time24.split(":").map(Number);
      slots.set(time24, {
        time24,
        label: formatTimeLabel(time24),
        startMin: hour * 60 + minute,
        startAt: start.toISOString(),
        staffIds: [row.slot_staff_id],
      });
    }
    daySlots.set(date, slots);
  }

  return {
    days: Array.from(daySlots.entries()).map(([date, slots]) => ({
      date,
      slots: Array.from(slots.values()).sort((a, b) => a.startMin - b.startMin),
    })),
  };
}
