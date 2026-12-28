"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { BellRing, Check, MessageSquare, ShieldCheck, X } from "lucide-react";
import type { StoredBooking } from "@/lib/booking";
import { cn } from "@/lib/cn";
import type { ReminderChannel } from "@/lib/reminder-provider";
import { parseReminderState, type ReminderState } from "@/lib/reminder-types";
import { normalizePhoneNumber } from "@/lib/phone";
import { WhatsAppIcon } from "@/components/whatsapp-icon";

type Step = "intro" | "phone" | "success" | "active";

interface ReminderModalProps {
  booking: StoredBooking;
  channel: ReminderChannel;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const SCHEDULE_HOURS = [24, 2] as const;

const STATUS_LABELS: Record<string, string> = {
  pending: "Scheduled",
  processing: "Sending",
  sent: "Sent",
  failed: "Failed",
  skipped: "Skipped",
  cancelled: "Cancelled",
};

const CHANNEL_THEME: Record<ReminderChannel, CSSProperties> = {
  whatsapp: {
    "--reminder-accent": "#25D366",
    "--reminder-ink": "#04220f",
    "--reminder-glow": "rgba(37,211,102,0.22)",
  } as CSSProperties,
  sms: {
    "--reminder-accent": "#38bdf8",
    "--reminder-ink": "#082f49",
    "--reminder-glow": "rgba(56,189,248,0.22)",
  } as CSSProperties,
};

function statusTone(status: string): string {
  if (status === "pending" || status === "sent" || status === "processing") {
    return "text-success";
  }
  if (status === "failed") return "text-danger";
  return "text-muted";
}

export function ReminderModal({
  booking,
  channel,
  open,
  onOpenChange,
}: ReminderModalProps) {
  const [step, setStep] = useState<Step>("intro");
  const [checking, setChecking] = useState(true);
  const [state, setState] = useState<ReminderState | null>(null);
  const [phone, setPhone] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();

    (async () => {
      try {
        const response = await fetch(
          `/api/bookings/reminders?token=${encodeURIComponent(booking.token)}`,
          { cache: "no-store", signal: controller.signal },
        );
        const payload: unknown = await response.json().catch(() => null);
        if (response.ok && payload && typeof payload === "object") {
          const parsed = parseReminderState(
            (payload as { state?: unknown }).state,
          );
          if (parsed?.granted) {
            setState(parsed);
            setStep("active");
          }
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
      } finally {
        if (!controller.signal.aborted) setChecking(false);
      }
    })();

    return () => controller.abort();
  }, [open, booking.token]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusTimer = window.setTimeout(() => dialogRef.current?.focus(), 30);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.clearTimeout(focusTimer);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) {
        onOpenChange(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange, submitting]);

  if (!open) return null;
  if (typeof document === "undefined") return null;

  const isSms = channel === "sms";

  function close() {
    if (submitting) return;
    onOpenChange(false);
  }

  function startPhoneStep() {
    const existing =
      state?.granted && state.whatsappNumber
        ? state.whatsappNumber
        : booking.customerPhone?.trim() || "";
    setPhone(existing);
    setFormError(null);
    setStep("phone");
  }

  async function submitPhone() {
    if (submitting) return;
    const normalized = normalizePhoneNumber(phone);
    if (!normalized) {
      setFormError("Include your country code, like +233 24 123 4567.");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const response = await fetch("/api/bookings/reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: booking.token, phone: normalized }),
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message =
          payload &&
          typeof payload === "object" &&
          typeof (payload as { message?: unknown }).message === "string"
            ? (payload as { message: string }).message
            : "We couldn't schedule your reminders. Please try again.";
        setFormError(message);
        return;
      }
      const parsed = parseReminderState(
        payload && typeof payload === "object"
          ? (payload as { state?: unknown }).state
          : null,
      );
      if (!parsed) {
        setFormError("We couldn't schedule your reminders. Please try again.");
        return;
      }
      setState(parsed);
      setStep("success");
    } catch {
      setFormError("You appear to be offline. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const hasExistingPhone = Boolean(booking.customerPhone?.trim());
  const pendingCount =
    state?.reminders.filter(
      (reminder) =>
        reminder.status === "pending" || reminder.status === "processing",
    ).length ?? 0;

  let title = "Never miss your appointment.";
  let description = isSms
    ? "Would you like us to text you an SMS reminder before your scheduled appointment?"
    : "Would you like us to send you a WhatsApp reminder before your scheduled appointment?";

  if (step === "phone") {
    title = hasExistingPhone
      ? `Confirm your ${isSms ? "phone" : "WhatsApp"} number.`
      : `What's your ${isSms ? "phone" : "WhatsApp"} number?`;
    description = hasExistingPhone
      ? "We'll send your reminders to this number. Edit it if you'd like a different one."
      : isSms
        ? "Enter your number with your country code so we can text your reminders."
        : "Enter your number with your country code so WhatsApp can deliver your reminders.";
  } else if (step === "success") {
    title = pendingCount > 0 ? "You're all set." : "Reminders saved.";
    description =
      pendingCount > 0
        ? `We'll send ${isSms ? "an SMS" : "a WhatsApp"} reminder to ${state?.whatsappNumber ?? "your number"} before your appointment.`
        : "There are no reminders left to send for this appointment because it's less than 2 hours away.";
  } else if (step === "active") {
    title = "Reminders are on.";
    description =
      pendingCount > 0
        ? `We'll send ${isSms ? "SMS" : "WhatsApp"} reminders to ${state?.whatsappNumber ?? "your number"} before your appointment.`
        : "Your reminders are saved. There are no reminders left to send for this appointment.";
  }

  const showStatusList = step === "success" || step === "active";

  const dialog = (
    <div className="fixed inset-0 z-[80] flex items-end justify-center p-4 pb-[calc(16px+env(safe-area-inset-bottom))] sm:items-center">
      <button
        type="button"
        aria-label="Close reminder popup"
        onClick={close}
        className="animate-backdrop absolute inset-0 cursor-default bg-[var(--scrim)] backdrop-blur-[3px]"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="reminder-modal-title"
        tabIndex={-1}
        style={CHANNEL_THEME[channel]}
        className="animate-dialog relative w-full max-w-[370px] rounded-[28px] border border-line-strong bg-raised p-5 text-ink-soft shadow-[var(--shadow-pop)] outline-none"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {isSms ? (
              <MessageSquare className="size-[19px] text-(--reminder-accent)" />
            ) : (
              <WhatsAppIcon className="size-[19px] text-(--reminder-accent)" />
            )}
            <p className="text-[13.5px] font-semibold tracking-[-0.01em] text-ink">
              {isSms ? "SMS reminders" : "WhatsApp reminders"}
            </p>
          </div>
          {step === "intro" ? (
            <span className="inline-flex items-center rounded-full border border-(--reminder-accent)/25 bg-(--reminder-accent)/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-(--reminder-accent)">
              Optional
            </span>
          ) : (
            <button
              type="button"
              onClick={close}
              disabled={submitting}
              aria-label="Close"
              className="grid size-8 place-items-center rounded-full bg-overlay text-muted transition-colors active:bg-panel-strong disabled:opacity-40"
            >
              <X className="size-4" strokeWidth={2.2} />
            </button>
          )}
        </div>

        {checking ? (
          <div className="flex min-h-[260px] flex-col items-center justify-center gap-3">
            <span className="spinner text-muted" />
            <p className="text-[12.5px] text-muted">
              Checking reminder settings…
            </p>
          </div>
        ) : (
          <>
            <h2
              id="reminder-modal-title"
              className="mt-5 text-[24px] font-semibold leading-[1.08] tracking-[-0.035em] text-ink"
            >
              {title}
            </h2>
            <p className="mt-2.5 text-[13.5px] leading-[1.55] text-muted">
              {description}
            </p>

            {step === "phone" ? (
              <>
                <label className="mt-4 block rounded-[16px] border border-line bg-panel px-4 py-3 transition-colors focus-within:border-(--reminder-accent)/60 focus-within:ring-2 focus-within:ring-(--reminder-accent)/15">
                  <span className="block text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">
                    {isSms ? "Phone number" : "WhatsApp number"}
                  </span>
                  <input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    autoFocus
                    value={phone}
                    maxLength={30}
                    disabled={submitting}
                    onChange={(event) => {
                      setPhone(event.target.value);
                      if (formError) setFormError(null);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void submitPhone();
                      }
                    }}
                    placeholder="+233 24 123 4567"
                    className="mt-1 w-full bg-transparent text-[16px] font-medium text-ink outline-none placeholder:text-faint focus-visible:outline-none"
                  />
                </label>
                <p className="mt-2 text-[11.5px] leading-snug text-muted">
                  Include your country code, e.g. +233 24 123 4567.
                </p>
              </>
            ) : (
              <div className="mt-4 overflow-hidden rounded-[18px] border border-line bg-panel">
                <div className="px-4 pb-2.5 pt-3.5">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                    Reminder schedule
                  </p>
                </div>
                {SCHEDULE_HOURS.map((hours, index) => {
                  const entry = showStatusList
                    ? state?.reminders.find((item) => item.hoursBefore === hours)
                    : undefined;
                  return (
                    <div
                      key={hours}
                      className={cn(
                        "flex items-center gap-3 px-4 py-3.5",
                        index > 0 && "border-t border-line",
                      )}
                    >
                      <span className="grid size-8 flex-none place-items-center rounded-full bg-(--reminder-accent)/12 text-(--reminder-accent)">
                        <BellRing className="size-[15px]" strokeWidth={2} />
                      </span>
                      <p className="min-w-0 flex-1 text-[13px] font-medium leading-snug text-ink">
                        {hours} hours before your appointment
                      </p>
                      {entry ? (
                        <span
                          className={cn(
                            "flex-none text-[11px] font-semibold",
                            statusTone(entry.status),
                          )}
                        >
                          {STATUS_LABELS[entry.status] ?? entry.status}
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}

            {step === "intro" || step === "phone" ? (
              <p className="mt-4 flex items-start gap-2 text-[11.5px] leading-[1.55] text-muted">
                <ShieldCheck
                  className="mt-0.5 size-3.5 flex-none text-muted"
                  strokeWidth={2}
                />
                We&apos;ll only send reminders related to this booking. You can
                choose not to receive them.
              </p>
            ) : null}

            {formError ? (
              <p className="mt-3 rounded-[14px] border border-danger/25 bg-danger/10 px-3.5 py-2.5 text-[12.5px] leading-snug text-danger">
                {formError}
              </p>
            ) : null}

            {step === "intro" ? (
              <div className="mt-5 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={startPhoneStep}
                  className="btn h-[52px] min-h-0 w-full bg-(--reminder-accent) px-5 text-[15px] text-(--reminder-ink) shadow-[0_12px_30px_var(--reminder-glow)]"
                >
                  Yes, send me reminders
                </button>
                <button
                  type="button"
                  onClick={close}
                  className="btn h-[50px] min-h-0 w-full border border-line-strong bg-transparent px-5 text-[14.5px] text-ink active:bg-overlay"
                >
                  No thanks
                </button>
              </div>
            ) : null}

            {step === "phone" ? (
              <div className="mt-5 flex flex-col gap-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void submitPhone()}
                  className="btn h-[52px] min-h-0 w-full bg-(--reminder-accent) px-5 text-[15px] text-(--reminder-ink) shadow-[0_12px_30px_var(--reminder-glow)] disabled:opacity-55"
                >
                  {submitting ? (
                    <span className="spinner" />
                  ) : isSms ? (
                    <MessageSquare className="size-[17px]" />
                  ) : (
                    <WhatsAppIcon className="size-[17px]" />
                  )}
                  Send me reminders
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setFormError(null);
                    setStep(state?.granted ? "active" : "intro");
                  }}
                  className="btn h-[50px] min-h-0 w-full border border-line-strong bg-transparent px-5 text-[14.5px] text-ink active:bg-overlay disabled:opacity-40"
                >
                  Back
                </button>
              </div>
            ) : null}

            {step === "success" ? (
              <div className="mt-5 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={close}
                  className="btn h-[52px] min-h-0 w-full bg-(--reminder-accent) px-5 text-[15px] text-(--reminder-ink) shadow-[0_12px_30px_var(--reminder-glow)]"
                >
                  <Check className="size-[18px]" strokeWidth={2.4} />
                  Done
                </button>
                <button
                  type="button"
                  onClick={startPhoneStep}
                  className="btn h-[50px] min-h-0 w-full border border-line-strong bg-transparent px-5 text-[14.5px] text-ink active:bg-overlay"
                >
                  Change number
                </button>
              </div>
            ) : null}

            {step === "active" ? (
              <div className="mt-5 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={close}
                  className="btn h-[52px] min-h-0 w-full bg-(--reminder-accent) px-5 text-[15px] text-(--reminder-ink) shadow-[0_12px_30px_var(--reminder-glow)]"
                >
                  Done
                </button>
                <button
                  type="button"
                  onClick={startPhoneStep}
                  className="btn h-[50px] min-h-0 w-full border border-line-strong bg-transparent px-5 text-[14.5px] text-ink active:bg-overlay"
                >
                  Change number
                </button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );

  return createPortal(dialog, document.body);
}