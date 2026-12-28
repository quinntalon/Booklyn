"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Drawer } from "vaul";
import { X } from "lucide-react";
import type {
  AdminBookingServiceOption,
  AdminBookingStaffOption,
  SlotLoadState,
} from "@/lib/admin-booking";
import {
  availabilityErrorMessage,
  availabilityUrl,
  adminDurationLabel,
  parseAvailabilityResponse,
} from "@/lib/admin-booking";
import {
  formatPrice,
  formatShortDate,
  isValidPhone,
} from "@/lib/booking";
import { cn } from "@/lib/cn";
import { Price } from "@/components/price";
import { Field } from "@/components/admin/field";
import { createAdminBookingAction } from "@/app/app/[tenant]/booking-actions";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SLOT_ERROR_CODES = new Set([
  "SLOT_UNAVAILABLE",
  "STAFF_UNAVAILABLE",
  "SERVICE_UNAVAILABLE",
]);

interface AdminNewBookingDrawerProps {
  slug: string;
  currency: string;
  taxRateBps: number;
  todayISO: string;
  defaultDate: string;
  defaultStaffId?: string;
  services: AdminBookingServiceOption[];
  staff: AdminBookingStaffOption[];
  onClose: () => void;
}

export function AdminNewBookingDrawer({
  slug,
  currency,
  taxRateBps,
  todayISO,
  defaultDate,
  defaultStaffId,
  services,
  staff,
  onClose,
}: AdminNewBookingDrawerProps) {
  const router = useRouter();
  const [serviceId, setServiceId] = useState(() => services[0]?.id ?? "");
  const [staffId, setStaffId] = useState(() => defaultStaffId ?? "");
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const [date, setDate] = useState(defaultDate);
  const [slotStartAt, setSlotStartAt] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerNotes, setCustomerNotes] = useState("");
  const [internalNotes, setInternalNotes] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [slotState, setSlotState] = useState<SlotLoadState | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const requestKeyRef = useRef<string | null>(null);

  const service = services.find((item) => item.id === serviceId) ?? null;
  const eligibleStaff = useMemo(
    () =>
      service ? staff.filter((member) => member.serviceIds.includes(service.id)) : [],
    [staff, service],
  );
  const activeStaffId = eligibleStaff.some((member) => member.id === staffId)
    ? staffId
    : "";

  const sortedAddonIds = useMemo(() => [...addonIds].sort(), [addonIds]);
  const selectedAddons = service
    ? service.addons.filter((addon) => addonIds.includes(addon.id))
    : [];
  const subtotalCents =
    (service?.priceCents ?? 0) +
    selectedAddons.reduce((sum, addon) => sum + addon.priceCents, 0);
  const taxCents = Math.round((subtotalCents * taxRateBps) / 10000);
  const totalCents = subtotalCents + taxCents;
  const durationMin =
    (service?.durationMin ?? 0) +
    selectedAddons.reduce((sum, addon) => sum + addon.durationMin, 0);

  const slotKey = `${serviceId}|${sortedAddonIds.join(",")}|${activeStaffId}|${date}`;

  useEffect(() => {
    if (!serviceId || !date) return;
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch(
          availabilityUrl({
            slug,
            serviceId,
            addonIds: sortedAddonIds,
            staffId: activeStaffId || null,
            from: date,
            to: date,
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
        const slots = parsed.days.find((day) => day.date === date)?.slots ?? [];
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
  }, [slotKey, reloadTick, slug, serviceId, date, activeStaffId, sortedAddonIds]);

  const currentSlotState = slotState?.key === slotKey ? slotState : null;
  const slotsLoading = serviceId !== "" && date !== "" && currentSlotState === null;
  const slots = currentSlotState?.slots ?? [];
  const selectedSlot = slots.find((slot) => slot.startAt === slotStartAt) ?? null;
  const slotsError = currentSlotState?.error ?? null;

  function pickService(id: string) {
    setServiceId(id);
    setAddonIds([]);
    setStaffId("");
    setSlotStartAt(null);
    setError(null);
  }

  function toggleAddon(id: string) {
    setAddonIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
    setSlotStartAt(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!service) {
      setError("Choose a service.");
      return;
    }
    if (!selectedSlot) {
      setError("Pick a time for this booking.");
      return;
    }
    const name = customerName.trim();
    const phone = customerPhone.trim();
    const email = customerEmail.trim();
    if (!name) {
      setError("Enter the customer's name.");
      return;
    }
    if (!isValidPhone(phone)) {
      setError("Enter a valid phone number.");
      return;
    }
    if (email && !EMAIL_RE.test(email)) {
      setError("Enter a valid email address.");
      return;
    }

    setPending(true);
    setError(null);
    if (!requestKeyRef.current) requestKeyRef.current = crypto.randomUUID();

    const formData = new FormData();
    formData.set("slug", slug);
    formData.set("serviceId", service.id);
    formData.set("staffId", activeStaffId);
    formData.set("startAt", selectedSlot.startAt);
    for (const id of addonIds) formData.append("addons", id);
    formData.set("customerName", name);
    formData.set("customerPhone", phone);
    formData.set("customerEmail", email);
    formData.set("customerNotes", customerNotes.trim());
    formData.set("internalNotes", internalNotes.trim());
    formData.set("requestKey", requestKeyRef.current);

    const result = await createAdminBookingAction(null, formData);
    if (result?.error) {
      setPending(false);
      setError(result.error);
      if (result.code && SLOT_ERROR_CODES.has(result.code)) {
        setSlotStartAt(null);
        setSlotState(null);
        setReloadTick((tick) => tick + 1);
      }
      return;
    }
    requestKeyRef.current = null;
    onClose();
    router.refresh();
  }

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
                <p className="eyebrow">Manual booking</p>
                <Drawer.Title className="mt-1 text-[22px] font-semibold leading-[1.1] tracking-[-0.035em]">
                  New booking
                </Drawer.Title>
                <Drawer.Description className="mt-1 text-[13px] leading-snug text-muted">
                  Find an open time and save the appointment for a customer.
                </Drawer.Description>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="icon-btn size-9 flex-none"
              >
                <X className="size-4" strokeWidth={2} />
              </button>
            </div>

            {services.length === 0 ? (
              <div className="mt-5 rounded-[20px] border border-dashed border-line-strong bg-surface px-4 py-6 text-center">
                <p className="text-[14px] font-semibold">No active services</p>
                <p className="mx-auto mt-1 max-w-[250px] text-[12.5px] leading-relaxed text-muted">
                  Add an active service before creating a booking.
                </p>
                <Link
                  href={`/app/${slug}/services`}
                  className="btn btn-secondary mt-4 h-11 min-h-0 px-5 text-[13px]"
                >
                  Go to services
                </Link>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-3">
                <section className="surface-card space-y-3 p-4">
                  <Field label="Service" className="bg-panel">
                    <select
                      value={serviceId}
                      onChange={(event) => pickService(event.target.value)}
                    >
                      {services.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} · {adminDurationLabel(item.durationMin)} ·{" "}
                          {formatPrice(item.priceCents, currency)}
                        </option>
                      ))}
                    </select>
                  </Field>

                  {service && service.addons.length > 0 ? (
                    <div>
                      <p className="field-label px-0.5">Add-ons</p>
                      <div className="mt-1.5 flex flex-wrap gap-2">
                        {service.addons.map((addon) => {
                          const active = addonIds.includes(addon.id);
                          return (
                            <button
                              key={addon.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => toggleAddon(addon.id)}
                              className="chip h-9 px-3 text-[12.5px]"
                              data-active={active}
                            >
                              {addon.name}
                              <span className="tabular opacity-70">
                                <Price cents={addon.priceCents} currency={currency} />
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  <div className="grid grid-cols-2 gap-2.5">
                    <Field label="Date" className="bg-panel">
                      <input
                        type="date"
                        min={todayISO}
                        value={date}
                        onChange={(event) => {
                          setDate(event.target.value);
                          setSlotStartAt(null);
                        }}
                      />
                    </Field>
                    <Field label="Team member" className="bg-panel">
                      <select
                        value={activeStaffId}
                        onChange={(event) => {
                          setStaffId(event.target.value);
                          setSlotStartAt(null);
                        }}
                      >
                        <option value="">Any available</option>
                        {eligibleStaff.map((member) => (
                          <option key={member.id} value={member.id}>
                            {member.displayName}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>

                  <div>
                    <p className="field-label px-0.5">Time</p>
                    <div className="mt-1.5">
                      {slotsLoading ? (
                        <div className="grid grid-cols-4 gap-1.5">
                          {Array.from({ length: 8 }).map((_, index) => (
                            <span
                              key={index}
                              className="h-9 animate-pulse-soft rounded-full bg-panel"
                            />
                          ))}
                        </div>
                      ) : slotsError ? (
                        <div className="rounded-[14px] bg-panel px-3 py-2.5">
                          <p className="text-[12.5px] leading-relaxed text-muted">
                            {slotsError}
                          </p>
                          {/not accepting bookings/i.test(slotsError) ? (
                            <p className="mt-1 text-[12px] leading-relaxed text-muted">
                              Publish the booking page to load open times.
                            </p>
                          ) : null}
                        </div>
                      ) : slots.length === 0 ? (
                        <p className="rounded-[14px] bg-panel px-3 py-2.5 text-[12.5px] leading-relaxed text-muted">
                          No open times on {formatShortDate(date)}. Try another day or team
                          member.
                        </p>
                      ) : (
                        <div className="hide-scrollbar grid max-h-[200px] grid-cols-4 gap-1.5 overflow-y-auto pr-0.5">
                          {slots.map((slot) => {
                            const selected = selectedSlot?.startAt === slot.startAt;
                            return (
                              <button
                                key={slot.startAt}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => setSlotStartAt(slot.startAt)}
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
                  </div>
                </section>

                <section className="surface-card space-y-2.5 p-4">
                  <div className="grid grid-cols-2 gap-2.5">
                    <Field label="Name" className="bg-panel">
                      <input
                        type="text"
                        value={customerName}
                        onChange={(event) => setCustomerName(event.target.value)}
                        autoComplete="off"
                        placeholder="Customer name"
                      />
                    </Field>
                    <Field label="Phone" className="bg-panel">
                      <input
                        type="tel"
                        inputMode="tel"
                        value={customerPhone}
                        onChange={(event) => setCustomerPhone(event.target.value)}
                        autoComplete="off"
                        placeholder="(212) 555-0134"
                      />
                    </Field>
                  </div>
                  <Field label="Email · optional" className="bg-panel">
                    <input
                      type="email"
                      inputMode="email"
                      value={customerEmail}
                      onChange={(event) => setCustomerEmail(event.target.value)}
                      autoComplete="off"
                      placeholder="you@example.com"
                    />
                  </Field>
                  <Field label="Customer notes · optional" className="bg-panel">
                    <textarea
                      rows={2}
                      value={customerNotes}
                      onChange={(event) => setCustomerNotes(event.target.value)}
                      placeholder="Anything the customer mentioned?"
                    />
                  </Field>
                  <Field label="Internal notes · optional" className="bg-panel">
                    <textarea
                      rows={2}
                      value={internalNotes}
                      onChange={(event) => setInternalNotes(event.target.value)}
                      placeholder="Only visible to your team"
                    />
                  </Field>
                </section>

                <div className="flex items-center justify-between gap-3 px-1 pt-0.5">
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] font-medium">
                      {service?.name}
                      {selectedAddons.length > 0
                        ? ` + ${selectedAddons.map((addon) => addon.name).join(", ")}`
                        : ""}
                    </p>
                    <p className="tabular mt-0.5 truncate text-[11.5px] text-muted">
                      {formatShortDate(date)}
                      {selectedSlot ? ` · ${selectedSlot.label}` : ""} ·{" "}
                      {adminDurationLabel(durationMin)}
                    </p>
                  </div>
                  <p className="tabular flex-none text-[15px] font-semibold">
                    <Price cents={totalCents} currency={currency} />
                  </p>
                </div>

                {error ? (
                  <p
                    role="alert"
                    className="rounded-[14px] border border-danger/25 bg-danger/8 px-3.5 py-2.5 text-[13px] leading-snug text-danger"
                  >
                    {error}
                  </p>
                ) : null}

                <button
                  type="submit"
                  disabled={pending || !selectedSlot}
                  className="btn btn-primary h-12 min-h-0 w-full text-[13.5px]"
                >
                  {pending ? (
                    <>
                      <span className="spinner" />
                      Saving booking…
                    </>
                  ) : (
                    "Create booking"
                  )}
                </button>
              </form>
            )}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
