import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { LogoMark } from "@/components/logo-mark";
import { AppFrame } from "@/components/app-frame";
import { getFirstPublishedTenantSlug } from "@/lib/data/tenants";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function Home() {
  const slug = await getFirstPublishedTenantSlug();
  if (slug) redirect(`/${slug}`);

  return (
    <AppFrame>
      <main className="flex min-h-dvh flex-col items-center justify-center px-8 py-16 text-center">
        <LogoMark className="size-12 rounded-[16px]" />
        <p className="eyebrow mt-6">Aster Booking</p>
        <h1 className="mt-2 text-[30px] font-semibold leading-[1.05] tracking-[-0.04em]">
          No studio pages yet.
        </h1>
        <p className="mt-3 max-w-[280px] text-[14px] leading-relaxed text-muted">
          Publish a business from the admin app and its public booking page
          will show up here.
        </p>
        <Link href="/login" className="btn btn-primary mt-6">
          Open admin
          <ArrowRight className="size-[18px]" />
        </Link>
      </main>
    </AppFrame>
  );
}
