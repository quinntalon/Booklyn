"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  MapPin,
  Plus,
} from "lucide-react";
import { formatDuration } from "@/lib/booking";
import { getBusinessTypeLabel } from "@/lib/data/types";
import { buildMapsUrl } from "@/lib/format";
import { buildWeeklyHoursRows } from "@/lib/hours";
import type { Storefront, StorefrontService } from "@/lib/storefront-types";
import { cn } from "@/lib/cn";
import { Price } from "@/components/price";
import { ThemeToggle } from "@/components/theme-toggle";
import { ServiceSheet } from "@/components/customer/service-sheet";
import { TenantMark } from "@/components/customer/tenant-mark";
import { BusinessPlaceholderIcon } from "@/components/business-icon";

function getHeroCopy(businessType: string): [string, string] {
  switch (businessType) {
    case "barber":
      return ["Look sharp.", "Feel like yourself."];
    case "salon":
      return ["Good hair days", "start here."];
    case "spa":
      return ["Slow down.", "You've earned it."];
    case "dental":
      return ["A healthier smile", "starts here."];
    case "nails":
      return ["Fresh nails,", "zero fuss."];
    case "massage":
      return ["Unwind.", "We'll handle the rest."];
    case "tattoo":
      return ["Your next piece,", "booked with care."];
    default:
      return ["Your next visit,", "just a tap away."];
  }
}

function getTeamHeading(businessType: string): string {
  switch (businessType) {
    case "barber":
      return "Behind the chair";
    case "salon":
      return "Meet your stylists";
    case "spa":
    case "massage":
      return "Your therapists";
    case "dental":
      return "Meet your dentists";
    default:
      return "Meet the team";
  }
}

export function HomeScreen({ storefront }: { storefront: Storefront }) {
  const { tenant, categories, services, staff, gallery, hours, openStatus } =
    storefront;
  const router = useRouter();
  const [activeCategory, setActiveCategory] = useState("all");
  const [sheetService, setSheetService] = useState<StorefrontService | null>(
    null,
  );
  const [sheetOpen, setSheetOpen] = useState(false);
  const bookButtonRef = useRef<HTMLAnchorElement>(null);
  const [showCompactBook, setShowCompactBook] = useState(false);

  useEffect(() => {
    const target = bookButtonRef.current;
    if (!target) return;
    const observer = new IntersectionObserver(
      ([entry]) => setShowCompactBook(!entry.isIntersecting),
      { threshold: 0 },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  const mapsUrl = buildMapsUrl(tenant.addressLine, tenant.city);
  const hasAddress = Boolean(tenant.addressLine || tenant.city);
  const addressLine = [tenant.addressLine, tenant.city]
    .filter(Boolean)
    .join(", ");
  const [heroLine1, heroLine2] = getHeroCopy(tenant.businessType);
  const hoursRows = buildWeeklyHoursRows(hours);
  const hasHours = hoursRows.some((row) => !row.closed);

  const usedCategories = categories.filter((category) =>
    services.some((service) => service.categoryId === category.id),
  );
  const filteredServices =
    activeCategory === "all"
      ? services
      : services.filter((service) => service.categoryId === activeCategory);

  const flagshipId =
    services.length > 1
      ? services.reduce((best, service) =>
          service.priceCents > best.priceCents ? service : best,
        ).id
      : null;

  function openService(service: StorefrontService) {
    setSheetService(service);
    setSheetOpen(true);
  }

  function handleBook(service: StorefrontService, addonIds: string[]) {
    const params = new URLSearchParams({ service: service.id });
    if (addonIds.length > 0) params.set("addons", addonIds.join(","));
    setSheetOpen(false);
    router.push(`/${tenant.slug}/book?${params.toString()}`);
  }

  return (
    <>
      <main className="animate-screen pb-4">
      <header className="flex items-center justify-between px-5 pt-[calc(16px+env(safe-area-inset-top))]">
        <Link
          href={`/${tenant.slug}`}
          className="flex min-w-0 items-center gap-3"
          aria-label={`${tenant.name} home`}
        >
          <TenantMark name={tenant.name} logoUrl={tenant.logoUrl} />
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-semibold leading-tight tracking-[-0.02em]">
              {tenant.name}
            </span>
            <span className="mt-0.5 block truncate text-[12px] leading-tight text-muted">
              {addressLine || tenant.name}
            </span>
          </span>
        </Link>
        <ThemeToggle />
      </header>

      <section className="px-5 pt-7">
        <p className="eyebrow flex items-center gap-2">
          <span className="size-1.5 rounded-full bg-accent" />
          {getBusinessTypeLabel(tenant.businessType)}
          {tenant.city ? ` · ${tenant.city}` : ""}
        </p>
        <h1 className="mt-3 text-[42px] font-semibold leading-[0.98] tracking-[-0.05em]">
          {heroLine1}
          <br />
          <span className="text-muted">{heroLine2}</span>
        </h1>
        {tenant.description ? (
          <p className="mt-3.5 max-w-[330px] text-[14.5px] leading-relaxed text-muted">
            {tenant.description}
          </p>
        ) : null}

        <div className="relative mt-6 overflow-hidden rounded-[28px] bg-panel">
          <div className="relative aspect-[16/12]">
            {tenant.coverUrl ? (
              <Image
                src={tenant.coverUrl}
                alt={`Inside ${tenant.name}`}
                fill
                priority
                sizes="(max-width: 430px) 100vw, 430px"
                className="object-cover"
                style={{ objectPosition: "center 58%" }}
              />
            ) : (
              <div
                className="absolute inset-0"
                style={{
                  background:
                    "radial-gradient(120% 90% at 80% 0%, color-mix(in srgb, var(--accent) 38%, transparent) 0%, transparent 60%), linear-gradient(160deg, var(--panel-strong), var(--panel))",
                }}
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#101114]/85 via-[#101114]/45 to-transparent" />

            <div className="absolute inset-x-3.5 top-3.5 flex items-center justify-between">
              <span
                className={cn(
                  "inline-flex items-center gap-2 rounded-full bg-[var(--photo-chip)]/92 px-3 py-2 text-[12px] font-semibold tracking-[-0.01em] backdrop-blur-md",
                  openStatus.open ? "text-[#1F7A4D]" : "text-[#C9342B]",
                )}
              >
                <span className="size-1.5 rounded-full bg-current" />
                {openStatus.label}
              </span>
            </div>

            <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4">
              <div className="min-w-0 text-[#f0ede8]">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.13em] text-[#f0ede8]/65">
                  Find us
                </p>
                {hasAddress ? (
                  <>
                    {tenant.addressLine ? (
                      <p className="mt-1.5 text-[15px] font-medium leading-tight tracking-[-0.01em]">
                        {tenant.addressLine}
                      </p>
                    ) : null}
                    {tenant.city ? (
                      <p className="mt-0.5 text-[12.5px] text-[#f0ede8]/75">
                        {tenant.city}
                      </p>
                    ) : null}
                  </>
                ) : (
                  <p className="mt-1.5 text-[15px] font-medium leading-tight tracking-[-0.01em]">
                    {tenant.name}
                  </p>
                )}
              </div>
              {hasAddress ? (
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Get directions to ${tenant.name}`}
                  className="grid size-11 flex-none place-items-center rounded-full border border-[var(--photo-chip)]/25 bg-[var(--photo-chip)]/15 text-[var(--photo-chip)] backdrop-blur-md transition-transform active:scale-95"
                >
                  <ArrowUpRight className="size-[18px]" />
                </a>
              ) : null}
            </div>
          </div>
        </div>

        <Link
          ref={bookButtonRef}
          href={`/${tenant.slug}/book`}
          className="btn btn-primary mt-4 w-full"
        >
          Book an appointment
          <ArrowRight className="size-[18px]" />
        </Link>
        <p className="mt-2.5 text-center text-[12px] leading-relaxed text-muted">
          {tenant.cancelCutoffHours > 0
            ? `No prepayment · Free rescheduling up to ${tenant.cancelCutoffHours} hours before`
            : "No prepayment"}
        </p>
      </section>

      {services.length > 0 ? (
        <section className="mt-10">
          <div className="flex items-end justify-between px-5">
            <div>
              <p className="eyebrow">The menu</p>
              <h2 className="mt-1.5 text-[24px] font-semibold tracking-[-0.035em]">
                Popular services
              </h2>
            </div>
            <Link
              href={`/${tenant.slug}/services`}
              className="inline-flex items-center gap-0.5 pb-0.5 text-[13px] font-medium text-muted transition-colors active:text-ink"
            >
              See all
              <ChevronRight className="size-4" />
            </Link>
          </div>

          {usedCategories.length > 0 ? (
            <div className="hide-scrollbar mt-4 flex gap-2 overflow-x-auto px-5 pb-1">
              {[
                { id: "all", name: "All" },
                ...usedCategories.map((category) => ({
                  id: category.id,
                  name: category.name,
                })),
              ].map((category) => (
                <button
                  key={category.id}
                  type="button"
                  className="chip"
                  data-active={activeCategory === category.id}
                  aria-pressed={activeCategory === category.id}
                  onClick={() => setActiveCategory(category.id)}
                >
                  {category.name}
                </button>
              ))}
            </div>
          ) : null}

          <div className="mt-4 grid grid-cols-2 gap-3 px-5">
            {filteredServices.map((service) => {
              const wide =
                filteredServices.length === 1 || service.id === flagshipId;

              if (wide) {
                return (
                  <button
                    key={service.id}
                    type="button"
                    onClick={() => openService(service)}
                    className="surface-card pressable col-span-2 flex items-stretch gap-3.5 p-2.5 text-left"
                  >
                    <div className="relative aspect-square w-[126px] flex-none overflow-hidden rounded-[18px] bg-panel">
                      {service.imageUrl ? (
                        <Image
                          src={service.imageUrl}
                          alt={service.name}
                          fill
                          sizes="126px"
                          className="object-cover"
                        />
                      ) : (
                        <span className="grid size-full place-items-center bg-panel-strong text-muted">
                          <BusinessPlaceholderIcon
                            businessType={tenant.businessType}
                            className="size-6"
                            strokeWidth={1.6}
                          />
                        </span>
                      )}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col justify-center py-1.5 pr-1.5">
                      <p className="eyebrow text-[9.5px]">
                        {service.categoryName ?? "Service"}
                      </p>
                      <h3 className="mt-1.5 text-[19px] font-semibold leading-[1.08] tracking-[-0.03em]">
                        {service.name}
                      </h3>
                      {service.description ? (
                        <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-snug text-muted">
                          {service.description}
                        </p>
                      ) : null}
                      <div className="mt-3 flex items-center justify-between">
                        <p className="tabular text-[13px] font-medium">
                          {formatDuration(service.durationMin)}
                          <span className="text-muted"> · </span>
                          <Price cents={service.priceCents} currency={tenant.currency} />
                        </p>
                        <span className="grid size-8 place-items-center rounded-full border border-line-strong text-ink">
                          <ArrowRight className="size-4" />
                        </span>
                      </div>
                    </div>
                  </button>
                );
              }

              return (
                <button
                  key={service.id}
                  type="button"
                  onClick={() => openService(service)}
                  className="surface-card pressable overflow-hidden text-left"
                >
                  <div className="relative aspect-[1/1.04] overflow-hidden bg-panel">
                    {service.imageUrl ? (
                      <Image
                        src={service.imageUrl}
                        alt={service.name}
                        fill
                        sizes="(max-width: 430px) 45vw, 190px"
                        className="object-cover"
                      />
                    ) : (
                      <span className="grid size-full place-items-center bg-panel-strong text-muted">
                        <BusinessPlaceholderIcon
                          businessType={tenant.businessType}
                          className="size-6"
                          strokeWidth={1.6}
                        />
                      </span>
                    )}
                    <span className="absolute right-2.5 top-2.5 grid size-8 place-items-center rounded-full bg-[var(--photo-chip)]/92 text-[var(--photo-chip-ink)] backdrop-blur-md">
                      <Plus className="size-4" strokeWidth={2.2} />
                    </span>
                  </div>
                  <div className="px-3.5 pb-4 pt-3">
                    <p className="eyebrow text-[9.5px]">
                      {service.categoryName ?? "Service"}
                    </p>
                    <h3 className="mt-1.5 text-[15.5px] font-semibold leading-tight tracking-[-0.02em]">
                      {service.name}
                    </h3>
                    <p className="tabular mt-1.5 text-[12.5px] text-muted">
                      {formatDuration(service.durationMin)} ·{" "}
                      <Price cents={service.priceCents} currency={tenant.currency} />
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {staff.length > 0 ? (
        <section className="mt-11">
          <div className="px-5">
            <p className="eyebrow">The team</p>
            <h2 className="mt-1.5 text-[24px] font-semibold tracking-[-0.035em]">
              {getTeamHeading(tenant.businessType)}
            </h2>
          </div>
          <div className="hide-scrollbar mt-4 flex gap-3 overflow-x-auto px-5 pb-1">
            {staff.map((member) => (
              <article key={member.id} className="w-[150px] flex-none">
                <div className="relative aspect-[4/5] overflow-hidden rounded-[22px] bg-panel">
                  {member.avatarUrl ? (
                    <Image
                      src={member.avatarUrl}
                      alt={member.name}
                      fill
                      sizes="150px"
                      className="object-cover grayscale contrast-[1.04]"
                    />
                  ) : (
                    <span className="grid size-full place-items-center bg-active text-[28px] font-semibold text-active-ink">
                      {member.name.trim().charAt(0).toUpperCase() || "A"}
                    </span>
                  )}
                </div>
                <p className="mt-2.5 text-[14px] font-semibold leading-tight tracking-[-0.015em]">
                  {member.name}
                </p>
                {member.title ? (
                  <p className="mt-1 text-[12px] leading-snug text-muted">
                    {member.title}
                  </p>
                ) : null}
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {gallery.length > 0 ? (
        <section className="mt-11 px-5">
          <Link
            href={`/${tenant.slug}/details`}
            className="surface-card pressable flex items-center justify-between gap-4 p-5"
          >
            <div className="min-w-0">
              <p className="eyebrow">Inside {tenant.name}</p>
              <h2 className="mt-1.5 text-[22px] font-semibold tracking-[-0.03em]">
                The details
              </h2>
              <p className="mt-1 text-[12.5px] leading-snug text-muted">
                A closer look inside {tenant.name}
              </p>
            </div>
            <span className="grid size-11 flex-none place-items-center rounded-full bg-active text-active-ink">
              <ArrowRight className="size-[18px]" />
            </span>
          </Link>
        </section>
      ) : null}

      {hasAddress || hasHours ? (
        <section className="mt-11 px-5">
          <div className="surface-card p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="eyebrow">Visit</p>
                <h2 className="mt-1.5 text-[22px] font-semibold tracking-[-0.03em]">
                  Come say hello
                </h2>
              </div>
              <TenantMark
                name={tenant.name}
                logoUrl={tenant.logoUrl}
                className="size-9 rounded-[12px] text-[14px]"
                sizes="36px"
              />
            </div>

            <dl className="mt-5 space-y-2.5 text-[13.5px]">
              {hasAddress ? (
                <div className="flex items-start justify-between gap-6">
                  <dt className="text-muted">Address</dt>
                  <dd className="text-right font-medium leading-snug">
                    {tenant.addressLine}
                    {tenant.addressLine && tenant.city ? <br /> : null}
                    {tenant.city}
                  </dd>
                </div>
              ) : null}
              {hasHours
                ? hoursRows.map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between gap-6 border-t border-line pt-2.5"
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
                  ))
                : null}
            </dl>

            {hasAddress ? (
              <a
                href={mapsUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-secondary mt-5 w-full"
              >
                <MapPin className="size-[17px]" />
                Get directions
              </a>
            ) : null}
          </div>
        </section>
      ) : null}

      <div className="h-32" aria-hidden="true" />

      <ServiceSheet
        service={sheetService}
        currency={tenant.currency}
        businessType={tenant.businessType}
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        onBook={handleBook}
      />
    </main>

      <div
        className={cn(
          "pointer-events-none fixed inset-x-0 top-0 z-30 mx-auto flex max-w-[430px] justify-end px-5 pt-[calc(14px+env(safe-area-inset-top))]",
          showCompactBook && "pointer-events-auto",
        )}
      >
        <Link
          href={`/${tenant.slug}/book`}
          tabIndex={showCompactBook ? 0 : -1}
          aria-hidden={!showCompactBook}
          className={cn(
            "btn btn-primary h-11 min-h-0 gap-1.5 px-4 text-[13px] shadow-[var(--shadow-card)] backdrop-blur-md transition-all duration-300 ease-out",
            showCompactBook
              ? "translate-y-0 scale-100 bg-active/85 opacity-100"
              : "pointer-events-none -translate-y-2 scale-90 opacity-0",
          )}
        >
          Book
          <ArrowRight className="size-4" />
        </Link>
      </div>
    </>
  );
}
