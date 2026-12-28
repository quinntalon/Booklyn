import { redirect } from "next/navigation";
import { notFound } from "next/navigation";
import { getSessionUser, type SessionUser } from "./session";
import { getTenantForMember } from "@/lib/data/tenants";
import type { TenantWithRole } from "@/lib/data/types";

export async function requireUser(nextPath?: string): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    redirect(nextPath ? `/login?next=${encodeURIComponent(nextPath)}` : "/login");
  }
  return user;
}

export async function requireTenant(
  slug: string,
): Promise<{ user: SessionUser; tenant: TenantWithRole }> {
  const user = await requireUser(`/app/${slug}`);
  const tenant = await getTenantForMember(user.id, slug);
  if (!tenant) notFound();
  return { user, tenant };
}
