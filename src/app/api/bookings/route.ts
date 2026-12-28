import { NextResponse } from "next/server";
import { BookingError, createBooking, createBookingSchema } from "@/lib/bookings";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Check the booking details and try again." },
      { status: 400, headers: NO_STORE },
    );
  }

  const parsed = createBookingSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Check the booking details and try again." },
      { status: 400, headers: NO_STORE },
    );
  }

  try {
    const booking = await createBooking(parsed.data);
    return NextResponse.json({ booking }, { status: 201, headers: NO_STORE });
  } catch (error) {
    if (error instanceof BookingError) {
      const status =
        error.code === "SLOT_UNAVAILABLE"
          ? 409
          : error.code === "TENANT_UNAVAILABLE"
            ? 404
            : error.code === "INTERNAL"
              ? 500
              : 400;
      if (error.code === "INTERNAL") {
        console.error("[create_booking] INTERNAL");
      }
      return NextResponse.json(
        { error: error.code, message: error.message },
        { status, headers: NO_STORE },
      );
    }
    console.error("[create_booking] INTERNAL");
    return NextResponse.json(
      { error: "INTERNAL", message: "Your booking could not be completed. Please try again." },
      { status: 500, headers: NO_STORE },
    );
  }
}
