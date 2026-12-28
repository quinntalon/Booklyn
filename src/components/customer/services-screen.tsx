"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ChevronRight, Clock3, Search, X } from "lucide-react";
import { formatDuration } from "@/lib/booking";
import type { Storefront, StorefrontService } from "@/lib/storefront-types";
import { Price } from "@/components/price";
import { ThemeToggle } from "@/components/theme-toggle";
import { ServiceSheet } from "@/components/customer/service-sheet";
import { BusinessPlaceholderIcon } from "@/components/business-icon";

export function ServicesScreen({ storefront }: { storefront: Storefront }) {
  const { tenant, categories, services } = storefront;
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("all");
  const [sheetService, setSheetService] = useState<StorefrontService | null>(
    null,
  );
  const [sheetOpen, setSheetOpen] = useState(false);

  const usedCategories = categories.filter((category) =>
    services.some((service) => service.categoryId === category.id),
  );
  const normalizedQuery = query.trim().toLowerCase();
  const filteredServices = services.filter((service) => {
    const matchesCategory =
      activeCategory === "all" || service.categoryId === activeCategory;
    const matchesQuery =
      normalizedQuery.length === 0 ||
      `${service.name} ${service.description} ${service.categoryName ?? ""}`
        .toLowerCase()
        .includes(normalizedQuery);
    return matchesCategory && matchesQuery;
  });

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
    <main className="animate-screen">
      <header className="flex items-start justify-between gap-4 px-5 pt-[calc(20px+env(safe-area-inset-top))]">
        <div>
          <p className="eyebrow">Menu</p>
          <h1 className="mt-2 text-[36px] font-semibold leading-[1] tracking-[-0.045em]">
            Services
          </h1>
        </div>
        <ThemeToggle />
      </header>

      <p className="mt-3 px-5 text-[14px] leading-relaxed text-muted">
        Browse the full menu at {tenant.name}. Prices are settled in person —
        nothing to pay today.
      </p>

      <div className="mt-5 px-5">
        <div className="flex h-13 items-center gap-2.5 rounded-full border border-line bg-surface px-4">
          <Search className="size-[18px] flex-none text-muted" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search services"
            aria-label="Search services"
            className="h-full min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-faint [&::-webkit-search-cancel-button]:hidden"
          />
          {query.length > 0 ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="grid size-7 flex-none place-items-center rounded-full bg-panel text-muted transition-transform active:scale-90"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>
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

      <div className="mt-4 space-y-3 px-5">
        {filteredServices.map((service) => (
          <button
            key={service.id}
            type="button"
            onClick={() => openService(service)}
            className="surface-card pressable flex w-full items-stretch gap-3.5 p-2.5 text-left"
          >
            <div className="relative w-[100px] flex-none self-stretch overflow-hidden rounded-[18px] bg-panel">
              {service.imageUrl ? (
                <Image
                  src={service.imageUrl}
                  alt={service.name}
                  fill
                  sizes="100px"
                  className="object-cover"
                />
              ) : (
                <span className="grid size-full place-items-center bg-panel-strong text-muted">
                  <BusinessPlaceholderIcon
                    businessType={tenant.businessType}
                    className="size-5"
                    strokeWidth={1.6}
                  />
                </span>
              )}
            </div>
            <div className="flex min-w-0 flex-1 flex-col justify-center py-1.5 pr-1">
              <p className="eyebrow text-[9.5px]">
                {service.categoryName ?? "Service"}
              </p>
              <h2 className="mt-1.5 text-[16.5px] font-semibold leading-tight tracking-[-0.02em]">
                {service.name}
              </h2>
              {service.description ? (
                <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-snug text-muted">
                  {service.description}
                </p>
              ) : null}
              <div className="mt-3 flex items-center justify-between gap-2">
                <p className="tabular inline-flex items-center gap-1.5 text-[12.5px] font-medium">
                  <Clock3 className="size-3.5 text-muted" />
                  {formatDuration(service.durationMin)}
                  <span className="text-muted">·</span>
                  <Price cents={service.priceCents} currency={tenant.currency} />
                </p>
                <span className="grid size-7 flex-none place-items-center rounded-full text-muted">
                  <ChevronRight className="size-4" />
                </span>
              </div>
            </div>
          </button>
        ))}

        {filteredServices.length === 0 ? (
          <div className="surface-card mt-2 flex flex-col items-center px-6 py-10 text-center">
            <span className="grid size-12 place-items-center rounded-[18px] bg-panel text-muted">
              <Search className="size-5" />
            </span>
            <h2 className="mt-4 text-[17px] font-semibold tracking-[-0.02em]">
              Nothing matches that
            </h2>
            <p className="mt-1.5 max-w-[240px] text-[13px] leading-relaxed text-muted">
              Try a different search or clear the filters to see the full menu.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setActiveCategory("all");
              }}
              className="btn btn-secondary mt-5 h-11 min-h-0 px-5 text-[13.5px]"
            >
              Clear filters
            </button>
          </div>
        ) : null}
      </div>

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
  );
}
