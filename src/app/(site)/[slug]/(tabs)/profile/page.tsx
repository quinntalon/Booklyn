import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ProfileScreen } from "@/components/customer/profile-screen";
import { getStorefront } from "@/lib/data/storefront";

export const metadata: Metadata = {
  title: "Profile",
};

export default async function ProfilePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const storefront = await getStorefront(slug);
  if (!storefront) notFound();
  return <ProfileScreen tenant={storefront.tenant} hours={storefront.hours} />;
}
