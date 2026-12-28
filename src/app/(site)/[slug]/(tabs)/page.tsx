import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { HomeScreen } from "@/components/customer/home-screen";
import { getStorefront } from "@/lib/data/storefront";

export const metadata: Metadata = {
  title: "Book an appointment",
};

export default async function TenantHomePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const storefront = await getStorefront(slug);
  if (!storefront) notFound();
  return <HomeScreen storefront={storefront} />;
}
