"use client";

import { useState } from "react";
import { Drawer } from "vaul";
import { Check, X } from "lucide-react";
import { formatFullDate, type StoredBooking } from "@/lib/booking";
import { cancelStoredBooking } from "@/lib/cancel-booking";

const QUICK_REASONS = [
  "Schedule conflict",
  "Not feeling well",
  "Going out of town",
  "Booked the wrong time",
] as const;

interface CancelBookingSheetProps {
  booking: StoredBooking | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CancelBookingSheet({
  booking,
  open,
  onOpenChange,
}: CancelBookingSheetProps) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (!booking) return null;

  function reset() {
    setReason("");
    setError(null);
    setPending(false);
  }

  function handleOpenChange(next: boolean) {
    if (!next) {
      if (pending) return;
      reset();
    }
    onOpenChange(next);
  }

  async function handleConfirm() {
    if (!booking || pending) return;
    setPending(true);
    setError(null);
    const result = await cancelStoredBooking(booking.token, reason.trim());
    if (!result.ok) {
      setError(result.message);
      setPending(false);
      return;
    }
    reset();
    onOpenChange(false);
  }

  return (
    <Drawer.Root
      open={open}
      onOpenChange={handleOpenChange}
      shouldScaleBackground={false}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[2px]" />
        <Drawer.Content className="drawer-content hide-scrollbar">
          <Drawer.Handle className="mx-auto mb-2 mt-3 h-1.5 w-10 rounded-full bg-line-strong" />
          <div className="px-5 pb-[calc(28px+env(safe-area-inset-bottom))]">
            <p className="eyebrow">Cancel booking</p>
            <Drawer.Title className="mt-1.5 text-[22px] font-semibold leading-[1.1] tracking-[-0.035em]">
              Cancel this appointment?
            </Drawer.Title>
            <Drawer.Description className="mt-2 text-[13.5px] leading-relaxed text-muted">
              {booking.serviceName} on {formatFullDate(booking.dateISO)} at{" "}
              {booking.timeLabel}. Your spot at {booking.tenantName} will be
              released and can be booked by someone else.
            </Drawer.Description>

            <div className="mt-4">
              <p className="field-label">Reason · optional</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {QUICK_REASONS.map((quickReason) => {
                  const active = reason === quickReason;
                  return (
                    <button
                      key={quickReason}
                      type="button"
                      disabled={pending}
                      data-active={active}
                      onClick={() =>
                        setReason(active ? "" : quickReason)
                      }
                      className="chip"
                    >
                      {active ? (
                        <Check className="size-3.5" strokeWidth={2.4} />
                      ) : null}
                      {quickReason}
                    </button>
                  );
                })}
              </div>
              <label className="field-shell mt-2.5 block bg-panel">
                <span className="field-label">Or write your own</span>
                <input
                  type="text"
                  value={reason}
                  maxLength={500}
                  disabled={pending}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Why are you cancelling?"
                />
              </label>
            </div>

            {error ? (
              <p className="mt-3 rounded-[14px] border border-danger/25 bg-danger/8 px-3.5 py-2.5 text-[13px] leading-snug text-danger">
                {error}
              </p>
            ) : null}

            <div className="mt-4 flex gap-2.5">
              <button
                type="button"
                disabled={pending}
                onClick={() => handleOpenChange(false)}
                className="btn btn-secondary h-12 min-h-0 flex-1 px-3 text-[13.5px]"
              >
                Keep booking
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => void handleConfirm()}
                className="btn h-12 min-h-0 flex-1 bg-danger px-3 text-[13.5px] text-[#f6f4ef]"
              >
                {pending ? (
                  <span className="spinner" />
                ) : (
                  <X className="size-4" strokeWidth={2.2} />
                )}
                Cancel booking
              </button>
            </div>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
