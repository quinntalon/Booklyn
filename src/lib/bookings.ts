import { z } from "zod";
import { withRole } from "@/lib/db";
import type { BookingSummary } from "@/lib/booking";

export type BookingErrorCode =
  | "TENANT_UNAVAILABLE"
  | "SERVICE_UNAVAILABLE"
  | "STAFF_UNAVAILABLE"
  | "SLOT_UNAVAILABLE"
  | "INVALID_INPUT"
  | "BOOKING_NOT_FOUND"
  | "BOOKING_NOT_CANCELLABLE"
  | "CANCELLATION_CLOSED"
  | "INTERNAL";

export class BookingError extends Error {
  code: BookingErrorCode;

  constructor(code: BookingErrorCode, message: string) {
    super(message);
    this.name = "BookingError";
    this.code = code;
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const createBookingSchema = z.object({
  slug: z.string().max(60).transform((value) => value.trim().toLowerCase()),
  serviceId: z.string().regex(UUID_RE),
  addonIds: z.array(z.string().regex(UUID_RE)).max(20).optional().default([]),
  staffId: z.string().regex(UUID_RE).nullable().optional().default(null),
  startAt: z
    .string()
    .refine((value) => !Number.isNaN(Date.parse(value)), "Invalid start time"),
  name: z.string().trim().min(1).max(80),
  phone: z.string().trim().min(7).max(30),
  email: z.string().trim().max(254).optional().default(""),
  notes: z.string().trim().max(1000).optional().default(""),
  requestKey: z.string().trim().min(8).max(100).nullable().optional().default(null),
});

export type CreateBookingInput = z.infer<typeof createBookingSchema>;

export const cancelBookingSchema = z.object({
  token: z.string().trim().min(1).max(200),
  reason: z.string().trim().max(500).optional().default(""),
});

export type CancelBookingInput = z.infer<typeof cancelBookingSchema>;

const KNOWN_ERROR_CODES: readonly BookingErrorCode[] = [
  "TENANT_UNAVAILABLE",
  "SERVICE_UNAVAILABLE",
  "STAFF_UNAVAILABLE",
  "SLOT_UNAVAILABLE",
  "INVALID_INPUT",
  "BOOKING_NOT_FOUND",
  "BOOKING_NOT_CANCELLABLE",
  "CANCELLATION_CLOSED",
];

function toBookingError(
  error: unknown,
  internalMessage = "Your booking could not be completed. Please try again.",
): BookingError {
  const message = error instanceof Error ? error.message : "";
  const match = /^([A-Z_]+):\s*([\s\S]*)$/.exec(message);
  const code = match?.[1] as BookingErrorCode | undefined;
  if (code && KNOWN_ERROR_CODES.includes(code)) {
    const raw = (
      match?.[2] || internalMessage
    ).trim();
    const text = raw.charAt(0).toUpperCase() + raw.slice(1);
    return new BookingError(code, text);
  }
  return new BookingError("INTERNAL", internalMessage);
}

/** Calls the `create_booking` RPC as anon; the RPC revalidates and prices everything. */
export async function createBooking(input: CreateBookingInput): Promise<BookingSummary> {
  const addonIds = Array.from(new Set(input.addonIds));

  try {
    const booking = await withRole("anon", null, async (client) => {
      const result = await client.query(
        `select public.create_booking(
           $1, $2, $3::uuid[], $4, $5::timestamptz, $6, $7, $8, $9, $10
         ) as booking`,
        [
          input.slug,
          input.serviceId,
          addonIds,
          input.staffId,
          input.startAt,
          input.name,
          input.phone,
          input.email || null,
          input.notes,
          input.requestKey,
        ],
      );
      return result.rows[0]?.booking as BookingSummary | undefined;
    });
    if (!booking) {
      throw new BookingError("INTERNAL", "Your booking could not be completed. Please try again.");
    }
    return booking;
  } catch (error) {
    if (error instanceof BookingError) throw error;
    throw toBookingError(error);
  }
}

/** Calls the `cancel_booking_by_token` RPC as anon; the RPC enforces status and cutoff rules. */
export async function cancelBookingByToken(
  input: CancelBookingInput,
): Promise<BookingSummary> {
  try {
    const booking = await withRole("anon", null, async (client) => {
      const result = await client.query(
        `select public.cancel_booking_by_token($1, $2) as booking`,
        [input.token, input.reason || null],
      );
      return result.rows[0]?.booking as BookingSummary | undefined;
    });
    if (!booking) {
      throw new BookingError(
        "INTERNAL",
        "Your booking could not be cancelled. Please try again.",
      );
    }
    return booking;
  } catch (error) {
    if (error instanceof BookingError) throw error;
    throw toBookingError(error, "Your booking could not be cancelled. Please try again.");
  }
}
