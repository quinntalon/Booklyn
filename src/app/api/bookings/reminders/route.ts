import { NextResponse } from "next/server";
import { getReminderChannelByToken } from "@/lib/reminder-settings";
import {
  ReminderError,
  getReminderStateByToken,
  reminderConsentSchema,
  reminderTokenSchema,
  setReminderConsentByToken,
} from "@/lib/reminders";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function errorResponse(error: unknown) {
  if (error instanceof ReminderError) {
    const status =
      error.code === "BOOKING_NOT_FOUND" || error.code === "TENANT_UNAVAILABLE"
        ? 404
        : error.code === "BOOKING_NOT_ACTIVE"
          ? 409
          : error.code === "INTERNAL"
            ? 500
            : 400;
    if (error.code === "INTERNAL") {
      console.error("[booking_reminders] INTERNAL");
    }
    return NextResponse.json(
      { error: error.code, message: error.message },
      { status, headers: NO_STORE },
    );
  }
  console.error("[booking_reminders] INTERNAL");
  return NextResponse.json(
    {
      error: "INTERNAL",
      message: "Your reminder preference could not be saved. Please try again.",
    },
    { status: 500, headers: NO_STORE },
  );
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const parsed = reminderTokenSchema.safeParse({
    token: url.searchParams.get("token") ?? "",
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Check the booking link and try again." },
      { status: 400, headers: NO_STORE },
    );
  }

  try {
    const state = await getReminderStateByToken(parsed.data.token);
    return NextResponse.json(
      { state, channel: await getReminderChannelByToken(parsed.data.token) },
      { status: 200, headers: NO_STORE },
    );
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Check the reminder details and try again." },
      { status: 400, headers: NO_STORE },
    );
  }

  const parsed = reminderConsentSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Enter a phone number with a country code." },
      { status: 400, headers: NO_STORE },
    );
  }

  try {
    const state = await setReminderConsentByToken(parsed.data);
    return NextResponse.json(
      { state, channel: await getReminderChannelByToken(parsed.data.token) },
      { status: 200, headers: NO_STORE },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
