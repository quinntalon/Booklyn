import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ChevronRight, Plus, UsersRound } from "lucide-react";
import { requireTenant } from "@/lib/auth/guards";
import { getTeamData } from "@/lib/data/admin";
import { formatDurationMinutes } from "@/lib/format";
import { AdminHeader } from "@/components/admin/admin-header";
import { cn } from "@/lib/cn";

export const metadata: Metadata = {
  title: "Team",
};

export default async function TeamPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant: slug } = await params;
  const { user, tenant } = await requireTenant(slug);
  const team = await getTeamData(user.id, tenant.id);
  const base = `/app/${tenant.slug}/team`;

  return (
    <main className="min-h-dvh pb-32">
      <AdminHeader
        eyebrow={tenant.name}
        title="Team"
        actions={
          <Link href={`${base}/new`} aria-label="Add team member" className="icon-btn size-10">
            <Plus className="size-[18px]" strokeWidth={2} />
          </Link>
        }
      />

      <div className="flex flex-col gap-3 px-5 pt-4">
        {team.length === 0 ? (
          <div className="rounded-[24px] border border-dashed border-line-strong bg-surface px-5 py-8 text-center">
            <div className="mx-auto grid size-12 place-items-center rounded-[16px] bg-panel text-muted">
              <UsersRound className="size-5" strokeWidth={1.9} />
            </div>
            <p className="mt-4 text-[16px] font-semibold tracking-[-0.02em]">No team members yet</p>
            <p className="mx-auto mt-1.5 max-w-[260px] text-[13.5px] leading-relaxed text-muted">
              Add the people who take appointments, assign the services they offer, then set their
              weekly hours.
            </p>
            <Link href={`${base}/new`} className="btn btn-primary mt-4 w-full">
              <Plus className="size-[18px]" />
              Add team member
            </Link>
          </div>
        ) : (
          <ul className="flex flex-col gap-2.5">
            {team.map((member) => {
              const totalWeeklyMin = member.availability.reduce((sum, block) => {
                const [sh, sm = "0"] = block.startTime.split(":");
                const [eh, em = "0"] = block.endTime.split(":");
                return sum + (Number(eh) * 60 + Number(em) - (Number(sh) * 60 + Number(sm)));
              }, 0);
              return (
                <li key={member.id}>
                  <Link
                    href={`${base}/${member.id}`}
                    className={cn(
                      "surface-card pressable flex items-center gap-3.5 p-3",
                      !member.isActive && "opacity-60",
                    )}
                  >
                    <span className="relative block size-[56px] flex-none overflow-hidden rounded-full bg-panel">
                      {member.avatarUrl ? (
                        <Image
                          src={member.avatarUrl}
                          alt=""
                          fill
                          sizes="56px"
                          className="object-cover"
                        />
                      ) : (
                        <span
                          className="grid size-full place-items-center text-[19px] font-semibold text-[#f6f4ef]"
                          style={{ background: "var(--accent)" }}
                        >
                          {member.displayName.trim().charAt(0).toUpperCase()}
                        </span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-[15px] font-semibold tracking-[-0.02em]">
                          {member.displayName}
                        </span>
                        {!member.isActive ? (
                          <span className="flex-none rounded-full bg-panel px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                            Inactive
                          </span>
                        ) : null}
                      </span>
                      {member.title ? (
                        <span className="mt-0.5 block truncate text-[12.5px] text-muted">
                          {member.title}
                        </span>
                      ) : null}
                      <span className="mt-1.5 block text-[11.5px] text-muted tabular">
                        {member.serviceIds.length} service
                        {member.serviceIds.length === 1 ? "" : "s"}
                        {totalWeeklyMin > 0
                          ? ` · ${formatDurationMinutes(totalWeeklyMin)}/week`
                          : " · no hours yet"}
                      </span>
                    </span>
                    <ChevronRight className="size-[18px] flex-none text-faint" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}
