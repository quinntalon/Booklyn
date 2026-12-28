"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Drawer } from "vaul";
import {
  CalendarClock,
  Check,
  Clock3,
  Phone,
  UserX,
  X,
} from "lucide-react";
import type { AdminBooking } from "@/lib/data/admin-bookings";
import type { AdminBookingStaffOption } from "@/lib/admin-booking";
import {
  availabilityErrorMessage,
  availabilityUrl,
  localDateISO,
  localDateTimeRangeLabel,
  localTimeLabel,
  parseAvailabilityResponse,
  type SlotLoadState,
} from "@/lib/admin-booking";
import { formatDuration, formatShortDate } from "@/lib/booking";
import { buildPhoneHref } from "@/lib/format";
import { formatLocalDateTime } from "@/lib/tz";
import { cn } from "@/lib/cn";
import { Price } from "@/components/price";
import { Field } from "@/components/admin/field";
import { BookingStatusBadge } from "@/components/admin/booking-status";
import {
  rescheduleBookingAction,
  setBookingOutcomeAction,
} from "@/app/app/[tenant]/booking-actions";

const EVENT_LABELS: Record<string, string> = {
  created: "Booked",
  rescheduled: "Rescheduled",
  cancelled: "Cancelled",
  completed: "Completed",
  no_show: "Marked no-show",
  confirmed: "Confirmed",
};

const ACTOR_LABELS: Record<string, string> = {
  business: "Team",
  customer: "Customer",
  system: "System",
};

interface AdminBookingDrawerProps {
  booking: AdminBooking;
  slug: string;
  timezone: string;
  todayISO: string;
  staff: AdminBookingStaffOption[];
  onClose: () => void;
}

export function AdminBookingDrawer({
  booking,
  slug,
  timezone,
  todayISO,
  staff,
  onClose,
}: AdminBookingDrawerProps) {
  const router = useRouter();
  const currency = booking.currency;
  const isActive = booking.status === "confirmed" || booking.status === "pending_payment";

  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");

  const eligibleStaff = useMemo(
    () => staff.filter((member) => member.serviceIds.includes(booking.serviceId)),
    [staff, booking.serviceId],
  );
  const preferredRescheduleStaff = eligibleStaff.some(
    (member) => member.id === booking.staffId,
  )
    ? booking.staffId
    : (eligibleStaff[0]?.id ?? "");

  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [rescheduleDate, setRescheduleDate] = useState(() =>
    localDateISO(booking.startAt, timezone),
  );
  const [rescheduleStaffId, setRescheduleStaffId] = useState(preferredRescheduleStaff);
  const [rescheduleSlot, setRescheduleSlot] = useState<string | null>(null);
  const [rescheduleReason, setRescheduleReason] = useState("");
  const [slotState, setSlotState] = useState<SlotLoadState | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const activeStaffId = eligibleStaff.some((member) => member.id === rescheduleStaffId)
    ? rescheduleStaffId
    : (eligibleStaff[0]?.id ?? "");

  const addonIds = useMemo(
    () =>
      booking.addons
        .map((addon) => addon.id)
        .filter((id): id is string => typeof id === "string"),
    [booking.addons],
  );
  const addonKey = useMemo(() => [...addonIds].sort().join(","), [addonIds]);
  const slotKey = `${rescheduleDate}|${activeStaffId}|${addonKey}`;

  useEffect(() => {
    if (!rescheduleOpen || !rescheduleDate || !activeStaffId) return;
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch(
          availabilityUrl({
            slug,
            serviceId: booking.serviceId,
            addonIds,
            staffId: activeStaffId,
            from: rescheduleDate,
            to: rescheduleDate,
          }),
          { signal: controller.signal, cache: "no-store" },
        );
        const payload: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(
            availabilityErrorMessage(payload) ?? "Times could not be loaded.",
          );
        }
        const parsed = parseAvailabilityResponse(payload);
        if (!parsed) throw new Error("Times could not be loaded.");
        const slots =
          parsed.days.find((day) => day.date === rescheduleDate)?.slots ?? [];
        setSlotState({ key: slotKey, slots, error: null });
      } catch (loadError) {
        if (controller.signal.aborted) return;
        setSlotState({
          key: slotKey,
          slots: [],
          error:
            loadError instanceof Error && loadError.message
              ? loadError.message
              : "Times could not be loaded.",
        });
      }
    }

    void load();
    return () => controller.abort();
  }, [
    rescheduleOpen,
    rescheduleDate,
    activeStaffId,
    slotKey,
    reloadTick,
    slug,
    booking.serviceId,
    addonIds,
  ]);

  const currentSlotState = slotState?.key === slotKey ? slotState : null;
  const slotsLoading =
    rescheduleOpen && activeStaffId !== "" && currentSlotState === null;
  const slots = currentSlotState?.slots ?? [];
  const selectedSlot =
    slots.find((slot) => slot.startAt === rescheduleSlot) ?? null;

  async function runOutcome(status: string, reason = "") {
    setPending(status);
    setError(null);
    const formData = new FormData();
    formData.set("slug", slug);
    formData.set("bookingId", booking.id);
    formData.set("status", status);
    formData.set("reason", reason);
    const result = await setBookingOutcomeAction(null, formData);
    if (result?.error) {
      setPending(null);
      setError(result.error);
      return;
    }
    onClose();
    router.refresh();
  }

  async function runReschedule() {
    if (!selectedSlot || !activeStaffId) return;
    setPending("reschedule");
    setError(null);
    const formData = new FormData();
    formData.set("slug", slug);
    formData.set("bookingId", booking.id);
    formData.set("startAt", selectedSlot.startAt);
    formData.set("staffId", activeStaffId);
    formData.set("reason", rescheduleReason.trim());
    const result = await rescheduleBookingAction(null, formData);
    if (result?.error) {
      setPending(null);
      setError(result.error);
      if (result.code && result.code !== "FORBIDDEN" && result.code !== "INTERNAL") {
        setRescheduleSlot(null);
        setSlotState(null);
        setReloadTick((tick) => tick + 1);
      }
      return;
    }
    onClose();
    router.refresh();
  }

  const busy = pending !== null;

  return (
    <Drawer.Root
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      shouldScaleBackground={false}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[2px]" />
        <Drawer.Content className="drawer-content hide-scrollbar">
          <Drawer.Handle className="mx-auto mb-2 mt-3 h-1.5 w-10 rounded-full bg-line-strong" />
          <div className="px-5 pb-[calc(28px+env(safe-area-inset-bottom))]">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="eyebrow">
                  {booking.source === "admin" ? "Added by you" : "Online booking"}
                </p>
                <Drawer.Title className="mt-1 text-[20px] font-semibold leading-[1.15] tracking-[-0.03em]">
                  {booking.serviceName}
                </Drawer.Title>
                <Drawer.Description className="tabular mt-1 text-[13px] leading-snug text-muted">
                  {localDateTimeRangeLabel(booking.startAt, booking.endAt, timezone)}
                </Drawer.Description>
              </div>
              <BookingStatusBadge status={booking.status} className="mt-1 px-2.5 py-1" />
            </div>

            <section className="mt-4 rounded-[18px] bg-panel p-4">
              <p className="text-[15px] font-semibold tracking-[-0.01em]">
                {booking.customerName}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <a
                  href={buildPhoneHref(booking.customerPhone)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-[12.5px] font-medium text-ink"
                >
                  <Phone className="size-3.5 text-muted" strokeWidth={1.9} />
                  <span className="tabular">{booking.customerPhone}</span>
                </a>
                {booking.customerEmail ? (
                  <a
                    href={`mailto:${booking.customerEmail}`}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-[12.5px] font-medium text-ink"
                  >
                    <span className="truncate">{booking.customerEmail}</span>
                  </a>
                ) : null}
              </div>
              {booking.customerNotes ? (
                <div className="mt-3 border-t border-line pt-3">
                  <p className="field-label">Customer notes</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-ink">
                    {booking.customerNotes}
                  </p>
                </div>
              ) : null}
              {booking.internalNotes ? (
                <div className="mt-3 border-t border-line pt-3">
                  <p className="field-label">Internal notes</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-ink">
                    {booking.internalNotes}
                  </p>
                </div>
              ) : null}
            </section>

            <section className="mt-3 rounded-[18px] border border-line bg-surface p-4">
              <ul className="space-y-2">
                <li className="flex items-center justify-between gap-3 text-[13px]">
                  <span className="text-muted">Service</span>
                  <span className="text-right font-medium">{booking.serviceName}</span>
                </li>
                <li className="flex items-center justify-between gap-3 text-[13px]">
                  <span className="text-muted">Team member</span>
                  <span className="text-right font-medium">{booking.staffName}</span>
                </li>
                <li className="flex items-center justify-between gap-3 text-[13px]">
                  <span className="text-muted">Time</span>
                  <span className="tabular text-right font-medium">
                    {localTimeLabel(booking.startAt, timezone)} –{" "}
                    {localTimeLabel(booking.endAt, timezone)} ·{" "}
                    {formatDuration(booking.durationMin)}
                  </span>
                </li>
                {booking.addons.length > 0 ? (
                  <li className="border-t border-line pt-2">
                    <p className="text-[12px] text-muted">Add-ons</p>
                    <ul className="mt-1 space-y-1">
                      {booking.addons.map((addon, index) => (
                        <li
                          key={`${addon.name}-${index}`}
                          className="flex items-center justify-between gap-3 text-[13px]"
                        >
                          <span>{addon.name}</span>
                          <span className="tabular text-muted">
                            <Price cents={addon.priceCents} currency={currency} />
                          </span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ) : null}
              </ul>
              <div className="mt-3 space-y-1.5 border-t border-line pt-3">
                <div className="flex items-center justify-between text-[12.5px] text-muted">
                  <span>Subtotal</span>
                  <span className="tabular"><Price cents={booking.subtotalCents} currency={currency} /></span>
                </div>
                {booking.discountCents > 0 ? (
                  <div className="flex items-center justify-between text-[12.5px] text-muted">
                    <span>Discount</span>
                    <span className="tabular">
                      −<Price cents={booking.discountCents} currency={currency} />
                    </span>
                  </div>
                ) : null}
                {booking.taxCents > 0 ? (
                  <div className="flex items-center justify-between text-[12.5px] text-muted">
                    <span>Tax</span>
                    <span className="tabular"><Price cents={booking.taxCents} currency={currency} /></span>
                  </div>
                ) : null}
                <div className="flex items-center justify-between pt-1 text-[14.5px] font-semibold">
                  <span>Total</span>
                  <span className="tabular"><Price cents={booking.totalCents} currency={currency} /></span>
                </div>
              </div>
            </section>

            {booking.status === "cancelled" ? (
              <section className="mt-3 rounded-[18px] border border-danger/25 bg-danger/8 px-4 py-3">
                <p className="text-[13px] font-semibold text-danger">
                  Cancelled
                  {booking.cancelledAt
                    ? ` · ${formatLocalDateTime(booking.cancelledAt, timezone)}`
                    : ""}
                </p>
                {booking.cancellationReason ? (
                  <p className="mt-1 text-[12.5px] leading-relaxed text-ink">
                    {booking.cancellationReason}
                  </p>
                ) : null}
              </section>
            ) : null}

            {booking.events.length > 0 ? (
              <section className="mt-4">
                <h3 className="px-1 text-[13px] font-semibold tracking-[-0.01em]">
                  Activity
                </h3>
                <ol className="mt-2 space-y-2 px-1">
                  {booking.events.map((event) => (
                    <li key={event.id} className="flex gap-2.5">
                      <span className="mt-1.5 size-1.5 flex-none rounded-full bg-line-strong" />
                      <div className="min-w-0 flex-1">
                        <p className="text-[12.5px] font-medium leading-snug">
                          {EVENT_LABELS[event.eventType] ?? event.eventType}
                          <span className="font-normal text-muted">
                            {" "}
                            · {ACTOR_LABELS[event.actor] ?? event.actor}
                          </span>
                        </p>
                        <p className="tabular text-[11.5px] text-muted">
                          {formatLocalDateTime(event.createdAt, timezone)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}

            {error ? (
              <p
                role="alert"
                className="mt-4 rounded-[14px] border border-danger/25 bg-danger/8 px-3.5 py-2.5 text-[13px] leading-snug text-danger"
              >
                {error}
              </p>
            ) : null}

            {isActive ? (
              <>
                <section className="mt-4 rounded-[20px] border border-line bg-surface p-4">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="flex items-center gap-2 text-[14px] font-semibold tracking-[-0.01em]">
                      <CalendarClock className="size-4 text-muted" strokeWidth={1.9} />
                      Reschedule
                    </h3>
                    <button
                      type="button"
                      className="rounded-full px-2.5 py-1 text-[12px] font-semibold text-accent"
                      onClick={() => setRescheduleOpen((open) => !open)}
                    >
                      {rescheduleOpen ? "Close" : "Change time"}
                    </button>
                  </div>

                  {rescheduleOpen ? (
                    <>
                      <div className="mt-3 grid grid-cols-2 gap-2.5">
                        <Field label="Date" className="bg-panel">
                          <input
                            type="date"
                            min={todayISO}
                            value={rescheduleDate}
                            onChange={(event) => {
                              setRescheduleDate(event.target.value);
                              setRescheduleSlot(null);
                            }}
                          />
                        </Field>
                        <Field label="Team member" className="bg-panel">
                          <select
                            value={activeStaffId}
                            onChange={(event) => {
                              setRescheduleStaffId(event.target.value);
                              setRescheduleSlot(null);
                            }}
                          >
                            {eligibleStaff.map((member) => (
                              <option key={member.id} value={member.id}>
                                {member.displayName}
                              </option>
                            ))}
                          </select>
                        </Field>
                      </div>

                      <div className="mt-3">
                        {eligibleStaff.length === 0 ? (
                          <p className="text-[12.5px] leading-relaxed text-muted">
                            No active team member is assigned to this service.
                          </p>
                        ) : slotsLoading ? (
                          <div className="grid grid-cols-4 gap-1.5">
                            {Array.from({ length: 8 }).map((_, index) => (
                              <span
                                key={index}
                                className="h-9 animate-pulse-soft rounded-full bg-panel"
                              />
                            ))}
                          </div>
                        ) : currentSlotState?.error ? (
                          <p className="rounded-[14px] bg-panel px-3 py-2.5 text-[12.5px] leading-relaxed text-muted">
                            {currentSlotState.error}
                          </p>
                        ) : slots.length === 0 ? (
                          <p className="rounded-[14px] bg-panel px-3 py-2.5 text-[12.5px] leading-relaxed text-muted">
                            No open times on {formatShortDate(rescheduleDate)}.
                          </p>
                        ) : (
                          <div className="grid grid-cols-4 gap-1.5">
                            {slots.map((slot) => {
                              const selected = selectedSlot?.startAt === slot.startAt;
                              return (
                                <button
                                  key={slot.startAt}
                                  type="button"
                                  aria-pressed={selected}
                                  onClick={() => setRescheduleSlot(slot.startAt)}
                                  className={cn(
                                    "tabular h-9 rounded-full border px-1 text-[11.5px] font-medium transition-colors",
                                    selected
                                      ? "border-active bg-active text-active-ink"
                                      : "border-line bg-panel text-ink",
                                  )}
                                >
                                  {slot.label}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <div className="mt-3">
                        <Field label="Reason · optional" className="bg-panel">
                          <input
                            type="text"
                            value={rescheduleReason}
                            onChange={(event) => setRescheduleReason(event.target.value)}
                            placeholder="Requested by customer"
                          />
                        </Field>
                      </div>

                      <button
                        type="button"
                        disabled={busy || !selectedSlot}
                        onClick={() => void runReschedule()}
                        className="btn btn-primary mt-3 h-11 min-h-0 w-full text-[13px]"
                      >
                        {pending === "reschedule" ? (
                          <>
                            <span className="spinner" />
                            Moving booking…
                          </>
                        ) : selectedSlot ? (
                          `Move to ${formatShortDate(rescheduleDate)} · ${selectedSlot.label}`
                        ) : (
                          "Pick a new time"
                        )}
                      </button>
                    </>
                  ) : null}
                </section>

                <section className="mt-3 rounded-[20px] border border-line bg-surface p-4">
                  <h3 className="flex items-center gap-2 text-[14px] font-semibold tracking-[-0.01em]">
                    <Clock3 className="size-4 text-muted" strokeWidth={1.9} />
                    Outcome
                  </h3>
                  <div className="mt-3 grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runOutcome("completed")}
                      className="btn btn-secondary h-11 min-h-0 px-3 text-[12.5px]"
                    >
                      {pending === "completed" ? (
                        <span className="spinner" />
                      ) : (
                        <Check className="size-4" strokeWidth={2} />
                      )}
                      Completed
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runOutcome("no_show")}
                      className="btn btn-secondary h-11 min-h-0 px-3 text-[12.5px]"
                    >
                      {pending === "no_show" ? (
                        <span className="spinner" />
                      ) : (
                        <UserX className="size-4" strokeWidth={2} />
                      )}
                      No-show
                    </button>
                  </div>
                  {booking.status === "pending_payment" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runOutcome("confirmed")}
                      className="btn btn-primary mt-2.5 h-11 min-h-0 w-full text-[12.5px]"
                    >
                      {pending === "confirmed" ? <span className="spinner" /> : null}
                      Mark as paid & confirmed
                    </button>
                  ) : null}

                  <div className="mt-3 border-t border-line pt-3">
                    {cancelOpen ? (
                      <div className="space-y-2.5">
                        <Field label="Cancellation reason · optional" className="bg-panel">
                          <input
                            type="text"
                            value={cancelReason}
                            onChange={(event) => setCancelReason(event.target.value)}
                            placeholder="Why is this being cancelled?"
                          />
                        </Field>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setCancelOpen(false);
                              setCancelReason("");
                            }}
                            className="btn btn-secondary h-11 min-h-0 flex-1 px-3 text-[12.5px]"
                          >
                            Keep booking
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void runOutcome("cancelled", cancelReason.trim())}
                            className="btn h-11 min-h-0 flex-1 bg-danger px-3 text-[12.5px] text-[#f6f4ef]"
                          >
                            {pending === "cancelled" ? (
                              <span className="spinner" />
                            ) : (
                              <X className="size-4" strokeWidth={2} />
                            )}
                            Cancel booking
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setCancelOpen(true)}
                        className="flex w-full items-center justify-center gap-2 rounded-full py-2 text-[13px] font-semibold text-danger"
                      >
                        <X className="size-4" strokeWidth={2} />
                        Cancel booking
                      </button>
                    )}
                  </div>
                </section>
              </>
            ) : null}

            <button
              type="button"
              onClick={onClose}
              className="btn btn-secondary mt-4 h-12 min-h-0 w-full text-[13.5px]"
            >
              Close
            </button>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
