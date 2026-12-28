import { updateStoredBooking } from "./booking";
import { notifyStoreChange } from "./client-store";

export type CancelBookingResult =
  | { ok: true }
  | { ok: false; message: string };

export async function cancelStoredBooking(
  token: string,
  reason = "",
): Promise<CancelBookingResult> {
  try {
    const response = await fetch("/api/bookings/cancel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, reason }),
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const message =
        payload &&
        typeof payload === "object" &&
        typeof (payload as { message?: unknown }).message === "string"
          ? (payload as { message: string }).message
          : "Couldn't cancel your booking. Please try again.";
      return { ok: false, message };
    }
    const booking =
      payload &&
      typeof payload === "object" &&
      typeof (payload as { booking?: unknown }).booking === "object" &&
      (payload as { booking?: unknown }).booking !== null
        ? (payload as { booking: { status?: unknown; cancelledAt?: unknown } })
            .booking
        : null;
    updateStoredBooking(token, {
      status: typeof booking?.status === "string" ? booking.status : "cancelled",
      cancelledAt:
        typeof booking?.cancelledAt === "string"
          ? booking.cancelledAt
          : new Date().toISOString(),
    });
    notifyStoreChange();
    return { ok: true };
  } catch {
    return {
      ok: false,
      message: "You appear to be offline. Check your connection and try again.",
    };
  }
}
