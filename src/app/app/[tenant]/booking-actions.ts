"use server";

import { withRole } from "@/lib/db";
import { actionContext, revalidateTenant } from "@/lib/action-guard";
import { describeDbError, str, type FormState } from "@/lib/action-utils";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OUTCOMES = new Set(["confirmed", "cancelled", "completed", "no_show"]);

export type BookingActionState = {
  error?: string;
  success?: string;
  code?: string;
};

function failure(error: unknown): BookingActionState {
  const raw = error instanceof Error ? error.message : "";
  const match = /^([A-Z][A-Z_]+):/.exec(raw.split("\n")[0]?.trim() ?? "");
  const message = describeDbError(error);
  return {
    error: message.charAt(0).toUpperCase() + message.slice(1),
    code: match?.[1] ?? "INTERNAL",
  };
}

export async function createAdminBookingAction(
  _previous: FormState,
  formData: FormData,
): Promise<BookingActionState> {
  const serviceId = str(formData, "serviceId");
  const staffId = str(formData, "staffId").trim();
  const startAt = str(formData, "startAt");
  const customerName = str(formData, "customerName").trim();
  const customerPhone = str(formData, "customerPhone").trim();
  const customerEmail = str(formData, "customerEmail").trim();
  const customerNotes = str(formData, "customerNotes").trim();
  const internalNotes = str(formData, "internalNotes").trim();
  const requestKey = str(formData, "requestKey").trim();
  const addonIds = Array.from(
    new Set(
      formData
        .getAll("addons")
        .filter((value): value is string => typeof value === "string" && UUID_RE.test(value)),
    ),
  );

  if (!UUID_RE.test(serviceId)) return { error: "Choose a service." };
  if (staffId && !UUID_RE.test(staffId)) return { error: "Choose a valid team member." };
  if (!startAt || Number.isNaN(Date.parse(startAt))) {
    return { error: "Choose a time for this booking." };
  }
  if (customerName.length < 1 || customerName.length > 80) {
    return { error: "Enter the customer's name." };
  }
  const phoneDigits = customerPhone.replace(/\D/g, "");
  if (phoneDigits.length < 7 || phoneDigits.length > 15 || customerPhone.length > 30) {
    return { error: "Enter a valid phone number." };
  }
  if (customerEmail && !EMAIL_RE.test(customerEmail)) {
    return { error: "Enter a valid email address." };
  }
  if (customerNotes.length > 1000) return { error: "Keep customer notes under 1000 characters." };
  if (internalNotes.length > 1000) return { error: "Keep internal notes under 1000 characters." };
  if (requestKey && (requestKey.length < 8 || requestKey.length > 100)) {
    return { error: "Invalid request key." };
  }

  try {
    const ctx = await actionContext(formData);
    await withRole("authenticated", ctx.userId, (client) =>
      client.query(
        `select public.create_booking_as_admin(
           $1, $2, $3::uuid[], $4, $5::timestamptz, $6, $7, $8, $9, $10, $11
         )`,
        [
          ctx.slug,
          serviceId,
          addonIds,
          staffId || null,
          startAt,
          customerName,
          customerPhone,
          customerEmail || null,
          customerNotes,
          internalNotes,
          requestKey || null,
        ],
      ),
    );
    revalidateTenant(ctx.slug);
    return { success: "Booking created." };
  } catch (error) {
    return failure(error);
  }
}

export async function rescheduleBookingAction(
  _previous: FormState,
  formData: FormData,
): Promise<BookingActionState> {
  const bookingId = str(formData, "bookingId");
  const startAt = str(formData, "startAt");
  const staffId = str(formData, "staffId").trim();
  const reason = str(formData, "reason").trim();

  if (!UUID_RE.test(bookingId)) return { error: "That booking no longer exists." };
  if (!startAt || Number.isNaN(Date.parse(startAt))) {
    return { error: "Choose a time for this booking." };
  }
  if (staffId && !UUID_RE.test(staffId)) return { error: "Choose a valid team member." };
  if (reason.length > 300) return { error: "Keep the reason under 300 characters." };

  try {
    const ctx = await actionContext(formData);
    await withRole("authenticated", ctx.userId, (client) =>
      client.query(
        `select public.reschedule_booking_as_admin($1, $2::timestamptz, $3, $4)`,
        [bookingId, startAt, staffId || null, reason || null],
      ),
    );
    revalidateTenant(ctx.slug);
    return { success: "Booking rescheduled." };
  } catch (error) {
    return failure(error);
  }
}

export async function setBookingOutcomeAction(
  _previous: FormState,
  formData: FormData,
): Promise<BookingActionState> {
  const bookingId = str(formData, "bookingId");
  const status = str(formData, "status").trim();
  const reason = str(formData, "reason").trim();

  if (!UUID_RE.test(bookingId)) return { error: "That booking no longer exists." };
  if (!OUTCOMES.has(status)) return { error: "Choose a valid action." };
  if (reason.length > 300) return { error: "Keep the reason under 300 characters." };

  try {
    const ctx = await actionContext(formData);
    await withRole("authenticated", ctx.userId, (client) =>
      client.query(`select public.set_booking_outcome($1, $2, $3)`, [
        bookingId,
        status,
        reason || null,
      ]),
    );
    revalidateTenant(ctx.slug);
    return { success: "Booking updated." };
  } catch (error) {
    return failure(error);
  }
}
