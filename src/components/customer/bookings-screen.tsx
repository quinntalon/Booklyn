"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, ChevronRight, X } from "lucide-react";
import type { Tenant } from "@/lib/data/types";
import {
  diffDaysISO,
  formatDuration,
  getDayInfo,
  type StoredBooking,
} from "@/lib/booking";
import { useStoredBookings } from "@/lib/client-store";
import { cn } from "@/lib/cn";
import { Price } from "@/components/price";
import { ThemeToggle } from "@/components/theme-toggle";
import { CancelBookingSheet } from "@/components/customer/cancel-booking-sheet";

function BookingCard({
  booking,
  muted = false,
  onCancel,
}: {
  booking: StoredBooking;
  muted?: boolean;
  onCancel?: (booking: StoredBooking) => void;
}) {
  const info = getDayInfo(booking.dateISO);
  const cancelled = booking.status === "cancelled";
  const dimmed = muted || cancelled;

  return (
    <div className="surface-card overflow-hidden">
      <Link
        href={`/booking/${booking.token}`}
        className="pressable flex items-center gap-4 p-4"
      >
        <div
          className={cn(
            "flex w-[54px] flex-none flex-col items-center rounded-[16px] py-2",
            dimmed ? "bg-panel text-muted" : "bg-active text-active-ink",
          )}
        >
          <span className="text-[9.5px] font-semibold uppercase leading-none tracking-[0.1em] opacity-65">
            {info.monthShort}
          </span>
          <span className="tabular mt-1 text-[22px] font-semibold leading-tight">
            {info.dayNum}
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate text-[14.5px] font-semibold leading-tight tracking-[-0.015em]">
            {booking.serviceName}
          </p>
          <p className="tabular mt-1.5 truncate text-[12.5px] leading-none text-muted">
            {info.weekdayShort} · {booking.timeLabel} ·{" "}
            {formatDuration(booking.totalDurationMin)}
          </p>
          {cancelled ? (
            <p className="mt-2 inline-flex items-center gap-1.5 text-[11.5px] font-semibold leading-none text-muted">
              <span className="size-1.5 rounded-full bg-muted" />
              Cancelled
            </p>
          ) : (
            <p className="mt-2 inline-flex items-center gap-1.5 text-[11.5px] font-semibold leading-none text-success">
              <span className="size-1.5 rounded-full bg-success" />
              Confirmed
              <span className="font-medium text-muted">
                · <Price cents={booking.totalCents} currency={booking.currency || "GHS"} /> at studio
              </span>
            </p>
          )}
        </div>

        <ChevronRight className="size-4 flex-none text-faint" />
      </Link>

      {onCancel && !cancelled ? (
        <div className="border-t border-line px-4 py-1.5">
          <button
            type="button"
            onClick={() => onCancel(booking)}
            className="flex w-full items-center justify-center gap-1.5 rounded-full py-2 text-[12.5px] font-semibold text-danger transition-opacity active:opacity-60"
          >
            <X className="size-3.5" strokeWidth={2.2} />
            Cancel booking
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function BookingsScreen({
  tenant,
  todayISO,
}: {
  tenant: Tenant;
  todayISO: string;
}) {
  const allBookings = useStoredBookings();
  const [cancelTarget, setCancelTarget] = useState<StoredBooking | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);

  const bookings =
    allBookings === null
      ? null
      : allBookings.filter((booking) => booking.tenantSlug === tenant.slug);

  const isCancelled = (booking: StoredBooking) => booking.status === "cancelled";

  const upcoming =
    bookings?.filter(
      (booking) =>
        !isCancelled(booking) && diffDaysISO(booking.dateISO, todayISO) >= 0,
    ) ?? [];
  const past =
    bookings?.filter(
      (booking) =>
        isCancelled(booking) || diffDaysISO(booking.dateISO, todayISO) < 0,
    ) ?? [];
  const pastHasCancelled = past.some(isCancelled);

  function handleCancel(booking: StoredBooking) {
    setCancelTarget(booking);
    setCancelOpen(true);
  }

  return (
    <main className="animate-screen">
      <header className="flex items-start justify-between gap-4 px-5 pt-[calc(20px+env(safe-area-inset-top))]">
        <div>
          <p className="eyebrow">Your visits</p>
          <h1 className="mt-2 text-[36px] font-semibold leading-[1] tracking-[-0.045em]">
            Bookings
          </h1>
        </div>
        <ThemeToggle />
      </header>

      <p className="mt-3 px-5 text-[14px] leading-relaxed text-muted">
        Everything you&apos;ve booked at {tenant.name}, in one place.
      </p>

      <div className="mt-6 space-y-3 px-5">
        {bookings === null ? (
          <>
            <div className="surface-card h-[98px] animate-pulse-soft" />
            <div className="surface-card h-[98px] animate-pulse-soft" />
          </>
        ) : bookings.length === 0 ? (
          <div className="surface-card mt-2 flex flex-col items-center px-6 py-10 text-center">
            <span className="grid size-14 place-items-center rounded-[20px] bg-panel text-muted">
              <CalendarDays className="size-6" strokeWidth={1.8} />
            </span>
            <h2 className="mt-4 text-[18px] font-semibold tracking-[-0.02em]">
              No appointments yet
            </h2>
            <p className="mt-1.5 max-w-[250px] text-[13.5px] leading-relaxed text-muted">
              When you book a visit at {tenant.name}, it will show up here with
              all the details.
            </p>
            <Link
              href={`/${tenant.slug}/book`}
              className="btn btn-primary mt-5 px-6"
            >
              Book an appointment
              <ArrowRight className="size-4" />
            </Link>
          </div>
        ) : (
          <>
            {upcoming.length > 0 ? (
              <section>
                <p className="eyebrow mb-2.5 px-1">Upcoming</p>
                <div className="space-y-3">
                  {upcoming.map((booking) => (
                    <BookingCard
                      key={booking.token}
                      booking={booking}
                      onCancel={handleCancel}
                    />
                  ))}
                </div>
              </section>
            ) : null}

            {past.length > 0 ? (
              <section className={upcoming.length > 0 ? "pt-4" : undefined}>
                <p className="eyebrow mb-2.5 px-1">
                  {pastHasCancelled ? "Past & cancelled" : "Past"}
                </p>
                <div className="space-y-3">
                  {past.map((booking) => (
                    <BookingCard key={booking.token} booking={booking} muted />
                  ))}
                </div>
              </section>
            ) : null}
          </>
        )}
      </div>

      <CancelBookingSheet
        booking={cancelTarget}
        open={cancelOpen}
        onOpenChange={setCancelOpen}
      />

      <div className="h-32" aria-hidden="true" />
    </main>
  );
}
