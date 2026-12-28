import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublishedTenantBySlug } from "@/lib/data/tenants";
import { accentForTheme, isMonochromeAccent } from "@/lib/color";
import { TenantThemeSync } from "@/components/customer/tenant-theme-sync";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const tenant = await getPublishedTenantBySlug(slug);
  if (!tenant) return {};
  return {
    title: {
      default: `${tenant.name} — Book an appointment`,
      template: `%s · ${tenant.name}`,
    },
    description: tenant.description || `Book an appointment with ${tenant.name}.`,
    applicationName: tenant.name,
    manifest: `/${tenant.slug}/manifest.webmanifest`,
    icons: {
      icon: [
        { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
        { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
      apple: [
        { url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
      ],
    },
    appleWebApp: {
      capable: true,
      title: tenant.name,
      statusBarStyle: "default",
    },
  };
}

export default async function TenantLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const tenant = await getPublishedTenantBySlug(slug);
  if (!tenant) notFound();

  const style = {
    "--tenant-accent": tenant.accentColor,
    "--tenant-accent-light": accentForTheme(tenant.accentColor, "light"),
    "--tenant-accent-dark": accentForTheme(tenant.accentColor, "dark"),
  } as CSSProperties;

  return (
    <div
      className="tenant-scope contents"
      style={style}
      data-adaptive-nav={tenant.adaptiveNav ? "true" : "false"}
      data-mono-accent={isMonochromeAccent(tenant.accentColor) ? "true" : "false"}
    >
      <TenantThemeSync defaultTheme={tenant.defaultTheme} />
      {children}
    </div>
  );
}
