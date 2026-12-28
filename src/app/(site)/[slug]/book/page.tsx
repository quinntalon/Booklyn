import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ArrowRight } from "lucide-react";
import { BookingScreen } from "@/components/customer/booking-screen";
import { fetchAvailability } from "@/lib/availability";
import { addDaysISO, minISO } from "@/lib/booking";
import { getStorefront } from "@/lib/data/storefront";
import { firstOpenDate } from "@/lib/hours";
import {
  BOOKING_STRIP_DAYS,
  type AvailabilityResponse,
} from "@/lib/storefront-types";

export const metadata: Metadata = {
  title: "Book an appointment",
};

export default async function BookPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    service?: string | string[];
    addons?: string | string[];
  }>;
}) {
  await connection();
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const storefront = await getStorefront(slug);
  if (!storefront) notFound();

  const { tenant, services, hours, todayISO } = storefront;
  if (services.length === 0) {
    return (
      <main className="animate-screen px-5 pb-10 pt-[calc(16px+env(safe-area-inset-top))]">
        <div className="surface-card mt-8 flex flex-col items-center px-6 py-10 text-center">
          <p className="eyebrow">Booking</p>
          <h1 className="mt-2 text-[24px] font-semibold tracking-[-0.03em]">
            Nothing bookable yet
          </h1>
          <p className="mt-2 max-w-[260px] text-[13.5px] leading-relaxed text-muted">
            {tenant.name} hasn&apos;t published any services yet. Check back
            soon or call the studio.
          </p>
          <Link href={`/${tenant.slug}`} className="btn btn-primary mt-5 px-6">
            Back to {tenant.name}
            <ArrowRight className="size-4" />
          </Link>
        </div>
      </main>
    );
  }

  const requestedService =
    typeof query.service === "string" ? query.service : null;
  const service =
    services.find((item) => item.id === requestedService) ?? services[0];
  const addonsRaw = typeof query.addons === "string" ? query.addons : "";
  const addonIds = Array.from(
    new Set(
      addonsRaw
        .split(",")
        .map((id) => id.trim())
        .filter((id) => service.addons.some((addon) => addon.id === id)),
    ),
  );

  const maxDateISO = addDaysISO(todayISO, tenant.maxAdvanceDays);
  const stripStart = minISO(firstOpenDate(hours, todayISO), maxDateISO);
  const stripEnd = minISO(
    addDaysISO(stripStart, BOOKING_STRIP_DAYS - 1),
    maxDateISO,
  );

  let initialAvailability: AvailabilityResponse | null = null;
  try {
    initialAvailability = await fetchAvailability({
      slug: tenant.slug,
      serviceId: service.id,
      addonIds,
      staffId: null,
      from: stripStart,
      to: stripEnd,
    });
  } catch {
    // The client retries availability on mount when server prefetch fails.
    initialAvailability = null;
  }

  return (
    <BookingScreen
      storefront={storefront}
      initialServiceId={service.id}
      initialAddonIds={addonIds}
      initialAvailability={initialAvailability}
    />
  );
}
