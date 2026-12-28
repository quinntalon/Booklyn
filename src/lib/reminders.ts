import { z } from "zod";
import { withRole } from "@/lib/db";
import { parseReminderState, type ReminderState } from "@/lib/reminder-types";

export type ReminderErrorCode =
  | "INVALID_INPUT"
  | "BOOKING_NOT_FOUND"
  | "BOOKING_NOT_ACTIVE"
  | "TENANT_UNAVAILABLE"
  | "INTERNAL";

export class ReminderError extends Error {
  code: ReminderErrorCode;

  constructor(code: ReminderErrorCode, message: string) {
    super(message);
    this.name = "ReminderError";
    this.code = code;
  }
}

export const reminderTokenSchema = z.object({
  token: z.string().trim().min(1).max(200),
});

export const reminderConsentSchema = reminderTokenSchema.extend({
  phone: z.string().trim().min(7).max(30),
});

const KNOWN_ERROR_CODES: readonly ReminderErrorCode[] = [
  "INVALID_INPUT",
  "BOOKING_NOT_FOUND",
  "BOOKING_NOT_ACTIVE",
  "TENANT_UNAVAILABLE",
];

function toReminderError(error: unknown): ReminderError {
  if (error instanceof ReminderError) return error;
  const message = error instanceof Error ? error.message : "";
  const match = /^([A-Z_]+):\s*([\s\S]*)$/.exec(message);
  const code = match?.[1] as ReminderErrorCode | undefined;
  if (code && KNOWN_ERROR_CODES.includes(code)) {
    const raw = (match?.[2] || "Check the reminder details and try again.").trim();
    const text = raw.charAt(0).toUpperCase() + raw.slice(1);
    return new ReminderError(code, text);
  }
  return new ReminderError(
    "INTERNAL",
    "Your reminder preference could not be saved. Please try again.",
  );
}

function toState(value: unknown): ReminderState {
  const state = parseReminderState(value);
  if (!state) {
    throw new ReminderError(
      "INTERNAL",
      "Your reminder preference could not be saved. Please try again.",
    );
  }
  return state;
}

export async function getReminderStateByToken(
  token: string,
): Promise<ReminderState> {
  try {
    const state = await withRole("anon", null, async (client) => {
      const result = await client.query(
        `select public.get_booking_reminder_state($1) as state`,
        [token],
      );
      return result.rows[0]?.state;
    });
    return toState(state);
  } catch (error) {
    throw toReminderError(error);
  }
}

export async function setReminderConsentByToken(input: {
  token: string;
  phone: string;
}): Promise<ReminderState> {
  try {
    const state = await withRole("anon", null, async (client) => {
      const result = await client.query(
        `select public.set_booking_reminder_consent($1, $2) as state`,
        [input.token, input.phone],
      );
      return result.rows[0]?.state;
    });
    return toState(state);
  } catch (error) {
    throw toReminderError(error);
  }
}
