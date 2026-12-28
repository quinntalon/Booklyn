"use server";

import { withRole } from "@/lib/db";
import { actionContext, checked, revalidateTenant } from "@/lib/action-guard";
import { describeDbError, int, str, type FormState } from "@/lib/action-utils";
import { localInputToUtc } from "@/lib/tz";
import { BUSINESS_TYPES, CURRENCIES, TIMEZONES } from "@/lib/data/types";
import {
  formatAppointmentLabel,
  sendReminder,
} from "@/lib/reminder-provider";
import { getTenantReminderConfig } from "@/lib/reminder-settings";
import { normalizePhoneNumber } from "@/lib/phone";

export async function saveBusinessAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const name = str(formData, "name").trim();
  const businessType = str(formData, "businessType");
  const description = str(formData, "description").trim();
  const phone = str(formData, "phone").trim();
  const email = str(formData, "email").trim();
  const addressLine = str(formData, "addressLine").trim();
  const city = str(formData, "city").trim();
  const country = str(formData, "country").trim();
  const timezone = str(formData, "timezone");
  const currency = str(formData, "currency");

  if (name.length < 2 || name.length > 80) return { error: "Enter a business name (2–80 characters)." };
  if (!BUSINESS_TYPES.some((type) => type.id === businessType)) {
    return { error: "Choose a business type." };
  }
  if (description.length > 600) return { error: "Keep the description under 600 characters." };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Enter a valid email address." };
  }
  if (!TIMEZONES.some((zone) => zone.id === timezone)) return { error: "Choose a timezone." };
  if (!(CURRENCIES as readonly string[]).includes(currency)) return { error: "Choose a currency." };

  try {
    const ctx = await actionContext(formData);
    await withRole("authenticated", ctx.userId, (client) =>
      client.query(
        `update public.tenants
         set name = $1, business_type = $2, description = $3, phone = $4, email = $5,
             address_line = $6, city = $7, country = $8, timezone = $9, currency = $10
         where id = $11`,
        [
          name,
          businessType,
          description,
          phone.slice(0, 40),
          email.slice(0, 120),
          addressLine.slice(0, 160),
          city.slice(0, 80),
          country.slice(0, 80),
          timezone,
          currency,
          ctx.tenantId,
        ],
      ),
    );
    revalidateTenant(ctx.slug);
    return { success: "Business details saved." };
  } catch (error) {
    return { error: describeDbError(error) };
  }
}

export async function saveBookingRulesAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const slotIntervalMin = int(formData, "slotIntervalMin", 0);
  const minNoticeMin = int(formData, "minNoticeMin", -1);
  const maxAdvanceDays = int(formData, "maxAdvanceDays", 0);
  const cancelCutoffHours = int(formData, "cancelCutoffHours", -1);
  const rescheduleCutoffHours = int(formData, "rescheduleCutoffHours", -1);
  const allowStaffSelection = checked(formData, "allowStaffSelection");
  const requireEmail = checked(formData, "requireEmail");

  if (slotIntervalMin < 5 || slotIntervalMin > 120) {
    return { error: "Slot interval must be between 5 and 120 minutes." };
  }
  if (minNoticeMin < 0 || minNoticeMin > 10080) {
    return { error: "Minimum notice must be between 0 and 10080 minutes (7 days)." };
  }
  if (maxAdvanceDays < 1 || maxAdvanceDays > 365) {
    return { error: "Maximum advance booking must be between 1 and 365 days." };
  }
  if (cancelCutoffHours < 0 || cancelCutoffHours > 720) {
    return { error: "Cancellation cutoff must be between 0 and 720 hours." };
  }
  if (rescheduleCutoffHours < 0 || rescheduleCutoffHours > 720) {
    return { error: "Reschedule cutoff must be between 0 and 720 hours." };
  }

  try {
    const ctx = await actionContext(formData);
    await withRole("authenticated", ctx.userId, (client) =>
      client.query(
        `update public.tenants
         set slot_interval_min = $1, min_notice_min = $2, max_advance_days = $3,
             cancel_cutoff_hours = $4, reschedule_cutoff_hours = $5,
             allow_staff_selection = $6, require_email = $7
         where id = $8`,
        [
          slotIntervalMin,
          minNoticeMin,
          maxAdvanceDays,
          cancelCutoffHours,
          rescheduleCutoffHours,
          allowStaffSelection,
          requireEmail,
          ctx.tenantId,
        ],
      ),
    );
    revalidateTenant(ctx.slug);
    return { success: "Booking rules saved." };
  } catch (error) {
    return { error: describeDbError(error) };
  }
}

export async function addClosureAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  try {
    const ctx = await actionContext(formData);
    const reason = str(formData, "reason").trim();
    const startAt = localInputToUtc(str(formData, "startLocal"), ctx.tenant.timezone);
    const endAt = localInputToUtc(str(formData, "endLocal"), ctx.tenant.timezone);

    if (!startAt || !endAt) return { error: "Enter a start and end date and time." };
    if (endAt.getTime() <= startAt.getTime()) return { error: "The end must be after the start." };
    if (reason.length > 160) return { error: "Keep the note under 160 characters." };

    await withRole("authenticated", ctx.userId, (client) =>
      client.query(
        `insert into public.tenant_closures (tenant_id, start_at, end_at, reason)
         values ($1, $2, $3, $4)`,
        [ctx.tenantId, startAt.toISOString(), endAt.toISOString(), reason || null],
      ),
    );
    revalidateTenant(ctx.slug);
    return { success: "Closure added." };
  } catch (error) {
    return { error: describeDbError(error) };
  }
}

export async function deleteClosureAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  try {
    const ctx = await actionContext(formData);
    await withRole("authenticated", ctx.userId, async (client) => {
      const result = await client.query(
        `delete from public.tenant_closures where id = $1 and tenant_id = $2`,
        [str(formData, "closureId"), ctx.tenantId],
      );
      if (result.rowCount === 0) throw new Error("NOT_FOUND: That closure no longer exists.");
    });
    revalidateTenant(ctx.slug);
    return { success: "Closure removed." };
  } catch (error) {
    return { error: describeDbError(error) };
  }
}

const REMINDER_PROVIDERS = ["meta", "twilio", "arkesel"] as const;

export async function saveReminderSettingsAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const provider = str(formData, "provider");
  if (!(REMINDER_PROVIDERS as readonly string[]).includes(provider)) {
    return { error: "Choose how reminders are delivered." };
  }
  const apiKey = str(formData, "arkeselApiKey").trim();
  const senderId = str(formData, "arkeselSenderId").trim();
  const sandbox = checked(formData, "arkeselSandbox");

  if (provider === "arkesel") {
    if (senderId.length > 11) {
      return { error: "Arkesel sender IDs are 11 characters or fewer." };
    }
    if (apiKey.length > 200) {
      return { error: "That API key looks too long — copy it again from Arkesel." };
    }
  }

  try {
    const ctx = await actionContext(formData);
    await withRole("authenticated", ctx.userId, (client) =>
      client.query(
        `insert into public.tenant_reminder_settings
           (tenant_id, provider, arkesel_api_key, arkesel_sender_id, arkesel_sandbox)
         values ($1, $2, nullif($3, ''), nullif($4, ''), $5)
         on conflict (tenant_id) do update
           set provider = excluded.provider,
               arkesel_api_key = coalesce(
                 excluded.arkesel_api_key,
                 public.tenant_reminder_settings.arkesel_api_key
               ),
               arkesel_sender_id = excluded.arkesel_sender_id,
               arkesel_sandbox = excluded.arkesel_sandbox`,
        [ctx.tenantId, provider, apiKey, senderId, sandbox],
      ),
    );
    revalidateTenant(ctx.slug);
    return { success: "Reminder settings saved." };
  } catch (error) {
    return { error: describeDbError(error) };
  }
}

export async function sendTestReminderAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const phone = normalizePhoneNumber(str(formData, "phone"));
  if (!phone) {
    return { error: "Enter a phone number with a country code, like +233241234567." };
  }

  try {
    const ctx = await actionContext(formData);
    const config = await getTenantReminderConfig(ctx.tenantId);
    const result = await sendReminder(
      {
        to: phone,
        customerName: "Test",
        serviceName: "test appointment",
        tenantName: ctx.tenant.name,
        appointmentLabel: formatAppointmentLabel(
          new Date(Date.now() + 24 * 60 * 60 * 1000),
          ctx.tenant.timezone,
        ),
        hoursBefore: 24,
      },
      config,
    );

    if (!result.ok) {
      return { error: result.error ?? "The test reminder could not be sent." };
    }
    if (result.simulated) {
      return {
        success: `Test sent to ${phone} (simulated — no real message was delivered).`,
      };
    }
    return { success: `Test reminder sent to ${phone}.` };
  } catch (error) {
    return { error: describeDbError(error) };
  }
}
