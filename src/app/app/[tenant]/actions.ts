"use server";

import { withRole } from "@/lib/db";
import { actionContext, revalidateTenant } from "@/lib/action-guard";
import { describeDbError, type FormState } from "@/lib/action-utils";

export async function publishAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  try {
    const ctx = await actionContext(formData);
    await withRole("authenticated", ctx.userId, (client) =>
      client.query(`select public.publish_tenant($1)`, [ctx.tenantId]),
    );
    revalidateTenant(ctx.slug);
    return { success: "Your booking page is live." };
  } catch (error) {
    return { error: describeDbError(error) };
  }
}

export async function unpublishAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  try {
    const ctx = await actionContext(formData);
    await withRole("authenticated", ctx.userId, (client) =>
      client.query(`select public.unpublish_tenant($1)`, [ctx.tenantId]),
    );
    revalidateTenant(ctx.slug);
    return { success: "Your page is now hidden from the public." };
  } catch (error) {
    return { error: describeDbError(error) };
  }
}
