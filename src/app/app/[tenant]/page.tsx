import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowUpRight,
  CalendarCheck2,
  CalendarDays,
  Check,
  Circle,
  Clock3,
  ExternalLink,
  LayoutGrid,
  UsersRound,
} from "lucide-react";
import { requireTenant } from "@/lib/auth/guards";
import { getSetupSummary } from "@/lib/data/admin";
import { publishAction, unpublishAction } from "./actions";
import { ActionForm } from "@/components/admin/action-form";
import { ThemeToggle } from "@/components/theme-toggle";
import { BUSINESS_TYPES } from "@/lib/data/types";
import { BusinessPlaceholderIcon } from "@/components/business-icon";
import { cn } from "@/lib/cn";

export const metadata: Metadata = {
  title: "Overview",
};

const CHECKLIST_LINKS: Record<string, { href: string; label: string }> = {
  storefront: { href: "settings", label: "Edit details" },
  service: { href: "services", label: "Services" },
  staff: { href: "team", label: "Team" },
  availability: { href: "team", label: "Team" },
};

const CHECKLIST_LABELS: Record<string, string> = {
  storefront: "Business details",
  service: "At least one active service",
  staff: "A team member assigned to a service",
  availability: "Weekly working hours",
};

export default async function DashboardPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant: slug } = await params;
  const { user, tenant } = await requireTenant(slug);
  const summary = await getSetupSummary(user.id, tenant.id);
  const base = `/app/${tenant.slug}`;
  const published = tenant.status === "published";
  const allOk = summary.checklist.every((item) => item.ok);
  const typeLabel =
    BUSINESS_TYPES.find((type) => type.id === tenant.businessType)?.label ?? "Business";

  return (
    <main className="min-h-dvh pb-32">
      <header className="flex items-start gap-3 px-5 pb-2 pt-[calc(18px+env(safe-area-inset-top))]">
        <div className="min-w-0 flex-1">
          <p className="eyebrow">{typeLabel}</p>
          <h1 className="mt-1 truncate text-[26px] font-semibold leading-[1.08] tracking-[-0.04em]">
            {tenant.name}
          </h1>
        </div>
        <Link
          href="/app"
          aria-label="Switch business"
          title="Switch business"
          className="icon-btn size-10"
        >
          <LayoutGrid className="size-[18px]" strokeWidth={1.9} />
        </Link>
        <ThemeToggle className="size-10" />
      </header>

      <div className="flex flex-col gap-4 px-5 pt-4">
        <section
          className={cn(
            "surface-card animate-screen relative overflow-hidden p-5",
            published && "border-success/30",
          )}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-14 -top-16 size-44 rounded-full opacity-20 blur-2xl"
            style={{ background: "var(--accent)" }}
          />
          <div className="relative flex items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.09em]",
                published ? "bg-success/12 text-success" : "bg-panel text-muted",
              )}
            >
              <span
                className={cn("size-1.5 rounded-full", published ? "bg-success" : "bg-faint")}
              />
              {published ? "Live" : tenant.status === "suspended" ? "Suspended" : "Private draft"}
            </span>
          </div>
          <h2 className="relative mt-3 text-[21px] font-semibold leading-[1.12] tracking-[-0.03em]">
            {published ? "Your booking page is live." : "Your page is private for now."}
          </h2>
          <p className="relative mt-1.5 text-[13.5px] leading-relaxed text-muted">
            {published
              ? "Customers can open your link, browse services and see your team."
              : "Visitors get a 404 until you publish. Complete the checklist to unlock it."}
          </p>
          <p className="relative mt-3 inline-flex items-center rounded-full bg-panel px-3 py-1.5 font-mono text-[12.5px] text-ink">
            /{tenant.slug}
          </p>
          <div className="relative mt-4 flex gap-2">
            {published ? (
              <Link
                href={`/${tenant.slug}`}
                target="_blank"
                className="btn btn-primary h-11 min-h-0 flex-1 text-[13.5px]"
              >
                Open public page
                <ExternalLink className="size-4" strokeWidth={2} />
              </Link>
            ) : null}
            <Link
              href={`${base}/storefront`}
              className={cn(
                "btn h-11 min-h-0 text-[13.5px]",
                published ? "btn-secondary flex-none px-4" : "btn-primary flex-1",
              )}
            >
              {published ? "Branding" : "Customize storefront"}
            </Link>
          </div>
        </section>

        <section className="surface-card p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-semibold tracking-[-0.02em]">Setup checklist</h2>
            <span className="text-[12px] font-medium text-muted tabular">
              {summary.checklist.filter((item) => item.ok).length}/{summary.checklist.length}
            </span>
          </div>
          <ul className="mt-3 flex flex-col gap-1.5">
            {summary.checklist.map((item) => {
              const link = CHECKLIST_LINKS[item.item];
              return (
                <li
                  key={item.item}
                  className="flex items-center gap-3 rounded-[16px] bg-panel px-3.5 py-3"
                >
                  <span
                    className={cn(
                      "grid size-6 flex-none place-items-center rounded-full",
                      item.ok ? "bg-success text-[#f6f4ef]" : "bg-surface text-faint",
                    )}
                  >
                    {item.ok ? (
                      <Check className="size-3.5" strokeWidth={2.8} />
                    ) : (
                      <Circle className="size-3" strokeWidth={2} />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p
                      className={cn(
                        "text-[13.5px] font-medium leading-snug",
                        item.ok ? "text-muted line-through decoration-line-strong" : "text-ink",
                      )}
                    >
                      {CHECKLIST_LABELS[item.item] ?? item.item}
                    </p>
                    {!item.ok ? (
                      <p className="mt-0.5 text-[12px] leading-snug text-muted">{item.hint}</p>
                    ) : null}
                  </div>
                  {!item.ok && link ? (
                    <Link
                      href={`${base}/${link.href}`}
                      className="flex-none rounded-full px-2.5 py-1.5 text-[12px] font-semibold text-ink"
                      style={{ background: "color-mix(in srgb, var(--accent) 14%, transparent)" }}
                    >
                      {link.label}
                    </Link>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <div className="mt-4">
            {!published ? (
              <ActionForm
                action={publishAction}
                submitLabel="Publish booking page"
                pendingLabel="Publishing…"
                submitClassName={cn(
                  "btn w-full",
                  allOk ? "btn-primary" : "btn-secondary opacity-60",
                )}
              >
                <input type="hidden" name="slug" value={tenant.slug} />
              </ActionForm>
            ) : (
              <ActionForm
                action={unpublishAction}
                submitLabel="Unpublish page"
                pendingLabel="Unpublishing…"
                submitClassName="btn btn-secondary w-full"
              >
                <input type="hidden" name="slug" value={tenant.slug} />
              </ActionForm>
            )}
          </div>
        </section>

        <div className="grid grid-cols-3 gap-2.5">
          {[
            {
              href: `${base}/services`,
              label: "Services",
              value: summary.activeServices,
              icon: (
                <BusinessPlaceholderIcon
                  businessType={tenant.businessType}
                  className="size-[17px] text-accent"
                  strokeWidth={1.9}
                />
              ),
            },
            {
              href: `${base}/team`,
              label: "Team",
              value: summary.activeStaff,
              icon: <UsersRound className="size-[17px] text-accent" strokeWidth={1.9} />,
            },
            {
              href: `${base}/team`,
              label: "Weekly blocks",
              value: summary.availabilityBlocks,
              icon: <Clock3 className="size-[17px] text-accent" strokeWidth={1.9} />,
            },
          ].map((stat) => {
            return (
              <Link
                key={stat.label}
                href={stat.href}
                className="surface-card pressable flex flex-col gap-2 p-3.5"
              >
                {stat.icon}
                <span className="text-[24px] font-semibold leading-none tracking-[-0.04em] tabular">
                  {stat.value}
                </span>
                <span className="text-[11.5px] font-medium leading-tight text-muted">
                  {stat.label}
                </span>
              </Link>
            );
          })}
        </div>

        <section className="overflow-hidden rounded-[24px] border border-line bg-surface">
          {[
            {
              href: `${base}/calendar`,
              title: "Calendar",
              note: "Day view of appointments",
              icon: CalendarDays,
            },
            {
              href: `${base}/bookings`,
              title: "Bookings",
              note: "Upcoming and past appointments",
              icon: CalendarCheck2,
            },
          ].map((row, index) => {
            const Icon = row.icon;
            return (
              <Link
                key={row.href}
                href={row.href}
                className={cn(
                  "flex items-center gap-3.5 px-4 py-3.5 active:bg-panel",
                  index > 0 && "border-t border-line",
                )}
              >
                <span className="grid size-9 flex-none place-items-center rounded-[12px] bg-panel text-muted">
                  <Icon className="size-[17px]" strokeWidth={1.9} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-medium">{row.title}</span>
                  <span className="block text-[12px] text-muted">{row.note}</span>
                </span>
                <ArrowUpRight className="size-4 flex-none text-faint" />
              </Link>
            );
          })}
        </section>

        <Link
          href={`${base}/settings`}
          className="surface-card pressable flex items-center justify-between px-4 py-3.5"
        >
          <div>
            <p className="text-[14px] font-medium">Settings, QR & share</p>
            <p className="text-[12px] text-muted">Business details, booking rules, closures</p>
          </div>
          <ArrowUpRight className="size-4 flex-none text-faint" />
        </Link>
      </div>
    </main>
  );
}
