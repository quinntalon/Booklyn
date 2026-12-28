import { dispatchDueReminders } from "./reminder-worker";

const globalScheduler = globalThis as unknown as {
  __asterReminderSchedulerStarted?: boolean;
  __asterReminderTimer?: ReturnType<typeof setInterval>;
  __asterReminderFirstTick?: ReturnType<typeof setTimeout>;
  __asterReminderTickRunning?: boolean;
};

/**
 * Lightweight in-process poller for self-hosted / local deployments. It runs
 * regardless of whether a customer is online because it lives on the server.
 * Serverless deployments should rely on the `/api/cron/reminders` endpoint.
 */
export function startReminderScheduler(): void {
  if (process.env.REMINDER_SCHEDULER_ENABLED === "false") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.VERCEL) return;
  if (!process.env.DATABASE_URL) return;
  if (globalScheduler.__asterReminderSchedulerStarted) return;
  globalScheduler.__asterReminderSchedulerStarted = true;

  const configured = Number(process.env.REMINDER_POLL_INTERVAL_MS ?? 60_000);
  const intervalMs =
    Number.isFinite(configured) && configured > 0
      ? Math.max(5_000, configured)
      : 60_000;

  const tick = async () => {
    if (globalScheduler.__asterReminderTickRunning) return;
    globalScheduler.__asterReminderTickRunning = true;
    try {
      const summary = await dispatchDueReminders(25);
      if (summary.processed > 0) {
        console.info(
          `[reminders] processed=${summary.processed} sent=${summary.sent} retried=${summary.retried} failed=${summary.failed}`,
        );
      }
    } catch (error) {
      console.error(
        "[reminders] dispatch failed",
        error instanceof Error ? error.message : error,
      );
    } finally {
      globalScheduler.__asterReminderTickRunning = false;
    }
  };

  const firstTick = setTimeout(() => void tick(), 2_000);
  firstTick.unref?.();
  const timer = setInterval(() => void tick(), intervalMs);
  timer.unref?.();

  globalScheduler.__asterReminderFirstTick = firstTick;
  globalScheduler.__asterReminderTimer = timer;
}
