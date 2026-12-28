"use client";

import { useState } from "react";
import Image from "next/image";
import { Check, Clock3, Plus, ShieldCheck, X } from "lucide-react";
import { Drawer } from "vaul";
import {
  formatDuration,
  getBookingTotals,
  getSelectedAddons,
} from "@/lib/booking";
import type { StorefrontService } from "@/lib/storefront-types";
import { cn } from "@/lib/cn";
import { Price } from "@/components/price";
import { BusinessPlaceholderIcon } from "@/components/business-icon";

interface ServiceSheetProps {
  service: StorefrontService | null;
  currency: string;
  businessType: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onBook: (service: StorefrontService, addonIds: string[]) => void;
}

export function ServiceSheet({
  service,
  currency,
  businessType,
  open,
  onOpenChange,
  onBook,
}: ServiceSheetProps) {
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const openKey = `${open}:${service?.id ?? ""}`;
  const [lastOpenKey, setLastOpenKey] = useState(openKey);
  if (openKey !== lastOpenKey) {
    setLastOpenKey(openKey);
    if (open) setAddonIds([]);
  }

  const selectedAddons = service ? getSelectedAddons(service, addonIds) : [];
  const totals = getBookingTotals(service, selectedAddons);

  function toggleAddon(addonId: string) {
    setAddonIds((current) =>
      current.includes(addonId)
        ? current.filter((id) => id !== addonId)
        : [...current, addonId],
    );
  }

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} shouldScaleBackground={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[2px]" />
        <Drawer.Content className="drawer-content">
          {service ? (
            <>
              <Drawer.Handle className="mx-auto mb-2 mt-3 h-1.5 w-10 rounded-full bg-line-strong" />
              <Drawer.Title className="sr-only">{service.name}</Drawer.Title>
              <Drawer.Description className="sr-only">
                {service.description || service.name}
              </Drawer.Description>

              <div className="relative mx-4 mt-1 overflow-hidden rounded-[22px] bg-panel">
                <div className="relative aspect-[16/10]">
                  {service.imageUrl ? (
                    <Image
                      src={service.imageUrl}
                      alt={service.name}
                      fill
                      sizes="(max-width: 430px) 100vw, 400px"
                      className="object-cover"
                    />
                  ) : (
                    <span className="grid size-full place-items-center bg-panel-strong text-muted">
                      <BusinessPlaceholderIcon
                        businessType={businessType}
                        className="size-8"
                        strokeWidth={1.6}
                      />
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  aria-label="Close"
                  className="absolute right-3 top-3 grid size-9 place-items-center rounded-full bg-[var(--photo-chip)]/92 text-[var(--photo-chip-ink)] backdrop-blur-md transition-transform active:scale-90"
                >
                  <X className="size-4" strokeWidth={2.2} />
                </button>
              </div>

              <div className="px-5 pt-4">
                <p className="eyebrow text-[9.5px]">
                  {service.categoryName ?? "Service"} · from{" "}
                  <Price cents={service.priceCents} currency={currency} />
                </p>
                <h2 className="mt-1.5 text-[24px] font-semibold leading-[1.08] tracking-[-0.035em]">
                  {service.name}
                </h2>
                {service.description ? (
                  <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
                    {service.description}
                  </p>
                ) : null}

                <div className="mt-3.5 flex flex-wrap gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-panel px-3 py-1.5 text-[12px] font-medium">
                    <Clock3 className="size-3.5 text-muted" />
                    {formatDuration(service.durationMin)}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-panel px-3 py-1.5 text-[12px] font-medium">
                    <ShieldCheck className="size-3.5 text-muted" />
                    No prepayment
                  </span>
                </div>

                {service.addons.length > 0 ? (
                  <div className="mt-5">
                    <div className="flex items-baseline justify-between">
                      <h3 className="text-[14px] font-semibold tracking-[-0.015em]">
                        Make it extra
                      </h3>
                      <span className="text-[11.5px] text-muted">Optional</span>
                    </div>
                    <div className="mt-2.5 space-y-2">
                      {service.addons.map((addon) => {
                        const active = addonIds.includes(addon.id);
                        return (
                          <button
                            key={addon.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => toggleAddon(addon.id)}
                            className={cn(
                              "pressable flex w-full items-center gap-3 rounded-[16px] border px-3.5 py-3 text-left transition-colors",
                              active
                                ? "border-active bg-active/10"
                                : "border-line bg-panel",
                            )}
                          >
                            <span
                              className={cn(
                                "grid size-[18px] flex-none place-items-center rounded-[6px] border transition-colors",
                                active
                                  ? "border-active bg-active text-active-ink"
                                  : "border-line-strong bg-surface text-transparent",
                              )}
                            >
                              {active ? (
                                <Check className="size-3" strokeWidth={3} />
                              ) : (
                                <Plus className="size-3" strokeWidth={2.4} />
                              )}
                            </span>
                            <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium">
                              {addon.name}
                            </span>
                            <span className="tabular flex-none text-[11.5px] text-muted">
                              {addon.durationMin > 0
                                ? `+${addon.durationMin} min · `
                                : ""}
                              +<Price cents={addon.priceCents} currency={currency} />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="sticky bottom-0 mt-5 border-t border-line bg-raised/95 px-5 pb-[calc(18px+env(safe-area-inset-bottom))] pt-3.5 backdrop-blur-md">
                <div className="mb-2.5 flex items-center justify-between gap-3">
                  <p className="text-[12px] leading-snug text-muted">
                    Total · {formatDuration(totals.durationMin)} · pay in person
                  </p>
                  <p className="tabular text-[19px] font-semibold tracking-[-0.02em]">
                    <Price cents={totals.totalCents} currency={currency} />
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onBook(service, addonIds)}
                  className="btn btn-primary w-full"
                >
                  Book this service
                  <span aria-hidden="true">→</span>
                </button>
              </div>
            </>
          ) : null}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
