"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarCheck2, Plus, Search, X } from "lucide-react";
import type { AdminBooking } from "@/lib/data/admin-bookings";
import type {
  AdminBookingServiceOption,
  AdminBookingStaffOption,
} from "@/lib/admin-booking";
import { localDateISO, localTimeLabel } from "@/lib/admin-booking";
import { getDayInfo } from "@/lib/booking";
import { cn } from "@/lib/cn";
import { Price } from "@/components/price";
import { AdminHeader } from "@/components/admin/admin-header";
import { BookingStatusBadge } from "@/components/admin/booking-status";
import { AdminBookingDrawer } from "@/components/admin/admin-booking-drawer";
import { AdminNewBookingDrawer } from "@/components/admin/admin-new-booking-drawer";

const STATUS_CHIPS: Array<{ value: string; label: string }> = [
  { value: "", label: "All" },
  { value: "confirmed", label: "Confirmed" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
  { value: "no_show", label: "No-show" },
];

interface AdminBookingsListProps {
  slug: string;
  tenantName: string;
  timezone: string;
  currency: string;
  taxRateBps: number;
  todayISO: string;
  upcoming: AdminBooking[];
  past: AdminBooking[];
  staff: AdminBookingStaffOption[];
  filterStaff: AdminBookingStaffOption[];
  services: AdminBookingServiceOption[];
  filters: { q: string; status: string; staff: string };
}

function BookingRow({
  booking,
  timezone,
  onSelect,
}: {
  booking: AdminBooking;
  timezone: string;
  onSelect: (booking: AdminBooking) => void;
}) {
  const info = getDayInfo(localDateISO(booking.startAt, timezone));
  return (
    <button
      type="button"
      onClick={() => onSelect(booking)}
      className="pressable flex w-full items-center gap-3 px-4 py-3 text-left active:bg-panel"
    >
      <span className="flex h-11 w-11 flex-none flex-col items-center justify-center gap-0.5 rounded-[14px] bg-panel">
        <span className="text-[9px] font-semibold uppercase leading-none tracking-[0.08em] text-muted">
          {info.monthShort}
        </span>
        <span className="tabular text-[15px] font-semibold leading-none">{info.dayNum}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-[13.5px] font-semibold">{booking.customerName}</span>
          <BookingStatusBadge status={booking.status} />
        </span>
        <span className="tabular mt-0.5 block truncate text-[11.5px] text-muted">
          {localTimeLabel(booking.startAt, timezone)} · {booking.serviceName} ·{" "}
          {booking.staffName}
        </span>
      </span>
      <span className="tabular flex-none text-[12px] font-semibold text-muted">
        <Price cents={booking.totalCents} currency={booking.currency} />
      </span>
    </button>
  );
}

function BookingGroup({
  title,
  items,
  timezone,
  onSelect,
}: {
  title: string;
  items: AdminBooking[];
  timezone: string;
  onSelect: (booking: AdminBooking) => void;
}) {
  if (items.length === 0) return null;
  return (
    <section className="surface-card overflow-hidden">
      <div className="flex items-center justify-between px-4 pb-1 pt-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-muted">
          {title}
        </h2>
        <span className="tabular text-[11.5px] font-medium text-muted">{items.length}</span>
      </div>
      <div>
        {items.map((booking, index) => (
          <div key={booking.id} className={cn(index > 0 && "border-t border-line")}>
            <BookingRow booking={booking} timezone={timezone} onSelect={onSelect} />
          </div>
        ))}
      </div>
    </section>
  );
}

export function AdminBookingsList({
  slug,
  tenantName,
  timezone,
  currency,
  taxRateBps,
  todayISO,
  upcoming,
  past,
  staff,
  filterStaff,
  services,
  filters,
}: AdminBookingsListProps) {
  const [selectedBooking, setSelectedBooking] = useState<AdminBooking | null>(null);
  const [newOpen, setNewOpen] = useState(false);

  function listHref(next: { q?: string; status?: string; staff?: string }) {
    const params = new URLSearchParams();
    const q = (next.q ?? filters.q).trim();
    const status = next.status ?? filters.status;
    const member = next.staff ?? filters.staff;
    if (q) params.set("q", q);
    if (status) params.set("status", status);
    if (member) params.set("staff", member);
    const query = params.toString();
    return `/app/${slug}/bookings${query ? `?${query}` : ""}`;
  }

  const hasFilters = Boolean(filters.q || filters.status || filters.staff);
  const isEmpty = upcoming.length === 0 && past.length === 0;

  return (
    <main className="min-h-dvh pb-32">
      <AdminHeader
        eyebrow={tenantName}
        title="Bookings"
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

      <form action={`/app/${slug}/bookings`} method="get" className="mt-2 px-5">
        {filters.status ? <input type="hidden" name="status" value={filters.status} /> : null}
        {filters.staff ? <input type="hidden" name="staff" value={filters.staff} /> : null}
        <label className="flex h-11 items-center gap-2 rounded-full border border-line bg-surface px-3.5 transition-colors focus-within:border-line-strong">
          <Search className="size-4 flex-none text-muted" strokeWidth={1.9} />
          <input
            key={filters.q}
            type="search"
            name="q"
            defaultValue={filters.q}
            placeholder="Search name, phone, service…"
            className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-faint"
          />
          {filters.q ? (
            <Link
              href={listHref({ q: "" })}
              aria-label="Clear search"
              className="grid size-6 flex-none place-items-center rounded-full text-muted"
            >
              <X className="size-3.5" strokeWidth={2.2} />
            </Link>
          ) : null}
        </label>
      </form>

      <div className="hide-scrollbar mt-3 flex gap-2 overflow-x-auto px-5 pb-1">
        {STATUS_CHIPS.map((chip) => (
          <Link
            key={chip.value}
            href={listHref({ status: chip.value })}
            className="chip"
            data-active={filters.status === chip.value}
          >
            {chip.label}
          </Link>
        ))}
      </div>

      <div className="hide-scrollbar mt-1.5 flex gap-2 overflow-x-auto px-5 pb-1">
        <Link
          href={listHref({ staff: "" })}
          className="chip"
          data-active={filters.staff === ""}
        >
          All team
        </Link>
        {filterStaff.map((member) => (
          <Link
            key={member.id}
            href={listHref({ staff: member.id })}
            className="chip"
            data-active={filters.staff === member.id}
          >
            {member.displayName}
          </Link>
        ))}
      </div>

      <div className="mt-3 flex flex-col gap-3 px-5">
        {isEmpty ? (
          <div className="rounded-[24px] border border-dashed border-line-strong bg-surface px-5 py-8 text-center">
            <div className="mx-auto grid size-12 place-items-center rounded-[16px] bg-panel text-muted">
              <CalendarCheck2 className="size-5" strokeWidth={1.9} />
            </div>
            {hasFilters ? (
              <>
                <p className="mt-4 text-[15px] font-semibold tracking-[-0.02em]">
                  No bookings match your filters
                </p>
                <p className="mx-auto mt-1.5 max-w-[260px] text-[13px] leading-relaxed text-muted">
                  Try a different search or clear the filters to see every appointment.
                </p>
                <Link
                  href={listHref({ q: "", status: "", staff: "" })}
                  className="btn btn-secondary mt-4 h-11 min-h-0 px-5 text-[13px]"
                >
                  Clear filters
                </Link>
              </>
            ) : (
              <>
                <p className="mt-4 text-[15px] font-semibold tracking-[-0.02em]">
                  No bookings yet
                </p>
                <p className="mx-auto mt-1.5 max-w-[260px] text-[13px] leading-relaxed text-muted">
                  Online and walk-in appointments will show up here. You can also add one
                  yourself.
                </p>
                <div className="mt-4 flex flex-col items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setNewOpen(true)}
                    className="btn btn-primary h-11 min-h-0 px-5 text-[13px]"
                  >
                    <Plus className="size-4" strokeWidth={2} />
                    New booking
                  </button>
                  <Link
                    href={`/app/${slug}/calendar`}
                    className="text-[12.5px] font-semibold text-accent"
                  >
                    Open calendar
                  </Link>
                </div>
              </>
            )}
          </div>
        ) : (
          <>
            <BookingGroup
              title="Upcoming"
              items={upcoming}
              timezone={timezone}
              onSelect={setSelectedBooking}
            />
            <BookingGroup
              title="Past & closed"
              items={past}
              timezone={timezone}
              onSelect={setSelectedBooking}
            />
          </>
        )}
      </div>

      {selectedBooking ? (
        <AdminBookingDrawer
          key={selectedBooking.id}
          booking={selectedBooking}
          slug={slug}
          timezone={timezone}
          todayISO={todayISO}
          staff={staff}
          onClose={() => setSelectedBooking(null)}
        />
      ) : null}

      {newOpen ? (
        <AdminNewBookingDrawer
          slug={slug}
          currency={currency}
          taxRateBps={taxRateBps}
          todayISO={todayISO}
          defaultDate={todayISO}
          defaultStaffId={filters.staff || undefined}
          services={services}
          staff={staff}
          onClose={() => setNewOpen(false)}
        />
      ) : null}
    </main>
  );
}
