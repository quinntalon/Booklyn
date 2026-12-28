import { NextResponse } from "next/server";
import {
  BookingError,
  cancelBookingByToken,
  cancelBookingSchema,
} from "@/lib/bookings";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Check the booking and try again." },
      { status: 400, headers: NO_STORE },
    );
  }

  const parsed = cancelBookingSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Check the booking and try again." },
      { status: 400, headers: NO_STORE },
    );
  }

  try {
    const booking = await cancelBookingByToken(parsed.data);
    return NextResponse.json({ booking }, { status: 200, headers: NO_STORE });
  } catch (error) {
    if (error instanceof BookingError) {
      const status =
        error.code === "BOOKING_NOT_FOUND"
          ? 404
          : error.code === "BOOKING_NOT_CANCELLABLE" ||
              error.code === "CANCELLATION_CLOSED"
            ? 409
            : error.code === "INTERNAL"
              ? 500
              : 400;
      if (error.code === "INTERNAL") {
        console.error("[cancel_booking] INTERNAL");
      }
      return NextResponse.json(
        { error: error.code, message: error.message },
        { status, headers: NO_STORE },
      );
    }
    console.error("[cancel_booking] INTERNAL");
    return NextResponse.json(
      {
        error: "INTERNAL",
        message: "Your booking could not be cancelled. Please try again.",
      },
      { status: 500, headers: NO_STORE },
    );
  }
}
