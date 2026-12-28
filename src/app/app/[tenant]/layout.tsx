import type { CSSProperties } from "react";
import { requireTenant } from "@/lib/auth/guards";
import { accentForTheme, isMonochromeAccent } from "@/lib/color";
import { AdminNav } from "@/components/admin/admin-nav";

export default async function TenantAdminLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ tenant: string }>;
}) {
  const { tenant: slug } = await params;
  const { tenant } = await requireTenant(slug);

  return (
    <div
      className="tenant-scope min-h-dvh"
      data-adaptive-nav={tenant.adaptiveNav ? "true" : "false"}
      data-mono-accent={isMonochromeAccent(tenant.accentColor) ? "true" : "false"}
      style={
        {
          "--tenant-accent": tenant.accentColor,
          "--tenant-accent-light": accentForTheme(tenant.accentColor, "light"),
          "--tenant-accent-dark": accentForTheme(tenant.accentColor, "dark"),
        } as CSSProperties
      }
    >
      {children}
      <AdminNav slug={tenant.slug} />
    </div>
  );
}
