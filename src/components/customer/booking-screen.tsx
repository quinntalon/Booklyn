"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Users,
  X,
} from "lucide-react";
import { Drawer } from "vaul";
import {
  addDaysISO,
  diffDaysISO,
  formatDuration,
  formatFullDate,
  formatShortDate,
  formatTimeLabel,
  getBookingTotals,
  getCalendarMonthCells,
  getDayInfo,
  getSelectedAddons,
  isValidPhone,
  minISO,
  minutesToTime24,
  parseCreateBookingResponse,
  saveBooking,
  saveContact,
  type StoredBooking,
} from "@/lib/booking";
import { buildMapsUrl, buildPhoneHref } from "@/lib/format";
import { Price } from "@/components/price";
import {
  describeClosedDays,
  firstOpenDate,
  isOpenOnDate,
  type WeeklyHours,
} from "@/lib/hours";
import {
  BOOKING_STRIP_DAYS,
  type AvailabilityResponse,
  type AvailabilitySlot,
  type Storefront,
} from "@/lib/storefront-types";
import { notifyStoreChange, useStoredContact } from "@/lib/client-store";
import { cn } from "@/lib/cn";
import { ThemeToggle } from "@/components/theme-toggle";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface BookingScreenProps {
  storefront: Storefront;
  initialServiceId: string | null;
  initialAddonIds: string[];
  initialAvailability: AvailabilityResponse | null;
}

interface AvailabilityState {
  key: string;
  days: Record<string, AvailabilitySlot[]>;
}

function buildAvailabilityKey(
  serviceId: string,
  addonIds: string[],
  staffId: string | null,
  from: string,
  to: string,
): string {
  return `${serviceId}|${[...addonIds].sort().join(",")}|${staffId ?? ""}|${from}|${to}`;
}

function availabilityUrl(
  slug: string,
  serviceId: string,
  addonIds: string[],
  staffId: string | null,
  from: string,
  to: string,
): string {
  const params = new URLSearchParams({ slug, service: serviceId, from, to });
  if (addonIds.length > 0) {
    params.set("addons", [...addonIds].sort().join(","));
  }
  if (staffId) params.set("staff", staffId);
  return `/api/availability?${params.toString()}`;
}

function toDayMap(response: AvailabilityResponse): Record<string, AvailabilitySlot[]> {
  const map: Record<string, AvailabilitySlot[]> = {};
  for (const day of response.days) map[day.date] = day.slots;
  return map;
}

function parseAvailabilityResponse(payload: unknown): AvailabilityResponse | null {
  if (
    typeof payload !== "object" ||
    payload === null ||
    !Array.isArray((payload as AvailabilityResponse).days)
  ) {
    return null;
  }
  return payload as AvailabilityResponse;
}

function getErrorMessage(payload: unknown): string | null {
  if (
    typeof payload === "object" &&
    payload !== null &&
    typeof (payload as { message?: unknown }).message === "string"
  ) {
    return (payload as { message: string }).message;
  }
  return null;
}

function getErrorCode(payload: unknown): string | null {
  if (
    typeof payload === "object" &&
    payload !== null &&
    typeof (payload as { error?: unknown }).error === "string"
  ) {
    return (payload as { error: string }).error;
  }
  return null;
}

export function BookingScreen({
  storefront,
  initialServiceId,
  initialAddonIds,
  initialAvailability,
}: BookingScreenProps) {
  const { tenant, services, staff, hours, todayISO } = storefront;
  const router = useRouter();
  const currency = tenant.currency;
  const maxDateISO = addDaysISO(todayISO, tenant.maxAdvanceDays);
  const initialStripStart = minISO(
    firstOpenDate(hours, todayISO),
    maxDateISO,
  );
  const initialStripEnd = minISO(
    addDaysISO(initialStripStart, BOOKING_STRIP_DAYS - 1),
    maxDateISO,
  );

  const initialService = useMemo(() => {
    const match = services.find((item) => item.id === initialServiceId);
    return match ?? services[0];
  }, [services, initialServiceId]);
  const initialAddons = useMemo(
    () =>
      initialAddonIds.filter((id) =>
        initialService.addons.some((addon) => addon.id === id),
      ),
    [initialAddonIds, initialService],
  );

  const [serviceId, setServiceId] = useState(() => initialService.id);
  const [addonIds, setAddonIds] = useState<string[]>(() => initialAddons);
  const [selectedDate, setSelectedDate] = useState(initialStripStart);
  const [stripStart, setStripStart] = useState(initialStripStart);
  const [selectedTime, setSelectedTime] = useState<string | null>(null);
  const [staffId, setStaffId] = useState<string | null>(null);
  const [monthOpen, setMonthOpen] = useState(false);
  const [addonsOpen, setAddonsOpen] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);

  const [availability, setAvailability] = useState<AvailabilityState | null>(
    () => {
      if (!initialAvailability) return null;
      const key = buildAvailabilityKey(
        initialService.id,
        initialAddons,
        null,
        initialStripStart,
        initialStripEnd,
      );
      return { key, days: toDayMap(initialAvailability) };
    },
  );
  const [availabilityError, setAvailabilityError] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [nextAvailable, setNextAvailable] = useState<{
    key: string;
    iso: string;
  } | null>(null);

  // Fields fall back to the saved contact until the guest edits them.
  const storedContact = useStoredContact();
  const [nameInput, setNameInput] = useState<string | null>(null);
  const [phoneInput, setPhoneInput] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submitRequestKeyRef = useRef<string | null>(null);

  const name = nameInput ?? storedContact.name;
  const phone = phoneInput ?? storedContact.phone;
  const email = emailInput ?? storedContact.email;

  const service =
    services.find((item) => item.id === serviceId) ?? services[0];
  const selectedAddons = getSelectedAddons(service, addonIds);
  const totals = getBookingTotals(service, selectedAddons);

  const sortedAddonIds = useMemo(
    () => [...addonIds].sort(),
    [addonIds],
  );

  const eligibleStaff = staff.filter((member) =>
    member.serviceIds.includes(service.id),
  );
  const activeStaffId =
    staffId && eligibleStaff.some((member) => member.id === staffId)
      ? staffId
      : null;
  const selectedStaff =
    eligibleStaff.find((member) => member.id === activeStaffId) ?? null;
  const staffLabel = selectedStaff ? selectedStaff.name : "First available";

  const stripEnd = minISO(
    addDaysISO(stripStart, BOOKING_STRIP_DAYS - 1),
    maxDateISO,
  );
  const requestKey = buildAvailabilityKey(
    service.id,
    sortedAddonIds,
    activeStaffId,
    stripStart,
    stripEnd,
  );
  const days = availability?.key === requestKey ? availability.days : null;
  const loadError =
    availabilityError?.key === requestKey ? availabilityError : null;
  const availabilityLoading = days === null && loadError === null;
  const slots = days?.[selectedDate] ?? [];
  const hasSelectedSlots = slots.length > 0;

  const effectiveTime =
    selectedTime && slots.some((slot) => slot.time24 === selectedTime)
      ? selectedTime
      : null;
  const selectedSlot =
    slots.find((slot) => slot.time24 === effectiveTime) ?? null;

  const timeRangeLabel = selectedSlot
    ? `${formatTimeLabel(selectedSlot.time24)} – ${formatTimeLabel(
        minutesToTime24(selectedSlot.startMin + totals.durationMin),
      )}`
    : null;

  const timeGroups: { label: string; slots: AvailabilitySlot[] }[] = [];
  for (const slot of slots) {
    const label = timePeriodLabel(slot.time24);
    const group = timeGroups.find((entry) => entry.label === label);
    if (group) group.slots.push(slot);
    else timeGroups.push({ label, slots: [slot] });
  }

  const nextSearchKey = days ? `${requestKey}|${selectedDate}` : null;
  const nextAvailableISO =
    nextAvailable &&
    nextAvailable.key === nextSearchKey &&
    nextAvailable.iso
      ? nextAvailable.iso
      : null;

  useEffect(() => {
    if (availability?.key === requestKey) return;
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch(
          availabilityUrl(
            tenant.slug,
            service.id,
            sortedAddonIds,
            activeStaffId,
            stripStart,
            stripEnd,
          ),
          { signal: controller.signal, cache: "no-store" },
        );
        const payload: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(
            getErrorMessage(payload) ??
              "Availability is unavailable right now.",
          );
        }
        const parsed = parseAvailabilityResponse(payload);
        if (!parsed) throw new Error("Availability is unavailable right now.");
        setAvailability({ key: requestKey, days: toDayMap(parsed) });
        setAvailabilityError(null);
      } catch (error) {
        if (controller.signal.aborted) return;
        setAvailabilityError({
          key: requestKey,
          message:
            error instanceof Error && error.message
              ? error.message
              : "Availability is unavailable right now.",
        });
      }
    }

    void load();
    return () => controller.abort();
  }, [
    requestKey,
    reloadTick,
    availability,
    tenant.slug,
    service.id,
    sortedAddonIds,
    activeStaffId,
    stripStart,
    stripEnd,
  ]);

  useEffect(() => {
    if (!days || hasSelectedSlots) return;
    const searchFrom = addDaysISO(selectedDate, 1);
    if (diffDaysISO(searchFrom, maxDateISO) > 0) return;
    const searchTo = minISO(addDaysISO(selectedDate, 14), maxDateISO);
    const key = `${requestKey}|${selectedDate}`;
    const controller = new AbortController();

    async function findNext() {
      try {
        const response = await fetch(
          availabilityUrl(
            tenant.slug,
            service.id,
            sortedAddonIds,
            activeStaffId,
            searchFrom,
            searchTo,
          ),
          { signal: controller.signal, cache: "no-store" },
        );
        if (!response.ok) return;
        const parsed = parseAvailabilityResponse(
          await response.json().catch(() => null),
        );
        if (!parsed) return;
        const found =
          parsed.days.find((day) => day.slots.length > 0)?.date ?? "";
        setNextAvailable({ key, iso: found });
      } catch {
        // The next-available hint is best-effort; ignore failures.
      }
    }

    void findNext();
    return () => controller.abort();
  }, [
    days,
    hasSelectedSlots,
    selectedDate,
    requestKey,
    reloadTick,
    tenant.slug,
    service.id,
    sortedAddonIds,
    activeStaffId,
    maxDateISO,
  ]);

  const stripDays = Array.from(
    {
      length: Math.min(
        BOOKING_STRIP_DAYS,
        diffDaysISO(maxDateISO, stripStart) + 1,
      ),
    },
    (_, index) => addDaysISO(stripStart, index),
  );
  const selectedDay = getDayInfo(selectedDate);

  const trimmedName = name.trim();
  const trimmedPhone = phone.trim();
  const trimmedEmail = email.trim();
  const emailValid =
    trimmedEmail.length === 0 || EMAIL_PATTERN.test(trimmedEmail);

  const nameError =
    submitAttempted && trimmedName.length === 0
      ? "Tell us who the booking is for."
      : null;
  const phoneError = submitAttempted
    ? trimmedPhone.length === 0
      ? "We need a phone number in case plans change."
      : !isValidPhone(trimmedPhone)
        ? "Enter a valid phone number."
        : null
    : null;
  const emailError = submitAttempted
    ? tenant.requireEmail && trimmedEmail.length === 0
      ? "We need an email to confirm your booking."
      : !emailValid
        ? "That email doesn't look right."
        : null
    : null;
  const timeError =
    submitAttempted && !effectiveTime
      ? "Pick a time that works for you."
      : null;

  function resetTimeSelection() {
    setSelectedTime(null);
    setSubmitError(null);
  }

  function selectService(nextId: string) {
    if (nextId === serviceId) return;
    const nextService = services.find((item) => item.id === nextId);
    if (!nextService) return;
    setServiceId(nextId);
    setAddonIds((current) =>
      current.filter((id) => nextService.addons.some((addon) => addon.id === id)),
    );
    const staffStillEligible =
      staffId !== null &&
      staff.some(
        (member) =>
          member.id === staffId && member.serviceIds.includes(nextId),
      );
    if (!staffStillEligible) setStaffId(null);
    setAddonsOpen(false);
    resetTimeSelection();
  }

  function toggleAddon(addonId: string) {
    setAddonIds((current) =>
      current.includes(addonId)
        ? current.filter((id) => id !== addonId)
        : [...current, addonId],
    );
    resetTimeSelection();
  }

  function selectStaff(nextStaffId: string | null) {
    setStaffId(nextStaffId);
    resetTimeSelection();
  }

  function selectDate(iso: string) {
    const offset = diffDaysISO(iso, todayISO);
    if (offset < 0 || offset > tenant.maxAdvanceDays) return;
    setSelectedDate(iso);
    if (!stripDays.includes(iso)) setStripStart(iso);
    resetTimeSelection();
  }

  function pickFromCalendar(iso: string) {
    selectDate(iso);
    setMonthOpen(false);
  }

  function retryAvailability() {
    setAvailabilityError(null);
    setReloadTick((tick) => tick + 1);
  }

  async function refreshSelectedDay() {
    try {
      const response = await fetch(
        availabilityUrl(
          tenant.slug,
          service.id,
          sortedAddonIds,
          activeStaffId,
          selectedDate,
          selectedDate,
        ),
        { cache: "no-store" },
      );
      if (!response.ok) return;
      const parsed = parseAvailabilityResponse(
        await response.json().catch(() => null),
      );
      if (!parsed) return;
      const freshSlots =
        parsed.days.find((day) => day.date === selectedDate)?.slots ?? [];
      setAvailability((current) => {
        if (!current || current.key !== requestKey) return current;
        return {
          key: requestKey,
          days: { ...current.days, [selectedDate]: freshSlots },
        };
      });
    } catch {
      // A stale list is still caught by the server when the booking is submitted.
    }
  }

  function openTimePicker() {
    setSubmitError(null);
    setTimeOpen(true);
    void refreshSelectedDay();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitAttempted(true);
    setSubmitError(null);

    if (
      trimmedName.length === 0 ||
      !isValidPhone(trimmedPhone) ||
      (tenant.requireEmail && trimmedEmail.length === 0) ||
      !emailValid ||
      !effectiveTime ||
      !selectedSlot
    ) {
      return;
    }

    setSubmitting(true);
    try {
      const submitKey = (submitRequestKeyRef.current ??=
        crypto.randomUUID());
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: tenant.slug,
          serviceId: service.id,
          addonIds: sortedAddonIds,
          staffId: activeStaffId,
          startAt: selectedSlot.startAt,
          name: trimmedName,
          phone: trimmedPhone,
          email: trimmedEmail,
          notes: notes.trim(),
          requestKey: submitKey,
        }),
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const code = getErrorCode(payload);
        const message = getErrorMessage(payload);
        if (code === "SLOT_UNAVAILABLE") {
          submitRequestKeyRef.current = null;
          setSelectedTime(null);
          setSubmitError(
            message ?? "That time was just taken. Pick another time.",
          );
          void refreshSelectedDay();
          return;
        }
        if (
          code === "TENANT_UNAVAILABLE" ||
          code === "SERVICE_UNAVAILABLE" ||
          code === "STAFF_UNAVAILABLE"
        ) {
          setReloadTick((tick) => tick + 1);
        }
        submitRequestKeyRef.current = code === "INTERNAL" ? submitKey : null;
        setSubmitError(
          message ?? "Couldn't confirm your booking. Please try again.",
        );
        return;
      }
      const summary = parseCreateBookingResponse(payload);
      if (!summary) {
        submitRequestKeyRef.current = submitKey;
        setSubmitError("Couldn't confirm your booking. Please try again.");
        return;
      }
      submitRequestKeyRef.current = null;
      const booking: StoredBooking = {
        token: summary.manageToken,
        status: summary.status,
        tenantSlug: summary.tenantSlug,
        tenantName: summary.tenantName,
        tenantAddress: summary.tenantAddress,
        tenantCity: summary.tenantCity,
        tenantPhone: summary.tenantPhone,
        tenantPhoneHref: buildPhoneHref(summary.tenantPhone),
        tenantMapsUrl: buildMapsUrl(
          summary.tenantAddress,
          summary.tenantCity,
        ),
        currency: summary.currency,
        serviceId: summary.serviceId,
        serviceName: summary.serviceName,
        serviceDurationMin: summary.serviceDurationMin,
        addons: summary.addons.map((addon) => ({
          id: addon.id ?? addon.name,
          name: addon.name,
          durationMin: addon.durationMin,
          priceCents: addon.priceCents,
        })),
        dateISO: summary.dateISO,
        time24: summary.time24,
        timeLabel: formatTimeLabel(summary.time24),
        totalDurationMin: summary.durationMin,
        totalCents: summary.totalCents,
        customerName: summary.customerName,
        customerPhone: summary.customerPhone,
        customerEmail: summary.customerEmail,
        notes: summary.notes,
        staffId: summary.staffId,
        staffLabel: summary.staffName ?? staffLabel,
        createdAt: summary.createdAt,
      };

      saveContact({
        name: trimmedName,
        phone: trimmedPhone,
        email: trimmedEmail,
      });
      saveBooking(booking);
      notifyStoreChange();
      router.push(`/booking/${summary.manageToken}`);
    } catch {
      setSubmitError(
        "Couldn't reach the studio. Check your connection and try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const addonSummary =
    selectedAddons.length > 0
      ? ` + ${selectedAddons.length} add-on${selectedAddons.length > 1 ? "s" : ""}`
      : "";
  const ctaLabel = effectiveTime
    ? `Book ${selectedDay.weekdayShort} ${selectedDay.dayNum}, ${formatTimeLabel(effectiveTime)}`
    : `Book ${selectedDay.weekdayShort} ${selectedDay.dayNum}`;
  const headerSubtitle = [tenant.name, tenant.addressLine]
    .filter(Boolean)
    .join(", ");

  return (
    <main className="animate-screen px-4 pb-8 pt-[calc(14px+env(safe-area-inset-top))]">
      <div className="surface-card p-4 shadow-[var(--shadow-card)]">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[18px] font-semibold leading-tight tracking-[-0.025em]">
              Book an appointment
            </h1>
            <p className="mt-1 truncate text-[11.5px] text-muted">
              {headerSubtitle}
            </p>
          </div>
          <div className="flex flex-none items-center gap-1.5">
            <ThemeToggle className="size-9 border-0 bg-panel" />
            <Link
              href={`/${tenant.slug}`}
              aria-label={`Back to ${tenant.name}`}
              className="pressable grid size-9 place-items-center rounded-full bg-panel text-muted transition-colors hover:text-ink"
            >
              <X className="size-4" strokeWidth={2.2} />
            </Link>
          </div>
        </header>

        <section className="mt-3.5 rounded-[18px] bg-panel p-3.5">
          <h2 className="text-[11.5px] font-medium text-muted">Service</h2>
          <div className="mt-2.5 space-y-3">
            {services.map((item) => {
              const selected = item.id === service.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectService(item.id)}
                  aria-pressed={selected}
                  className="pressable flex w-full items-center gap-2.5 text-left"
                >
                  <span
                    className={cn(
                      "grid size-[18px] flex-none place-items-center rounded-full border-[1.5px] transition-colors",
                      selected ? "border-active" : "border-line-strong",
                    )}
                  >
                    {selected ? (
                      <span className="size-2 rounded-full bg-active" />
                    ) : null}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[14px] font-medium tracking-[-0.01em]">
                    {item.name}
                  </span>
                  <span className="tabular flex-none text-[11px] text-muted">
                    {formatDuration(item.durationMin)} ·{" "}
                    <Price cents={item.priceCents} currency={currency} />
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {service.addons.length > 0 ? (
          <section className="mt-3 rounded-[18px] bg-panel p-3.5">
            <button
              type="button"
              onClick={() => setAddonsOpen((open) => !open)}
              aria-expanded={addonsOpen}
              aria-controls={`addons-${service.id}`}
              className="pressable flex w-full items-center justify-between gap-3 text-left"
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="text-[11.5px] font-medium text-muted">
                    Add-ons
                  </span>
                  <span className="rounded-full bg-surface px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.08em] text-muted">
                    Optional
                  </span>
                </span>
                {!addonsOpen && selectedAddons.length > 0 ? (
                  <span className="mt-1 block truncate text-[12px] font-medium text-ink">
                    {selectedAddons.map((addon) => addon.name).join(", ")}
                  </span>
                ) : null}
              </span>
              <span className="flex flex-none items-center gap-1.5 text-[11.5px] font-medium text-muted">
                {selectedAddons.length > 0
                  ? `${selectedAddons.length} selected`
                  : null}
                <ChevronDown
                  className={cn(
                    "size-4 transition-transform duration-200",
                    addonsOpen && "rotate-180",
                  )}
                  strokeWidth={2}
                />
              </span>
            </button>
            {addonsOpen ? (
              <div
                id={`addons-${service.id}`}
                className="mt-3 space-y-2.5 border-t border-line pt-3"
              >
                {service.addons.map((addon) => {
                  const active = addonIds.includes(addon.id);
                  return (
                    <button
                      key={addon.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleAddon(addon.id)}
                      className="pressable flex w-full items-center gap-2.5 text-left"
                    >
                      <span
                        className={cn(
                          "grid size-[17px] flex-none place-items-center rounded-[5px] border transition-colors",
                          active
                            ? "border-active bg-active text-active-ink"
                            : "border-line-strong bg-surface text-transparent",
                        )}
                      >
                        <Check className="size-2.5" strokeWidth={3} />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[13px] font-medium">
                        {addon.name}
                      </span>
                      <span className="tabular flex-none text-[11px] text-muted">
                        {addon.durationMin > 0
                          ? `+${formatDuration(addon.durationMin)} · `
                          : ""}
                        +<Price cents={addon.priceCents} currency={currency} />
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </section>
        ) : null}

        <section className="mt-3 rounded-[18px] bg-panel p-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-[11.5px] font-medium text-muted">Day</h2>
            <button
              type="button"
              onClick={() => setMonthOpen(true)}
              className="pressable -mr-1 inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-1 text-[11px] font-medium text-ink"
            >
              <CalendarDays className="size-3" />
              More dates
            </button>
          </div>

          <div className="mt-2 grid grid-cols-4 gap-2">
            {stripDays.map((iso) => {
              const info = getDayInfo(iso);
              const open = isOpenOnDate(hours, iso);
              const active = iso === selectedDate;
              return (
                <button
                  key={iso}
                  type="button"
                  disabled={!open}
                  onClick={() => selectDate(iso)}
                  aria-pressed={active}
                  aria-label={
                    open
                      ? formatFullDate(iso)
                      : `${formatFullDate(iso)} — closed`
                  }
                  className={cn(
                    "flex flex-col items-center justify-center gap-1 rounded-[14px] py-2.5 transition-colors",
                    active
                      ? "bg-active text-active-ink"
                      : open
                        ? "pressable text-ink hover:bg-surface"
                        : "text-faint",
                  )}
                >
                  <span
                    className={cn(
                      "text-[11px] font-medium leading-none",
                      active ? "text-active-ink/80" : open ? "text-muted" : "",
                    )}
                  >
                    {info.weekdayShort}
                  </span>
                  <span className="tabular text-[16px] font-semibold leading-none">
                    {info.dayNum}
                  </span>
                  {!open ? (
                    <span className="text-[9px] font-medium leading-none">
                      Closed
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <h2 className="mt-4 text-[11.5px] font-medium text-muted">Time</h2>

          {loadError ? (
            <div className="mt-2 flex items-center justify-between gap-3 rounded-[14px] bg-surface px-3 py-2.5">
              <p className="text-[12px] leading-relaxed text-muted">
                {loadError.message}
              </p>
              <button
                type="button"
                onClick={retryAvailability}
                className="pressable inline-flex h-8 flex-none items-center gap-1.5 rounded-full bg-panel px-3 text-[11.5px] font-semibold text-ink"
              >
                <RefreshCw className="size-3.5" />
                Try again
              </button>
            </div>
          ) : availabilityLoading ? (
            <div
              className="mt-2 h-[60px] animate-pulse-soft rounded-[16px] bg-surface"
              aria-hidden="true"
            />
          ) : slots.length > 0 ? (
            <button
              type="button"
              onClick={openTimePicker}
              aria-haspopup="dialog"
              className={cn(
                "pressable mt-2 flex w-full items-center justify-between gap-3 rounded-[16px] px-3.5 py-3 text-left transition-colors",
                selectedSlot ? "bg-active text-active-ink" : "bg-surface text-ink",
              )}
            >
              <span className="min-w-0">
                <span
                  className={cn(
                    "tabular block truncate text-[13.5px] font-semibold tracking-[-0.01em]",
                    selectedSlot ? "text-active-ink" : "text-muted",
                  )}
                >
                  {selectedSlot ? timeRangeLabel : "Choose a time"}
                </span>
                <span
                  className={cn(
                    "mt-0.5 block text-[11px]",
                    selectedSlot ? "text-active-ink/70" : "text-muted",
                  )}
                >
                  {selectedSlot
                    ? `${formatDuration(totals.durationMin)} appointment`
                    : `${slots.length} time${slots.length === 1 ? "" : "s"} available`}
                </span>
              </span>
              <span
                className={cn(
                  "inline-flex flex-none items-center gap-0.5 text-[11.5px] font-semibold",
                  selectedSlot ? "text-active-ink" : "text-ink",
                )}
              >
                {selectedSlot ? "Change" : "Select"}
                <ChevronRight
                  className={cn(
                    "size-3.5",
                    selectedSlot ? "text-active-ink/70" : "text-muted",
                  )}
                  strokeWidth={2.2}
                />
              </span>
            </button>
          ) : (
            <div className="mt-2">
              <p className="text-[12px] leading-relaxed text-muted">
                {selectedStaff
                  ? `No times left for ${selectedStaff.name} on this day.`
                  : "No times left on this day with the current selection."}
              </p>
              {nextAvailableISO ? (
                <button
                  type="button"
                  onClick={() => selectDate(nextAvailableISO)}
                  className="pressable mt-2 inline-flex h-9 items-center gap-1.5 rounded-full bg-surface px-3 text-[11.5px] font-semibold text-ink"
                >
                  Next available · {formatShortDate(nextAvailableISO)}
                  <ArrowRight className="size-3.5" />
                </button>
              ) : null}
            </div>
          )}

          {timeError ? (
            <p className="mt-2 text-[12px] font-medium text-danger">{timeError}</p>
          ) : null}
        </section>

        {tenant.allowStaffSelection && eligibleStaff.length > 0 ? (
          <section className="mt-3 rounded-[18px] bg-panel p-3.5">
            <h2 className="text-[11.5px] font-medium text-muted">Team</h2>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => selectStaff(null)}
                aria-pressed={activeStaffId === null}
                className={cn(
                  "pressable inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-colors",
                  activeStaffId === null
                    ? "bg-active text-active-ink"
                    : "bg-surface text-ink",
                )}
              >
                <Users className="size-3.5" />
                Any available
              </button>
              {eligibleStaff.map((member) => {
                const active = activeStaffId === member.id;
                return (
                  <button
                    key={member.id}
                    type="button"
                    onClick={() => selectStaff(member.id)}
                    aria-pressed={active}
                    className={cn(
                      "pressable inline-flex h-9 items-center gap-2 rounded-full py-1 pl-1 pr-3 text-[12px] font-medium transition-colors",
                      active
                        ? "bg-active text-active-ink"
                        : "bg-surface text-ink",
                    )}
                  >
                    {member.avatarUrl ? (
                      <Image
                        src={member.avatarUrl}
                        alt=""
                        width={28}
                        height={28}
                        sizes="28px"
                        className="size-7 rounded-full object-cover"
                      />
                    ) : (
                      <span className="grid size-7 place-items-center rounded-full bg-panel-strong text-[10px] font-semibold">
                        {member.name.trim().charAt(0).toUpperCase() || "A"}
                      </span>
                    )}
                    {member.name}
                  </button>
                );
              })}
            </div>
          </section>
        ) : null}

        <form
          id="booking-form"
          onSubmit={handleSubmit}
          noValidate
          className="mt-3 space-y-2.5"
        >
          <div className="grid grid-cols-2 gap-2.5">
            <label
              className="field-shell bg-panel"
              data-invalid={nameError ? "true" : undefined}
            >
              <span className="field-label text-[11px] font-medium normal-case tracking-normal">
                Name
              </span>
              <input
                type="text"
                value={name}
                onChange={(event) => setNameInput(event.target.value)}
                autoComplete="name"
                placeholder="Your name"
                aria-invalid={nameError ? true : undefined}
              />
            </label>
            <label
              className="field-shell bg-panel"
              data-invalid={phoneError ? "true" : undefined}
            >
              <span className="field-label text-[11px] font-medium normal-case tracking-normal">
                Phone
              </span>
              <input
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(event) =>
                  setPhoneInput(formatPhoneInput(event.target.value))
                }
                autoComplete="tel"
                placeholder="(212) 555-0134"
                aria-invalid={phoneError ? true : undefined}
              />
            </label>
          </div>
          {nameError || phoneError ? (
            <div className="space-y-1 px-1">
              {nameError ? (
                <p className="text-[12px] font-medium text-danger">{nameError}</p>
              ) : null}
              {phoneError ? (
                <p className="text-[12px] font-medium text-danger">
                  {phoneError}
                </p>
              ) : null}
            </div>
          ) : null}

          <label
            className="field-shell bg-panel"
            data-invalid={emailError ? "true" : undefined}
          >
            <span className="field-label text-[11px] font-medium normal-case tracking-normal">
              {tenant.requireEmail ? "Email" : "Email · optional"}
            </span>
            <input
              type="email"
              inputMode="email"
              value={email}
              onChange={(event) => setEmailInput(event.target.value)}
              autoComplete="email"
              placeholder="you@example.com"
              aria-invalid={emailError ? true : undefined}
            />
          </label>
          {emailError ? (
            <p className="px-1 text-[12px] font-medium text-danger">{emailError}</p>
          ) : null}

          <label className="field-shell bg-panel">
            <span className="field-label text-[11px] font-medium normal-case tracking-normal">
              Notes
            </span>
            <textarea
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Anything we should know?"
            />
          </label>

        </form>

        <div className="sticky bottom-[calc(12px+env(safe-area-inset-bottom))] z-30 mt-3">
          <div className="rounded-[20px] border border-line bg-raised/95 p-3 shadow-[var(--shadow-pop)] backdrop-blur-md">
            <div className="flex items-start justify-between gap-3 px-1">
              <div className="min-w-0">
                <p className="truncate text-[12.5px] font-semibold tracking-[-0.01em]">
                  {service.name}
                  {addonSummary}
                </p>
                <p className="tabular mt-0.5 truncate text-[11.5px] text-muted">
                  {formatShortDate(selectedDate)}
                  {effectiveTime && timeRangeLabel
                    ? ` · ${timeRangeLabel}`
                    : " · Time not chosen"}
                </p>
              </div>
              <div className="flex-none text-right">
                <p className="tabular text-[16px] font-semibold leading-none">
                  <Price cents={totals.totalCents} currency={currency} />
                </p>
                <p className="mt-1 text-[10px] text-muted">Pay in person</p>
              </div>
            </div>

            {submitError ? (
              <p
                role="alert"
                className="mt-2.5 rounded-[12px] bg-danger/10 px-3 py-2 text-[12px] font-medium leading-relaxed text-danger"
              >
                {submitError}
              </p>
            ) : null}

            <button
              type="submit"
              form="booking-form"
              disabled={submitting}
              className="btn btn-primary mt-2.5 h-[52px] min-h-0 w-full text-[15px] shadow-[var(--shadow-card)]"
            >
              {submitting ? (
                <>
                  <span className="spinner" />
                  Reserving your spot…
                </>
              ) : (
                <>
                  {ctaLabel}
                  <ArrowRight className="size-[18px]" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      <Drawer.Root
        open={monthOpen}
        onOpenChange={setMonthOpen}
        shouldScaleBackground={false}
      >
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[2px]" />
          <Drawer.Content className="drawer-content hide-scrollbar">
            <Drawer.Handle className="mx-auto mb-2 mt-3 h-1.5 w-10 rounded-full bg-line-strong" />
            <Drawer.Title className="sr-only">Choose a date</Drawer.Title>
            <Drawer.Description className="sr-only">
              Pick an open day up to {tenant.maxAdvanceDays} days from today.
            </Drawer.Description>
            <MonthPicker
              key={selectedDate}
              todayISO={todayISO}
              maxAdvanceDays={tenant.maxAdvanceDays}
              hours={hours}
              selectedDate={selectedDate}
              onPick={pickFromCalendar}
            />
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>

      <Drawer.Root
        open={timeOpen}
        onOpenChange={setTimeOpen}
        shouldScaleBackground={false}
      >
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[2px]" />
          <Drawer.Content className="drawer-content hide-scrollbar">
            <Drawer.Handle className="mx-auto mb-2 mt-3 h-1.5 w-10 rounded-full bg-line-strong" />
            <Drawer.Title className="sr-only">Choose a time</Drawer.Title>
            <Drawer.Description className="sr-only">
              Available times for {formatFullDate(selectedDate)}.
            </Drawer.Description>
            <div className="px-5 pb-[calc(24px+env(safe-area-inset-bottom))] pt-2">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-[16px] font-semibold tracking-[-0.02em]">
                  {formatShortDate(selectedDate)}
                </h2>
                <span className="tabular flex-none text-[11.5px] text-muted">
                  {formatDuration(totals.durationMin)} · {slots.length} time
                  {slots.length === 1 ? "" : "s"}
                </span>
              </div>
              {slots.length > 0 ? (
                <div className="mt-4 space-y-4">
                  {timeGroups.map((group) => (
                    <div key={group.label}>
                      <p className="text-[10.5px] font-medium uppercase tracking-[0.09em] text-muted">
                        {group.label}
                      </p>
                      <div className="mt-2 grid grid-cols-3 gap-2">
                        {group.slots.map((slot) => {
                          const active = slot.time24 === effectiveTime;
                          return (
                            <button
                              key={slot.time24}
                              type="button"
                              onClick={() => {
                                setSelectedTime(slot.time24);
                                setSubmitError(null);
                                setTimeOpen(false);
                              }}
                              aria-pressed={active}
                              className={cn(
                                "tabular h-10 rounded-full text-[12.5px] font-semibold transition-colors",
                                active
                                  ? "bg-active text-active-ink"
                                  : "pressable bg-panel text-ink hover:bg-panel-strong",
                              )}
                            >
                              {slot.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-4 rounded-[14px] bg-panel px-3.5 py-3 text-[12.5px] leading-relaxed text-muted">
                  No times left on this day. Pick another day.
                </p>
              )}
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </main>
  );
}

function timePeriodLabel(time24: string): "Morning" | "Afternoon" | "Evening" {
  const hour = Number(time24.slice(0, 2));
  if (hour < 12) return "Morning";
  if (hour < 17) return "Afternoon";
  return "Evening";
}

const WEEKDAY_INITIALS = ["S", "M", "T", "W", "T", "F", "S"];

function formatPhoneInput(raw: string): string {
  if (raw.trimStart().startsWith("+")) return raw;
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 0) return "";
  if (digits.length <= 3) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return raw;
}

function MonthPicker({
  todayISO,
  maxAdvanceDays,
  hours,
  selectedDate,
  onPick,
}: {
  todayISO: string;
  maxAdvanceDays: number;
  hours: WeeklyHours;
  selectedDate: string;
  onPick: (iso: string) => void;
}) {
  const todayInfo = getDayInfo(todayISO);
  const maxISO = addDaysISO(todayISO, maxAdvanceDays);
  const maxInfo = getDayInfo(maxISO);
  const selectedInfo = getDayInfo(selectedDate);

  const [view, setView] = useState({
    year: selectedInfo.year,
    monthIndex: selectedInfo.monthIndex,
  });

  const minIndex = todayInfo.year * 12 + todayInfo.monthIndex;
  const maxIndex = maxInfo.year * 12 + maxInfo.monthIndex;
  const viewIndex = view.year * 12 + view.monthIndex;
  const cells = getCalendarMonthCells(view.year, view.monthIndex);
  const monthLabel = `${
    getDayInfo(
      `${view.year}-${String(view.monthIndex + 1).padStart(2, "0")}-01`,
    ).monthLong
  } ${view.year}`;
  const legend = [
    describeClosedDays(hours),
    `booking ${maxAdvanceDays} days ahead`,
  ]
    .filter(Boolean)
    .join(" · ");

  function shiftMonth(delta: number) {
    const next = viewIndex + delta;
    if (next < minIndex || next > maxIndex) return;
    const year = Math.floor(next / 12);
    const monthIndex = ((next % 12) + 12) % 12;
    setView({ year, monthIndex });
  }

  return (
    <div className="px-5 pb-[calc(22px+env(safe-area-inset-bottom))] pt-2">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => shiftMonth(-1)}
          disabled={viewIndex <= minIndex}
          aria-label="Previous month"
          className="icon-btn disabled:opacity-30"
        >
          <ChevronLeft className="size-[18px]" />
        </button>
        <h2 className="text-[16px] font-semibold tracking-[-0.02em]">
          {monthLabel}
        </h2>
        <button
          type="button"
          onClick={() => shiftMonth(1)}
          disabled={viewIndex >= maxIndex}
          aria-label="Next month"
          className="icon-btn disabled:opacity-30"
        >
          <ChevronRight className="size-[18px]" />
        </button>
      </div>

      <div className="mt-4 grid grid-cols-7 text-center">
        {WEEKDAY_INITIALS.map((initial, index) => (
          <span
            key={`${initial}-${index}`}
            className="eyebrow py-1 text-[9.5px] text-muted"
          >
            {initial}
          </span>
        ))}
      </div>

      <div className="mt-1 grid grid-cols-7 gap-y-1">
        {cells.map((cell, index) => {
          if (!cell) return <span key={`empty-${index}`} />;

          const offset = diffDaysISO(cell.iso, todayISO);
          const inRange = offset >= 0 && offset <= maxAdvanceDays;
          const open = inRange && isOpenOnDate(hours, cell.iso);
          const active = cell.iso === selectedDate;
          const isToday = cell.iso === todayISO;

          return (
            <button
              key={cell.iso}
              type="button"
              disabled={!open}
              onClick={() => onPick(cell.iso)}
              aria-pressed={active}
              aria-label={
                open
                  ? formatFullDate(cell.iso)
                  : `${formatFullDate(cell.iso)} — unavailable`
              }
              className={cn(
                "tabular relative mx-auto grid size-11 place-items-center rounded-full text-[14px] font-medium transition-colors",
                active
                  ? "bg-active font-semibold text-active-ink"
                  : open
                    ? "text-ink hover:bg-panel active:scale-95"
                    : "text-faint/55",
              )}
            >
              {cell.dayNum}
              {isToday && !active ? (
                <span className="absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-accent" />
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 text-[12px] text-muted">
        <span className="inline-flex flex-none items-center gap-2">
          <span className="size-1.5 rounded-full bg-accent" />
          Today
        </span>
        <span className="text-right">{legend}</span>
      </div>
    </div>
  );
}
