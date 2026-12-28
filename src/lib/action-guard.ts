import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/guards";
import { getTenantForMember } from "@/lib/data/tenants";
import type { TenantWithRole } from "@/lib/data/types";

export interface ActionContext {
  userId: string;
  tenantId: string;
  slug: string;
  tenant: TenantWithRole;
}

/** Resolves the acting user and verifies tenant membership for a server action. */
export async function actionContext(formData: FormData): Promise<ActionContext> {
  const user = await requireUser();
  const slug = String(formData.get("slug") ?? "").trim();
  const tenant = await getTenantForMember(user.id, slug);
  if (!tenant) throw new Error("FORBIDDEN: You don't have access to that business.");
  return { userId: user.id, tenantId: tenant.id, slug: tenant.slug, tenant };
}

export function revalidateTenant(slug: string): void {
  revalidatePath(`/app/${slug}`, "layout");
  revalidatePath(`/${slug}`, "layout");
}

export function checked(formData: FormData, key: string): boolean {
  const value = formData.get(key);
  return value === "on" || value === "true";
}
