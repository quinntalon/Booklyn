"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Monitor, Moon, Phone, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import type { Tenant } from "@/lib/data/types";
import { saveContact } from "@/lib/booking";
import { buildMapsUrl, buildPhoneHref } from "@/lib/format";
import { buildWeeklyHoursRows, type WeeklyHours } from "@/lib/hours";
import {
  notifyStoreChange,
  useIsClient,
  useStoredContact,
} from "@/lib/client-store";
import { cn } from "@/lib/cn";
import { ThemeToggle } from "@/components/theme-toggle";
import { TenantMark } from "@/components/customer/tenant-mark";

const THEME_OPTIONS = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
  { id: "system", label: "System", icon: Monitor },
] as const;

export function ProfileScreen({
  tenant,
  hours,
}: {
  tenant: Tenant;
  hours: WeeklyHours;
}) {
  const { theme, setTheme } = useTheme();
  const mounted = useIsClient();
  const storedContact = useStoredContact();

  const [nameInput, setNameInput] = useState<string | null>(null);
  const [phoneInput, setPhoneInput] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const savedTimer = useRef<number | null>(null);

  const name = nameInput ?? storedContact.name;
  const phone = phoneInput ?? storedContact.phone;
  const email = emailInput ?? storedContact.email;

  const hasAddress = Boolean(tenant.addressLine || tenant.city);
  const addressLine = [tenant.addressLine, tenant.city]
    .filter(Boolean)
    .join(", ");
  const mapsUrl = buildMapsUrl(tenant.addressLine, tenant.city);
  const hoursRows = buildWeeklyHoursRows(hours);
  const hasHours = hoursRows.some((row) => !row.closed);
  const hasPhone = Boolean(tenant.phone);
  const hasEmail = Boolean(tenant.email);

  useEffect(() => {
    return () => {
      if (savedTimer.current) window.clearTimeout(savedTimer.current);
    };
  }, []);

  function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    saveContact({
      name: name.trim(),
      phone: phone.trim(),
      email: email.trim(),
    });
    notifyStoreChange();
    setSaved(true);
    if (savedTimer.current) window.clearTimeout(savedTimer.current);
    savedTimer.current = window.setTimeout(() => setSaved(false), 2400);
  }

  return (
    <main className="animate-screen">
      <header className="flex items-start justify-between gap-4 px-5 pt-[calc(20px+env(safe-area-inset-top))]">
        <div>
          <p className="eyebrow">More</p>
          <h1 className="mt-2 text-[36px] font-semibold leading-[1] tracking-[-0.045em]">
            Profile
          </h1>
        </div>
        <ThemeToggle />
      </header>

      <p className="mt-3 px-5 text-[14px] leading-relaxed text-muted">
        Make the app yours and save your details for faster booking.
      </p>

      <section className="mt-6 px-5">
        <div className="surface-card p-4">
          <div className="px-1">
            <h2 className="text-[15px] font-semibold tracking-[-0.015em]">
              Appearance
            </h2>
            <p className="mt-1 text-[12.5px] leading-snug text-muted">
              Choose how {tenant.name} looks on this device.
            </p>
          </div>
          <div className="mt-3.5 grid grid-cols-3 gap-1 rounded-full bg-panel p-1">
            {THEME_OPTIONS.map((option) => {
              const Icon = option.icon;
              const active = mounted && theme === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setTheme(option.id)}
                  data-active={active ? "true" : "false"}
                  aria-pressed={active}
                  className={cn(
                    "flex h-11 items-center justify-center gap-1.5 rounded-full text-[13px] font-medium transition-colors",
                    active
                      ? "bg-active text-active-ink shadow-[var(--shadow-chip)]"
                      : "text-muted active:text-ink",
                  )}
                >
                  <Icon className="size-4" strokeWidth={1.9} />
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="mt-4 px-5">
        <form onSubmit={handleSave} noValidate>
          <div className="surface-card p-4">
            <div className="flex items-baseline justify-between px-1">
              <h2 className="text-[15px] font-semibold tracking-[-0.015em]">
                Your details
              </h2>
              <span className="text-[12px] text-muted">Saved on this device</span>
            </div>

            <div className="group-panel mt-3.5 space-y-2.5">
              <label className="field-shell">
                <span className="field-label">Name</span>
                <input
                  type="text"
                  value={name}
                  onChange={(event) => setNameInput(event.target.value)}
                  autoComplete="name"
                  placeholder="Alex Morgan"
                />
              </label>
              <label className="field-shell">
                <span className="field-label">Phone</span>
                <input
                  type="tel"
                  inputMode="tel"
                  value={phone}
                  onChange={(event) => setPhoneInput(event.target.value)}
                  autoComplete="tel"
                  placeholder="(212) 555-0134"
                />
              </label>
              <label className="field-shell">
                <span className="field-label">Email · optional</span>
                <input
                  type="email"
                  inputMode="email"
                  value={email}
                  onChange={(event) => setEmailInput(event.target.value)}
                  autoComplete="email"
                  placeholder="you@example.com"
                />
              </label>
            </div>

            <p className="mt-3 px-1 text-[12px] leading-relaxed text-muted">
              We&apos;ll prefill these when you book your next visit.
            </p>
          </div>

          <button type="submit" className="btn btn-primary mt-3 w-full">
            {saved ? "Details saved" : "Save details"}
          </button>
        </form>
      </section>

      <section className="mt-4 px-5">
        <div className="surface-card p-4">
          <div className="flex items-start justify-between gap-4 px-1">
            <div>
              <h2 className="text-[15px] font-semibold tracking-[-0.015em]">
                Visit us
              </h2>
              <p className="mt-1 text-[12.5px] leading-snug text-muted">
                {addressLine || tenant.name}
              </p>
            </div>
            <TenantMark
              name={tenant.name}
              logoUrl={tenant.logoUrl}
              className="size-9 rounded-[12px] text-[14px]"
              sizes="36px"
            />
          </div>

          {hasPhone || hasEmail ? (
            <div
              className={cn(
                "mt-3.5 grid gap-2.5",
                hasPhone && hasEmail ? "grid-cols-2" : "grid-cols-1",
              )}
            >
              {hasPhone ? (
                <a
                  href={buildPhoneHref(tenant.phone)}
                  className="pressable flex items-center gap-2.5 rounded-[16px] bg-panel px-3.5 py-3 text-[12.5px] font-medium"
                >
                  <Phone className="size-4 flex-none text-muted" />
                  <span className="tabular truncate">{tenant.phone}</span>
                </a>
              ) : null}
              {hasEmail ? (
                <a
                  href={`mailto:${tenant.email}`}
                  className="pressable flex items-center gap-2.5 rounded-[16px] bg-panel px-3.5 py-3 text-[12.5px] font-medium"
                >
                  <span className="grid size-4 flex-none place-items-center text-[13px] font-semibold text-muted">
                    @
                  </span>
                  <span className="truncate">{tenant.email}</span>
                </a>
              ) : null}
            </div>
          ) : null}

          {hasHours ? (
            <dl className="mt-2.5 space-y-1.5 rounded-[16px] bg-panel px-3.5 py-3 text-[12.5px]">
              {hoursRows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-4"
                >
                  <dt className="text-muted">{row.label}</dt>
                  <dd
                    className={cn(
                      "tabular font-medium",
                      row.closed && "text-muted",
                    )}
                  >
                    {row.hours}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}

          {hasAddress ? (
            <a
              href={mapsUrl}
              target="_blank"
              rel="noreferrer"
              className="btn btn-secondary mt-3 h-12 min-h-0 w-full text-[14px]"
            >
              Get directions
            </a>
          ) : null}
        </div>
      </section>

      <p className="mt-6 px-8 text-center text-[11.5px] leading-relaxed text-muted">
        Prototype demo · Bookings and details stay on this device. No real
        appointments are booked or charged.
      </p>

      <div className="h-32" aria-hidden="true" />
    </main>
  );
}
