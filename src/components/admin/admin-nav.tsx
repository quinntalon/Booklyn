"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartIcon, GridIcon, HomeIcon, PeopleIcon, SettingsIcon } from "@/components/nav-icons";
import { cn } from "@/lib/cn";

export function AdminNav({ slug }: { slug: string }) {
  const pathname = usePathname() ?? "";
  const base = `/app/${slug}`;
  const tabs = [
    { href: base, label: "Overview", icon: HomeIcon, exact: true },
    { href: `${base}/services`, label: "Services", icon: GridIcon, exact: false },
    { href: `${base}/team`, label: "Team", icon: PeopleIcon, exact: false },
    { href: `${base}/storefront`, label: "Storefront", icon: ChartIcon, exact: false },
    { href: `${base}/settings`, label: "Settings", icon: SettingsIcon, exact: false },
  ];

  return (
    <nav
      aria-label="Admin"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-[430px] px-4 pb-[calc(12px+env(safe-area-inset-bottom))]"
    >
      <div className="pointer-events-auto mx-auto flex w-fit items-center gap-2 rounded-full bg-[var(--nav-bg)] p-2 shadow-[var(--nav-shadow)]">
        {tabs.map((tab) => {
          const active = tab.exact
            ? pathname === tab.href
            : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-label={tab.label}
              title={tab.label}
              aria-current={active ? "page" : undefined}
              className="group flex items-center justify-center rounded-full outline-offset-2"
            >
              <span
                className={cn(
                  "flex h-12 w-12 items-center justify-center rounded-full transition-colors duration-300 ease-out",
                  active
                    ? "bg-[var(--nav-accent)] text-[var(--nav-accent-ink)]"
                    : "bg-[var(--nav-item)] text-[var(--nav-ink)] group-hover:bg-[var(--nav-item-hover)] group-active:bg-[var(--nav-item-press)]",
                )}
              >
                <Icon className="size-[21px]" filled={active} />
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
