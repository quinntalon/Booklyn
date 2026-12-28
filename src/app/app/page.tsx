import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ChevronRight, Plus } from "lucide-react";
import { requireUser } from "@/lib/auth/guards";
import { listTenantsForUser } from "@/lib/data/tenants";
import { signOutAction } from "@/lib/auth/actions";
import { LogoMark } from "@/components/logo-mark";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/cn";

export const metadata: Metadata = {
  title: "Your businesses",
};

const STATUS_LABEL: Record<string, string> = {
  published: "Live",
  draft: "Draft",
  suspended: "Suspended",
};

export default async function BusinessesPage() {
  const user = await requireUser("/app");
  const tenants = await listTenantsForUser(user.id);
  const firstName = user.fullName.trim().split(/\s+/)[0] || "there";

  return (
    <main className="min-h-dvh px-5 pb-12 pt-[calc(20px+env(safe-area-inset-top))]">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <LogoMark className="size-9 rounded-[12px]" />
          <span className="eyebrow">Aster Booking</span>
        </div>
        <ThemeToggle className="size-10 border-0" />
      </div>

      <div className="mt-8 animate-screen">
        <h1 className="text-[32px] font-semibold leading-[1.04] tracking-[-0.045em]">
          Hi, {firstName}.
        </h1>
        <p className="mt-2 text-[15px] leading-relaxed text-muted">
          {tenants.length === 0
            ? "Let’s set up your first business and get your booking page live."
            : "Pick a business to manage, or start another one."}
        </p>
      </div>

      {tenants.length === 0 ? (
        <div className="mt-8 rounded-[24px] border border-dashed border-line-strong bg-surface px-5 py-8 text-center">
          <div className="mx-auto grid size-12 place-items-center rounded-[16px] bg-panel text-muted">
            <Plus className="size-5" strokeWidth={1.9} />
          </div>
          <p className="mt-4 text-[17px] font-semibold tracking-[-0.02em]">No businesses yet</p>
          <p className="mx-auto mt-1.5 max-w-[250px] text-[13.5px] leading-relaxed text-muted">
            The setup takes about two minutes: name, contact details, brand color,
            and your first service.
          </p>
          <Link href="/app/new" className="btn btn-primary mt-5 w-full">
            Create your business
            <ArrowRight className="size-[18px]" />
          </Link>
        </div>
      ) : (
        <ul className="mt-7 flex flex-col gap-3">
          {tenants.map((tenant) => (
            <li key={tenant.id}>
              <Link
                href={`/app/${tenant.slug}`}
                className="surface-card pressable flex items-center gap-3.5 p-3"
              >
                <span className="relative block size-[62px] flex-none overflow-hidden rounded-[18px] bg-panel">
                  {tenant.coverUrl ? (
                    <Image
                      src={tenant.coverUrl}
                      alt=""
                      fill
                      sizes="62px"
                      className="object-cover"
                    />
                  ) : (
                    <span
                      className="grid size-full place-items-center text-[22px] font-semibold text-[#f6f4ef]"
                      style={{ background: tenant.accentColor }}
                    >
                      {tenant.name.trim().charAt(0).toUpperCase()}
                    </span>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-[16px] font-semibold tracking-[-0.02em]">
                      {tenant.name}
                    </span>
                  </span>
                  <span className="mt-0.5 block truncate text-[12.5px] text-muted">
                    /{tenant.slug}
                  </span>
                  <span
                    className={cn(
                      "mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.08em]",
                      tenant.status === "published"
                        ? "bg-success/12 text-success"
                        : tenant.status === "suspended"
                          ? "bg-danger/12 text-danger"
                          : "bg-panel text-muted",
                    )}
                  >
                    <span
                      className={cn(
                        "size-1.5 rounded-full",
                        tenant.status === "published"
                          ? "bg-success"
                          : tenant.status === "suspended"
                            ? "bg-danger"
                            : "bg-faint",
                      )}
                    />
                    {STATUS_LABEL[tenant.status] ?? tenant.status}
                  </span>
                </span>
                <ChevronRight className="size-[18px] flex-none text-faint" />
              </Link>
            </li>
          ))}
        </ul>
      )}

      {tenants.length > 0 ? (
        <Link href="/app/new" className="btn btn-secondary mt-4 w-full">
          <Plus className="size-[18px]" />
          Add another business
        </Link>
      ) : null}

      <div className="mt-10 border-t border-line pt-5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-[13.5px] font-medium">{user.fullName || "Owner"}</p>
            <p className="truncate text-[12.5px] text-muted">{user.email}</p>
          </div>
          <form action={signOutAction}>
            <button type="submit" className="btn btn-quiet h-10 min-h-0 px-4 text-[13px] text-muted">
              Sign out
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
