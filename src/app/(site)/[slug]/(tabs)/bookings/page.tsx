import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { BookingsScreen } from "@/components/customer/bookings-screen";
import { getStorefront } from "@/lib/data/storefront";

export const metadata: Metadata = {
  title: "Bookings",
};

export default async function BookingsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const storefront = await getStorefront(slug);
  if (!storefront) notFound();
  return (
    <BookingsScreen
      tenant={storefront.tenant}
      todayISO={storefront.todayISO}
    />
  );
}
