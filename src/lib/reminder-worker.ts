import { withService } from "@/lib/db";
import {
  channelForConfig,
  envReminderConfig,
  formatAppointmentLabel,
  sendReminder,
  type ReminderChannel,
  type ReminderProviderName,
} from "@/lib/reminder-provider";
import { mergeReminderConfig } from "@/lib/reminder-settings";

export interface DispatchSummary {
  processed: number;
  sent: number;
  retried: number;
  failed: number;
}

interface ClaimedReminderRow {
  id: string;
  booking_id: string;
  tenant_id: string;
  hours_before: number;
  attempts: number;
  max_attempts: number;
  start_at: Date;
  customer_name: string;
  service_name: string;
  tenant_name: string;
  timezone: string;
  whatsapp_number: string;
  provider: ReminderProviderName | null;
  arkesel_api_key: string | null;
  arkesel_sender_id: string | null;
  arkesel_sandbox: boolean | null;
}

const STALE_LOCK_MINUTES = 5;

const EXPIRE_STALE_PROCESSING_SQL = `
  update public.booking_reminders r
  set status = 'failed',
      last_error = coalesce(r.last_error, 'Reminder delivery timed out'),
      locked_at = null,
      updated_at = now()
  where r.status = 'processing'
    and r.locked_at < now() - interval '${STALE_LOCK_MINUTES} minutes'
    and r.attempts >= r.max_attempts
`;

const SKIP_PAST_BOOKING_REMINDERS_SQL = `
  update public.booking_reminders r
  set status = 'skipped',
      updated_at = now()
  from public.bookings b
  where b.id = r.booking_id
    and r.status = 'pending'
    and b.start_at <= now()
`;

const CLAIM_DUE_REMINDERS_SQL = `
  with due as (
    select r.id
    from public.booking_reminders r
    join public.bookings b on b.id = r.booking_id
    join public.booking_reminder_consents c
      on c.booking_id = r.booking_id
     and c.status = 'granted'
    where b.status in ('confirmed', 'pending_payment')
      and b.start_at > now()
      and (
        (
          r.status = 'pending'
          and r.scheduled_for <= now()
          and (r.next_attempt_at is null or r.next_attempt_at <= now())
        )
        or (
          r.status = 'processing'
          and r.locked_at < now() - interval '${STALE_LOCK_MINUTES} minutes'
          and r.attempts < r.max_attempts
        )
      )
    order by r.scheduled_for asc
    limit $1
    for update of r skip locked
  )
  update public.booking_reminders r
  set status = 'processing',
      attempts = r.attempts + 1,
      locked_at = now(),
      next_attempt_at = null,
      updated_at = now()
  from due
  where r.id = due.id
  returning r.id
`;

const CLAIM_DETAILS_SQL = `
  select r.id,
         r.booking_id,
         r.tenant_id,
         r.hours_before,
         r.attempts,
         r.max_attempts,
         b.start_at,
         b.customer_name,
         b.service_name,
         t.name as tenant_name,
         t.timezone,
         c.whatsapp_number,
         s.provider,
         s.arkesel_api_key,
         s.arkesel_sender_id,
         s.arkesel_sandbox
  from public.booking_reminders r
  join public.bookings b on b.id = r.booking_id
  join public.tenants t on t.id = r.tenant_id
  join public.booking_reminder_consents c on c.booking_id = r.booking_id
  left join public.tenant_reminder_settings s on s.tenant_id = r.tenant_id
  where r.id = any($1::uuid[])
    and r.status = 'processing'
    and b.status in ('confirmed', 'pending_payment')
    and c.status = 'granted'
  order by r.scheduled_for asc
`;

function truncate(value: string, max = 500): string {
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

function templateKey(hoursBefore: number, channel: ReminderChannel): string {
  if (channel === "sms") return `sms_reminder_${hoursBefore}h`;
  const base = process.env.WHATSAPP_TEMPLATE_NAME?.trim() || "appointment_reminder";
  return `${base}_${hoursBefore}h`;
}

async function recordOutcome(input: {
  reminder: ClaimedReminderRow;
  channel: ReminderChannel;
  status: "sent" | "failed";
  providerId?: string | null;
  error?: string | null;
  retryInMinutes?: number | null;
}): Promise<void> {
  const { reminder, status } = input;
  await withService(async (client) => {
    if (status === "sent") {
      await client.query(
        `update public.booking_reminders
         set status = 'sent',
             provider_message_id = $2,
             sent_at = now(),
             locked_at = null,
             next_attempt_at = null,
             last_error = null,
             updated_at = now()
         where id = $1
           and status = 'processing'`,
        [reminder.id, input.providerId ?? null],
      );
    } else {
      const retry = typeof input.retryInMinutes === "number";
      await client.query(
        `update public.booking_reminders
         set status = $2,
             next_attempt_at = case
               when $3::int is not null then now() + make_interval(mins => $3::int)
               else null
             end,
             last_error = $4,
             locked_at = null,
             updated_at = now()
         where id = $1
           and status = 'processing'`,
        [
          reminder.id,
          retry ? "pending" : "failed",
          retry ? input.retryInMinutes : null,
          input.error ? truncate(input.error) : null,
        ],
      );
    }

    await client.query(
      `insert into public.notification_log (
         tenant_id, booking_id, channel, template, recipient, status, provider_id, error
       ) values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        reminder.tenant_id,
        reminder.booking_id,
        input.channel,
        templateKey(reminder.hours_before, input.channel),
        reminder.whatsapp_number,
        status,
        input.providerId ?? null,
        input.error ? truncate(input.error) : null,
      ],
    );
  });
}

/**
 * Claims due reminders and delivers them via the configured reminder provider.
 * Safe to call concurrently (row-level `skip locked`) and repeatedly; sent
 * reminders are never sent again.
 */
export async function dispatchDueReminders(
  limit = 25,
): Promise<DispatchSummary> {
  const batchSize = Math.min(100, Math.max(1, Math.floor(limit)));
  const summary: DispatchSummary = {
    processed: 0,
    sent: 0,
    retried: 0,
    failed: 0,
  };

  const claimed = await withService(async (client) => {
    await client.query(EXPIRE_STALE_PROCESSING_SQL);
    await client.query(SKIP_PAST_BOOKING_REMINDERS_SQL);

    const claimedRows = await client.query<{ id: string }>(
      CLAIM_DUE_REMINDERS_SQL,
      [batchSize],
    );
    const ids = claimedRows.rows.map((row) => row.id);
    if (ids.length === 0) return [] as ClaimedReminderRow[];

    const details = await client.query<ClaimedReminderRow>(CLAIM_DETAILS_SQL, [
      ids,
    ]);
    const found = new Set(details.rows.map((row) => row.id));
    const leftovers = ids.filter((id) => !found.has(id));
    if (leftovers.length > 0) {
      await client.query(
        `update public.booking_reminders
         set status = 'cancelled', locked_at = null, updated_at = now()
         where id = any($1::uuid[])
           and status = 'processing'`,
        [leftovers],
      );
    }
    return details.rows;
  });

  summary.processed = claimed.length;
  const envConfig = envReminderConfig();

  for (const reminder of claimed) {
    const config = mergeReminderConfig(
      reminder.provider
        ? {
            provider: reminder.provider,
            arkeselApiKey: reminder.arkesel_api_key,
            arkeselSenderId: reminder.arkesel_sender_id,
            arkeselSandbox: reminder.arkesel_sandbox ?? false,
          }
        : null,
      envConfig,
    );
    const channel = channelForConfig(config);
    try {
      const result = await sendReminder(
        {
          to: reminder.whatsapp_number,
          customerName: reminder.customer_name,
          serviceName: reminder.service_name,
          tenantName: reminder.tenant_name,
          appointmentLabel: formatAppointmentLabel(
            reminder.start_at,
            reminder.timezone,
          ),
          hoursBefore: reminder.hours_before,
        },
        config,
      );

      if (result.ok) {
        await recordOutcome({
          reminder,
          channel,
          status: "sent",
          providerId: result.providerId ?? null,
        });
        summary.sent += 1;
        continue;
      }

      const canRetry =
        result.retryable === true && reminder.attempts < reminder.max_attempts;
      const backoffMinutes = Math.min(
        60,
        5 * 2 ** Math.max(0, reminder.attempts - 1),
      );
      await recordOutcome({
        reminder,
        channel,
        status: "failed",
        error: result.error ?? "Reminder delivery failed",
        retryInMinutes: canRetry ? backoffMinutes : null,
      });
      if (canRetry) summary.retried += 1;
      else summary.failed += 1;
    } catch (error) {
      const message = truncate(
        error instanceof Error ? error.message : "Reminder delivery failed",
      );
      const canRetry = reminder.attempts < reminder.max_attempts;
      const backoffMinutes = Math.min(
        60,
        5 * 2 ** Math.max(0, reminder.attempts - 1),
      );
      await recordOutcome({
        reminder,
        channel,
        status: "failed",
        error: message,
        retryInMinutes: canRetry ? backoffMinutes : null,
      }).catch(() => {});
      if (canRetry) summary.retried += 1;
      else summary.failed += 1;
    }
  }

  return summary;
}
