"use client";

import { useState, type CSSProperties } from "react";
import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import type { AdminBooking } from "@/lib/data/admin-bookings";
import type {
  AdminBookingServiceOption,
  AdminBookingStaffOption,
} from "@/lib/admin-booking";
import {
  localDateISO,
  localMinutes,
  localTimeLabel,
  shiftsSummary,
  timeStringToMinutes,
} from "@/lib/admin-booking";
import {
  addDaysISO,
  formatDuration,
  formatFullDate,
  formatShortDate,
  formatTimeLabel,
  getDayInfo,
  minutesToTime24,
  parseISODateUTC,
} from "@/lib/booking";
import { cn } from "@/lib/cn";
import { AdminHeader } from "@/components/admin/admin-header";
import { BookingStatusBadge } from "@/components/admin/booking-status";
import { AdminBookingDrawer } from "@/components/admin/admin-booking-drawer";
import { AdminNewBookingDrawer } from "@/components/admin/admin-new-booking-drawer";

const PX_PER_MIN = 0.85;

export interface CalendarColumn {
  id: string;
  displayName: string;
  availability: Array<{ dayOfWeek: number; startTime: string; endTime: string }>;
}

interface AdminCalendarProps {
  slug: string;
  tenantName: string;
  timezone: string;
  currency: string;
  taxRateBps: number;
  todayISO: string;
  view: "day" | "week";
  dateISO: string;
  weekStartISO: string;
  columns: CalendarColumn[];
  filterStaff: AdminBookingStaffOption[];
  staffFilter: string;
  bookings: AdminBooking[];
  services: AdminBookingServiceOption[];
  staffOptions: AdminBookingStaffOption[];
}

function activeBlockStyle(status: string): CSSProperties | undefined {
  if (status === "confirmed" || status === "pending_payment") {
    return {
      backgroundColor: "color-mix(in srgb, var(--accent) 15%, var(--surface))",
      borderColor: "color-mix(in srgb, var(--accent) 45%, transparent)",
    };
  }
  return undefined;
}

function activeBlockClass(status: string): string {
  if (status === "confirmed" || status === "pending_payment") {
    return status === "pending_payment" ? "border-dashed text-ink" : "text-ink";
  }
  if (status === "no_show") return "border-danger/30 bg-danger/10 text-danger";
  return "border-line-strong bg-panel text-ink";
}

export function AdminCalendar({
  slug,
  tenantName,
  timezone,
  currency,
  taxRateBps,
  todayISO,
  view,
  dateISO,
  weekStartISO,
  columns,
  filterStaff,
  staffFilter,
  bookings,
  services,
  staffOptions,
}: AdminCalendarProps) {
  const [selectedBooking, setSelectedBooking] = useState<AdminBooking | null>(null);
  const [newOpen, setNewOpen] = useState(false);

  function hrefFor(next: { date?: string; view?: "day" | "week"; staff?: string }) {
    const params = new URLSearchParams();
    params.set("date", next.date ?? dateISO);
    if ((next.view ?? view) === "week") params.set("view", "week");
    const nextStaff = next.staff ?? staffFilter;
    if (nextStaff) params.set("staff", nextStaff);
    return `/app/${slug}/calendar?${params.toString()}`;
  }

  const stepDays = view === "day" ? 1 : 7;
  const anchorISO = view === "day" ? dateISO : weekStartISO;
  const prevHref = hrefFor({ date: addDaysISO(anchorISO, -stepDays) });
  const nextHref = hrefFor({ date: addDaysISO(anchorISO, stepDays) });
  const todayHref = hrefFor({ date: todayISO });
  const dayHref = hrefFor({ date: dateISO, view: "day" });
  const weekHref = hrefFor({
    date: addDaysISO(dateISO, 0),
    view: "week",
  });

  let title: string;
  if (view === "day") {
    title = formatShortDate(dateISO);
  } else {
    const start = getDayInfo(weekStartISO);
    const end = getDayInfo(addDaysISO(weekStartISO, 6));
    title =
      start.monthIndex === end.monthIndex
        ? `${start.monthShort} ${start.dayNum} – ${end.dayNum}, ${end.year}`
        : `${start.monthShort} ${start.dayNum} – ${end.monthShort} ${end.dayNum}, ${end.year}`;
  }
  const weekEndISO = addDaysISO(weekStartISO, 6);
  const todayInView =
    view === "day"
      ? dateISO === todayISO
      : todayISO >= weekStartISO && todayISO <= weekEndISO;

  const weekday = parseISODateUTC(dateISO).getUTCDay();
  const dayBookings = bookings.filter(
    (booking) => localDateISO(booking.startAt, timezone) === dateISO,
  );

  let rangeStartMin = 24 * 60;
  let rangeEndMin = 0;
  for (const column of columns) {
    for (const shift of column.availability) {
      if (shift.dayOfWeek !== weekday) continue;
      rangeStartMin = Math.min(rangeStartMin, timeStringToMinutes(shift.startTime));
      rangeEndMin = Math.max(rangeEndMin, timeStringToMinutes(shift.endTime));
    }
  }
  for (const booking of dayBookings) {
    rangeStartMin = Math.min(rangeStartMin, localMinutes(booking.startAt, timezone));
    rangeEndMin = Math.max(rangeEndMin, localMinutes(booking.endAt, timezone));
  }
  const hasDayContent = rangeEndMin > rangeStartMin;
  const gridStart = hasDayContent ? Math.floor(rangeStartMin / 60) * 60 : 9 * 60;
  const gridEnd = hasDayContent
    ? Math.min(24 * 60, Math.max(Math.ceil(rangeEndMin / 60) * 60, gridStart + 60))
    : 17 * 60;
  const gridHeight = (gridEnd - gridStart) * PX_PER_MIN;
  const hourMarks: number[] = [];
  for (let minute = gridStart; minute <= gridEnd; minute += 60) hourMarks.push(minute);
  const gridTemplateColumns = `48px repeat(${Math.max(columns.length, 1)}, minmax(0, 1fr))`;

  const weekDays = Array.from({ length: 7 }, (_, index) => addDaysISO(weekStartISO, index));

  return (
    <main className="min-h-dvh pb-32">
      <AdminHeader
        eyebrow={tenantName}
        title="Calendar"
        backHref={`/app/${slug}`}
        backLabel="Back to overview"
        actions={
          <button
            type="button"
            onClick={() => setNewOpen(true)}
            className="btn btn-primary h-10 min-h-0 px-3.5 text-[12.5px]"
          >
            <Plus className="size-4" strokeWidth={2.2} />
            New
          </button>
        }
      />

      <div className="mt-2 flex items-center gap-2 px-5">
        <Link href={prevHref} aria-label="Previous" className="icon-btn size-9">
          <ChevronLeft className="size-4" strokeWidth={2} />
        </Link>
        <Link href={nextHref} aria-label="Next" className="icon-btn size-9">
          <ChevronRight className="size-4" strokeWidth={2} />
        </Link>
        <div className="min-w-0 flex-1 text-center">
          <p className="truncate text-[15px] font-semibold tracking-[-0.02em]">{title}</p>
          {todayInView ? (
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-accent">
              Today
            </p>
          ) : (
            <Link href={todayHref} className="text-[11.5px] font-semibold text-accent">
              Jump to today
            </Link>
          )}
        </div>
        <div className="flex flex-none items-center gap-1 rounded-full border border-line bg-surface p-1">
          <Link
            href={dayHref}
            aria-current={view === "day" ? "page" : undefined}
            className={cn(
              "rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors",
              view === "day" ? "bg-active text-active-ink" : "text-muted",
            )}
          >
            Day
          </Link>
          <Link
            href={weekHref}
            aria-current={view === "week" ? "page" : undefined}
            className={cn(
              "rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors",
              view === "week" ? "bg-active text-active-ink" : "text-muted",
            )}
          >
            Week
          </Link>
        </div>
      </div>

      <div className="hide-scrollbar mt-3 flex gap-2 overflow-x-auto px-5 pb-1">
        <Link
          href={hrefFor({ staff: "" })}
          className="chip"
          data-active={staffFilter === ""}
        >
          All team
        </Link>
        {filterStaff.map((member) => (
          <Link
            key={member.id}
            href={hrefFor({ staff: member.id })}
            className="chip"
            data-active={staffFilter === member.id}
          >
            {member.displayName}
          </Link>
        ))}
      </div>

      {view === "day" ? (
        <div className="px-5 pt-3">
          {columns.length === 0 ? (
            <div className="rounded-[24px] border border-dashed border-line-strong bg-surface px-5 py-8 text-center">
              <div className="mx-auto grid size-12 place-items-center rounded-[16px] bg-panel text-muted">
                <CalendarDays className="size-5" strokeWidth={1.9} />
              </div>
              <p className="mt-4 text-[15px] font-semibold tracking-[-0.02em]">
                No active team members
              </p>
              <p className="mx-auto mt-1.5 max-w-[260px] text-[13px] leading-relaxed text-muted">
                Add a team member with weekly hours to see their schedule here.
              </p>
              <Link
                href={`/app/${slug}/team`}
                className="btn btn-secondary mt-4 h-11 min-h-0 px-5 text-[13px]"
              >
                Go to team
              </Link>
            </div>
          ) : !hasDayContent ? (
            <div className="rounded-[24px] border border-dashed border-line-strong bg-surface px-5 py-8 text-center">
              <div className="mx-auto grid size-12 place-items-center rounded-[16px] bg-panel text-muted">
                <CalendarDays className="size-5" strokeWidth={1.9} />
              </div>
              <p className="mt-4 text-[15px] font-semibold tracking-[-0.02em]">
                Nothing scheduled
              </p>
              <p className="mx-auto mt-1.5 max-w-[260px] text-[13px] leading-relaxed text-muted">
                No working hours or appointments on {formatFullDate(dateISO)}.
              </p>
              <button
                type="button"
                onClick={() => setNewOpen(true)}
                className="btn btn-secondary mt-4 h-11 min-h-0 px-5 text-[13px]"
              >
                <Plus className="size-4" strokeWidth={2} />
                New booking
              </button>
            </div>
          ) : (
            <section className="surface-card overflow-hidden">
              <div
                className="grid border-b border-line"
                style={{ gridTemplateColumns }}
              >
                <div />
                {columns.map((column) => (
                  <div
                    key={column.id}
                    className="border-l border-line px-1.5 py-2.5 text-center"
                  >
                    <p className="truncate text-[12px] font-semibold leading-tight">
                      {column.displayName}
                    </p>
                    <p
                      className="tabular mt-0.5 truncate text-[10px] leading-tight text-muted"
                      title={shiftsSummary(column.availability, weekday)}
                    >
                      {shiftsSummary(column.availability, weekday)}
                    </p>
                  </div>
                ))}
              </div>

              <div
                className="relative grid"
                style={{ gridTemplateColumns, height: gridHeight }}
              >
                <div className="relative">
                  {hourMarks.map((minute) => (
                    <span
                      key={minute}
                      className="tabular absolute right-1.5 text-[10px] font-medium leading-none text-muted"
                      style={{ top: (minute - gridStart) * PX_PER_MIN + 2 }}
                    >
                      {formatTimeLabel(minutesToTime24(minute))}
                    </span>
                  ))}
                </div>

                {columns.map((column) => {
                  const columnBookings = dayBookings.filter(
                    (booking) => booking.staffId === column.id,
                  );
                  return (
                    <div key={column.id} className="relative border-l border-line">
                      {hourMarks.map((minute) => (
                        <div
                          key={minute}
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-0 border-t border-line/70"
                          style={{ top: (minute - gridStart) * PX_PER_MIN }}
                        />
                      ))}
                      {columnBookings.map((booking) => {
                        const startMin = localMinutes(booking.startAt, timezone);
                        const endMin = localMinutes(booking.endAt, timezone);
                        const top = (startMin - gridStart) * PX_PER_MIN;
                        const height = Math.max((endMin - startMin) * PX_PER_MIN, 30);
                        return (
                          <button
                            key={booking.id}
                            type="button"
                            onClick={() => setSelectedBooking(booking)}
                            aria-label={`${booking.customerName}, ${booking.serviceName} at ${localTimeLabel(booking.startAt, timezone)}`}
                            className={cn(
                              "absolute inset-x-1 overflow-hidden rounded-[9px] border px-1.5 py-1 text-left shadow-[var(--shadow-chip)] transition-transform active:scale-[0.98]",
                              activeBlockClass(booking.status),
                            )}
                            style={{ top, height, ...activeBlockStyle(booking.status) }}
                          >
                            <span className="tabular block truncate text-[9.5px] font-semibold leading-tight opacity-70">
                              {localTimeLabel(booking.startAt, timezone)}
                            </span>
                            <span className="block truncate text-[11px] font-semibold leading-tight">
                              {booking.customerName}
                            </span>
                            {height >= 50 ? (
                              <span className="mt-0.5 block truncate text-[10px] leading-tight opacity-70">
                                {booking.serviceName}
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-3 px-5">
          {weekDays.map((dayISO) => {
            const items = bookings
              .filter((booking) => localDateISO(booking.startAt, timezone) === dayISO)
              .sort((a, b) => a.startAt.localeCompare(b.startAt));
            const info = getDayInfo(dayISO);
            const isToday = dayISO === todayISO;
            return (
              <section
                key={dayISO}
                className={cn("surface-card p-3.5", isToday && "border-active/40")}
              >
                <div className="flex items-center gap-2 px-1">
                  <p className="text-[13.5px] font-semibold tracking-[-0.01em]">
                    {info.weekdayLong}{" "}
                    <span className="font-medium text-muted">
                      · {info.monthShort} {info.dayNum}
                    </span>
                  </p>
                  {isToday ? (
                    <span
                      className="rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase leading-none tracking-[0.08em]"
                      style={{
                        background: "color-mix(in srgb, var(--accent) 14%, transparent)",
                        color: "var(--accent)",
                      }}
                    >
                      Today
                    </span>
                  ) : null}
                  <span className="tabular ml-auto text-[11.5px] font-medium text-muted">
                    {items.length}
                  </span>
                </div>

                {items.length === 0 ? (
                  <p className="mt-2 px-1 text-[12.5px] text-muted">No appointments</p>
                ) : (
                  <div className="mt-2 flex flex-col gap-1.5">
                    {items.map((booking) => (
                      <button
                        key={booking.id}
                        type="button"
                        onClick={() => setSelectedBooking(booking)}
                        className="pressable flex items-start gap-3 rounded-[14px] bg-panel px-3 py-2.5 text-left"
                      >
                        <span className="tabular w-[58px] flex-none text-[12px] font-semibold leading-tight">
                          {localTimeLabel(booking.startAt, timezone)}
                          <span className="block text-[10.5px] font-medium text-muted">
                            {formatDuration(booking.durationMin)}
                          </span>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className="truncate text-[13px] font-semibold">
                              {booking.customerName}
                            </span>
                            <BookingStatusBadge status={booking.status} />
                          </span>
                          <span className="mt-0.5 block truncate text-[11.5px] text-muted">
                            {booking.serviceName} · {booking.staffName}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {selectedBooking ? (
        <AdminBookingDrawer
          key={selectedBooking.id}
          booking={selectedBooking}
          slug={slug}
          timezone={timezone}
          todayISO={todayISO}
          staff={staffOptions}
          onClose={() => setSelectedBooking(null)}
        />
      ) : null}

      {newOpen ? (
        <AdminNewBookingDrawer
          slug={slug}
          currency={currency}
          taxRateBps={taxRateBps}
          todayISO={todayISO}
          defaultDate={dateISO}
          defaultStaffId={staffFilter || undefined}
          services={services}
          staff={staffOptions}
          onClose={() => setNewOpen(false)}
        />
      ) : null}
    </main>
  );
}
