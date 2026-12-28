import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ServicesScreen } from "@/components/customer/services-screen";
import { getStorefront } from "@/lib/data/storefront";

export const metadata: Metadata = {
  title: "Services",
};

export default async function ServicesPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const storefront = await getStorefront(slug);
  if (!storefront) notFound();
  return <ServicesScreen storefront={storefront} />;
}
