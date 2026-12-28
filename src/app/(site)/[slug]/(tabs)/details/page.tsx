import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { DetailsScreen } from "@/components/customer/details-screen";
import { getStorefront } from "@/lib/data/storefront";

export const metadata: Metadata = {
  title: "The details",
};

export default async function DetailsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const storefront = await getStorefront(slug);
  if (!storefront || storefront.gallery.length === 0) notFound();
  return <DetailsScreen storefront={storefront} />;
}
