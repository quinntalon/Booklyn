"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarPlus,
  CalendarX,
  Check,
  MapPin,
  MessageSquare,
  X,
} from "lucide-react";
import {
  buildIcsFile,
  formatBookingReference,
  formatDuration,
  formatFullDate,
  getDayInfo,
  getFirstName,
  type StoredBooking,
} from "@/lib/booking";
import { useStoredBookings } from "@/lib/client-store";
import { cn } from "@/lib/cn";
import type { ReminderChannel } from "@/lib/reminder-provider";
import { Price } from "@/components/price";
import { ThemeToggle } from "@/components/theme-toggle";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { CancelBookingSheet } from "@/components/customer/cancel-booking-sheet";
import { ReminderModal } from "@/components/customer/reminder-modal";

export function ConfirmationScreen({
  token,
  channel,
}: {
  token: string;
  channel: ReminderChannel;
}) {
  const storedBookings = useStoredBookings();
  const [calendarSaved, setCalendarSaved] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);

  const normalizedToken = token.trim().toLowerCase();
  const booking: StoredBooking | null =
    storedBookings === null
      ? null
      : (storedBookings.find(
          (item) => item.token.toLowerCase() === normalizedToken,
        ) ?? null);

  function handleAddToCalendar() {
    if (!booking) return;
    const ics = buildIcsFile(booking);
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${booking.tenantSlug}-${booking.token.slice(0, 10).toLowerCase()}.ics`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setCalendarSaved(true);
  }

  if (storedBookings === null) {
    return (
      <main className="px-5 pb-10 pt-[calc(16px+env(safe-area-inset-top))]">
        <div className="flex items-center justify-between">
          <span className="size-11 rounded-full bg-panel animate-pulse-soft" />
          <span className="size-11 rounded-full bg-panel animate-pulse-soft" />
        </div>
        <div className="mt-10 flex flex-col items-center">
          <span className="size-16 rounded-[24px] bg-panel animate-pulse-soft" />
          <span className="mt-6 h-3 w-24 rounded-full bg-panel animate-pulse-soft" />
          <span className="mt-4 h-9 w-56 rounded-full bg-panel animate-pulse-soft" />
          <span className="mt-3 h-4 w-72 rounded-full bg-panel animate-pulse-soft" />
        </div>
        <div className="surface-card mt-8 h-[340px] animate-pulse-soft" />
      </main>
    );
  }

  if (!booking) {
    return (
      <main className="animate-screen px-5 pb-[calc(28px+env(safe-area-inset-bottom))]">
        <header className="flex items-center justify-between pt-[calc(16px+env(safe-area-inset-top))]">
          <Link href="/" aria-label="Back to home" className="icon-btn">
            <X className="size-[18px]" />
          </Link>
          <ThemeToggle />
        </header>

        <div className="mt-14 flex flex-col items-center text-center">
          <span className="grid size-16 place-items-center rounded-[24px] bg-panel text-muted">
            <CalendarX className="size-7" strokeWidth={1.8} />
          </span>
          <p className="eyebrow mt-5">Booking not found</p>
          <h1 className="mt-2.5 text-[32px] font-semibold leading-[1.04] tracking-[-0.045em]">
            We couldn&apos;t find
            <br />
            that booking.
          </h1>
          <p className="mt-3 max-w-[290px] text-[14px] leading-relaxed text-muted">
            Open the confirmation link on the device where you booked, or call
            the studio and we&apos;ll look it up for you.
          </p>
          <Link href="/" className="btn btn-primary mt-6 px-6">
            Back to home
            <ArrowRight className="size-[18px]" />
          </Link>
        </div>
      </main>
    );
  }

  const cancelled = booking.status === "cancelled";
  const dayInfo = getDayInfo(booking.dateISO);
  const firstName = getFirstName(booking.customerName);
  const currency = booking.currency || "GHS";
  const addonsTotal = booking.addons.reduce(
    (sum, addon) => sum + addon.priceCents,
    0,
  );
  const servicePrice = booking.totalCents - addonsTotal;
  const locationLine = [booking.tenantAddress, booking.tenantCity]
    .filter(Boolean)
    .join(", ");
  const hasLocation = Boolean(locationLine);

  return (
    <main className="animate-screen px-5 pb-[calc(28px+env(safe-area-inset-bottom))]">
      <header className="flex items-center justify-between pt-[calc(16px+env(safe-area-inset-top))]">
        <Link
          href={`/${booking.tenantSlug}`}
          aria-label={`Back to ${booking.tenantName}`}
          className="icon-btn"
        >
          <X className="size-[18px]" />
        </Link>
        <ThemeToggle />
      </header>

      <div className="mt-8 flex flex-col items-center text-center">
        {cancelled ? (
          <span className="grid size-16 place-items-center rounded-[24px] bg-panel text-muted">
            <CalendarX className="size-7" strokeWidth={1.8} />
          </span>
        ) : (
          <span className="grid size-16 place-items-center rounded-[24px] bg-active text-active-ink shadow-[var(--shadow-pop)]">
            <Check className="size-7" strokeWidth={2.6} />
          </span>
        )}
        {cancelled ? (
          <>
            <p className="eyebrow mt-5 flex items-center gap-2">
              <span className="size-1.5 rounded-full bg-muted" />
              Booking cancelled
            </p>
            <h1 className="mt-2.5 text-[36px] font-semibold leading-[1.02] tracking-[-0.05em]">
              Your spot is
              <br />
              released.
            </h1>
            <p className="mt-3 max-w-[300px] text-[14px] leading-relaxed text-muted">
              This appointment at {booking.tenantName} has been cancelled. Book
              a new time whenever you&apos;re ready.
            </p>
          </>
        ) : (
          <>
            <p className="eyebrow mt-5 flex items-center gap-2">
              <span className="size-1.5 rounded-full bg-success" />
              You&apos;re booked
            </p>
            <h1 className="mt-2.5 text-[36px] font-semibold leading-[1.02] tracking-[-0.05em]">
              See you soon,
              <br />
              {firstName}.
            </h1>
            <p className="mt-3 max-w-[300px] text-[14px] leading-relaxed text-muted">
              Your spot is saved. Show this confirmation when you arrive —
              payment is taken in person after your visit.
            </p>
          </>
        )}
      </div>

      <section className="surface-card mt-7 overflow-hidden">
        <div className="flex items-center justify-between px-4 pt-4">
          <p className="eyebrow">Appointment</p>
          {cancelled ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1.5 text-[11px] font-semibold leading-none text-muted">
              <span className="size-1.5 rounded-full bg-muted" />
              Cancelled
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1.5 text-[11px] font-semibold leading-none text-ink">
              <span className="size-1.5 rounded-full bg-success" />
              Pay in person
            </span>
          )}
        </div>

        <div className="flex items-center gap-4 px-4 pb-4 pt-3.5">
          <div
            className={cn(
              "flex w-[68px] flex-none flex-col items-center rounded-[18px] py-2.5",
              cancelled
                ? "bg-panel text-muted"
                : "bg-active text-active-ink",
            )}
          >
            <span className="text-[10.5px] font-semibold uppercase leading-none tracking-[0.12em] opacity-60">
              {dayInfo.monthShort}
            </span>
            <span className="tabular mt-1 text-[28px] font-semibold leading-tight">
              {dayInfo.dayNum}
            </span>
            <span className="text-[10.5px] font-medium uppercase leading-none tracking-[0.08em] opacity-60">
              {dayInfo.weekdayShort}
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <p className="tabular text-[23px] font-semibold leading-tight tracking-[-0.03em]">
              {booking.timeLabel}
            </p>
            <p className="mt-1.5 text-[13px] leading-snug text-muted">
              {formatFullDate(booking.dateISO)}
            </p>
            <p className="tabular mt-0.5 text-[13px] leading-snug text-muted">
              {formatDuration(booking.totalDurationMin)} total
            </p>
          </div>
        </div>

        <div className="mx-4 border-t border-dashed border-line-strong" />

        <div className="space-y-3 px-4 pb-4 pt-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[15px] font-semibold leading-tight tracking-[-0.015em]">
                {booking.serviceName}
              </p>
              <p className="tabular mt-1 text-[12.5px] leading-none text-muted">
                {formatDuration(booking.serviceDurationMin)}
              </p>
            </div>
            <span className="tabular flex-none text-[15px] font-semibold">
              <Price cents={servicePrice} currency={currency} />
            </span>
          </div>

          {booking.addons.map((addon) => (
            <div
              key={addon.id}
              className="flex items-start justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-[13.5px] font-medium leading-tight">
                  {addon.name}
                </p>
                {addon.durationMin > 0 ? (
                  <p className="tabular mt-1 text-[12px] leading-none text-muted">
                    +{addon.durationMin} min
                  </p>
                ) : null}
              </div>
              <span className="tabular flex-none text-[13.5px] font-medium">
                <Price cents={addon.priceCents} currency={currency} />
              </span>
            </div>
          ))}

          <div className="space-y-2.5 border-t border-line pt-3.5 text-[13.5px]">
            <div className="flex items-start justify-between gap-4">
              <span className="text-muted">Specialist</span>
              <span className="text-right font-medium">{booking.staffLabel}</span>
            </div>
            {hasLocation ? (
              <div className="flex items-start justify-between gap-4">
                <span className="text-muted">Where</span>
                <span className="text-right font-medium leading-snug">
                  {booking.tenantAddress ? (
                    <>
                      {booking.tenantAddress}
                      {booking.tenantCity ? <br /> : null}
                    </>
                  ) : null}
                  {booking.tenantCity}
                </span>
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-4">
              <span className="text-muted">Reference</span>
              <span className="font-mono text-[12.5px] font-medium tracking-wide">
                {formatBookingReference(booking.token)}
              </span>
            </div>
          </div>

          {cancelled ? null : (
            <div className="flex items-center justify-between gap-4 rounded-[16px] bg-panel px-4 py-3.5">
              <div>
                <p className="text-[13.5px] font-semibold leading-tight">
                  Pay in person
                </p>
                <p className="mt-1 text-[12px] leading-none text-muted">
                  Nothing due today
                </p>
              </div>
              <p className="tabular text-[21px] font-semibold tracking-[-0.025em]">
                <Price cents={booking.totalCents} currency={currency} />
              </p>
            </div>
          )}

          {booking.tenantMapsUrl && hasLocation ? (
            <a
              href={booking.tenantMapsUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-1.5 py-1 text-[12.5px] font-medium text-muted transition-colors active:text-ink"
            >
              <MapPin className="size-3.5" />
              Open in Maps
            </a>
          ) : null}
        </div>
      </section>

      {cancelled ? (
        <div className="mt-5 grid gap-2.5">
          <Link
            href={`/${booking.tenantSlug}/book?service=${booking.serviceId}`}
            className="btn btn-primary w-full"
          >
            Book another time
            <ArrowRight className="size-[18px]" />
          </Link>
          <Link
            href={`/${booking.tenantSlug}/bookings`}
            className="btn btn-secondary w-full"
          >
            My bookings
          </Link>
        </div>
      ) : (
        <div className="mt-5 grid gap-2.5">
          <button
            type="button"
            onClick={handleAddToCalendar}
            className="btn btn-primary w-full"
          >
            {calendarSaved ? (
              <>
                <Check className="size-[18px]" strokeWidth={2.4} />
                Calendar file saved
              </>
            ) : (
              <>
                <CalendarPlus className="size-[18px]" />
                Add to calendar
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => setReminderOpen(true)}
            className="btn btn-secondary w-full"
          >
            {channel === "sms" ? (
              <MessageSquare className="size-[18px] text-[#38bdf8]" />
            ) : (
              <WhatsAppIcon className="size-[18px] text-[#25D366]" />
            )}
            Send Me a Reminder
          </button>
          <div className="grid grid-cols-2 gap-2.5">
            <Link
              href={`/${booking.tenantSlug}/bookings`}
              className="btn btn-secondary w-full"
            >
              My bookings
            </Link>
            <Link
              href={`/${booking.tenantSlug}/book?service=${booking.serviceId}`}
              className="btn btn-secondary w-full"
            >
              Book another
              <ArrowRight className="size-4" />
            </Link>
          </div>
          <button
            type="button"
            onClick={() => setCancelOpen(true)}
            className="flex w-full items-center justify-center gap-1.5 rounded-full py-2.5 text-[13px] font-semibold text-danger transition-opacity active:opacity-60"
          >
            <X className="size-4" strokeWidth={2.2} />
            Cancel booking
          </button>
        </div>
      )}

      {booking.tenantPhone ? (
        <p className="mt-5 text-center text-[12.5px] leading-relaxed text-muted">
          Need to change something? Call{" "}
          <a
            href={booking.tenantPhoneHref}
            className={cn(
              "font-medium text-ink underline decoration-line-strong underline-offset-2",
            )}
          >
            {booking.tenantPhone}
          </a>
        </p>
      ) : null}

      <p className="mt-6 text-center text-[11px] leading-relaxed text-muted">
        {cancelled
          ? `This booking with ${booking.tenantName} was cancelled.`
          : `Booking confirmed with ${booking.tenantName}. Call the studio if you need to change anything.`}
      </p>

      <CancelBookingSheet
        booking={booking}
        open={cancelOpen}
        onOpenChange={setCancelOpen}
      />
      {reminderOpen ? (
        <ReminderModal
          booking={booking}
          channel={channel}
          open={reminderOpen}
          onOpenChange={setReminderOpen}
        />
      ) : null}
    </main>
  );
}
