"use server";

import { withRole } from "@/lib/db";
import { actionContext, revalidateTenant } from "@/lib/action-guard";
import { describeDbError, str, type FormState } from "@/lib/action-utils";
import { isHexColor, normalizeHex } from "@/lib/color";
import { deleteUpload, saveUpload } from "@/lib/storage";

export async function saveBrandAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const accentRaw = str(formData, "accentColor").trim();
  const defaultTheme = str(formData, "defaultTheme");
  const adaptiveNav = formData.get("adaptiveNav") === "true";

  if (!isHexColor(accentRaw)) return { error: "Enter an accent color like #E5483F." };
  if (!["system", "light", "dark"].includes(defaultTheme)) {
    return { error: "Choose a default theme." };
  }

  try {
    const ctx = await actionContext(formData);
    await withRole("authenticated", ctx.userId, (client) =>
      client.query(
        `update public.tenants set accent_color = $1, default_theme = $2, adaptive_nav = $3 where id = $4`,
        [normalizeHex(accentRaw), defaultTheme, adaptiveNav, ctx.tenantId],
      ),
    );
    revalidateTenant(ctx.slug);
    return { success: "Brand updated." };
  } catch (error) {
    return { error: describeDbError(error) };
  }
}

export async function uploadImageAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  try {
    const ctx = await actionContext(formData);
    const rawKind = str(formData, "kind");
    const file = formData.get("file");
    if (rawKind !== "logo" && rawKind !== "cover" && rawKind !== "gallery") {
      return { error: "Unknown image type." };
    }
    const kind: "logo" | "cover" | "gallery" = rawKind;
    if (!(file instanceof File)) return { error: "Choose an image file." };
    const caption = str(formData, "caption").trim();
    if (kind === "gallery" && caption.length > 120) {
      return { error: "Keep captions under 120 characters." };
    }

    const upload = await saveUpload(ctx.tenantId, kind, file);
    if (!upload.ok) return { error: upload.error };

    if (kind === "logo" || kind === "cover") {
      const column = kind === "logo" ? "logo_url" : "cover_url";
      const previous = await withRole("authenticated", ctx.userId, async (client) => {
        const { rows } = await client.query(
          `select ${column} as url from public.tenants where id = $1`,
          [ctx.tenantId],
        );
        await client.query(`update public.tenants set ${column} = $1 where id = $2`, [
          upload.url,
          ctx.tenantId,
        ]);
        return (rows[0]?.url as string | null) ?? null;
      });
      if (previous) await deleteUpload(previous);
      revalidateTenant(ctx.slug);
      return { success: kind === "logo" ? "Logo updated." : "Cover photo updated." };
    }

    await withRole("authenticated", ctx.userId, (client) =>
      client.query(
        `insert into public.tenant_media (tenant_id, url, caption, sort_order)
         values ($1, $2, $3,
           coalesce((select max(sort_order) + 1 from public.tenant_media where tenant_id = $1), 0))`,
        [ctx.tenantId, upload.url, caption],
      ),
    );
    revalidateTenant(ctx.slug);
    return { success: "Photo added to gallery." };
  } catch (error) {
    return { error: describeDbError(error) };
  }
}

export async function removeImageAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  try {
    const ctx = await actionContext(formData);
    const kind = str(formData, "kind");

    if (kind === "logo" || kind === "cover") {
      const column = kind === "logo" ? "logo_url" : "cover_url";
      const previous = await withRole("authenticated", ctx.userId, async (client) => {
        const { rows } = await client.query(
          `select ${column} as url from public.tenants where id = $1`,
          [ctx.tenantId],
        );
        await client.query(`update public.tenants set ${column} = null where id = $1`, [
          ctx.tenantId,
        ]);
        return (rows[0]?.url as string | null) ?? null;
      });
      if (previous) await deleteUpload(previous);
      revalidateTenant(ctx.slug);
      return { success: kind === "logo" ? "Logo removed." : "Cover photo removed." };
    }

    if (kind === "gallery") {
      const removed = await withRole("authenticated", ctx.userId, async (client) => {
        const { rows } = await client.query(
          `delete from public.tenant_media where id = $1 and tenant_id = $2 returning url`,
          [str(formData, "mediaId"), ctx.tenantId],
        );
        return rows.length > 0 ? (rows[0].url as string) : null;
      });
      if (!removed) return { error: "That photo no longer exists." };
      await deleteUpload(removed);
      revalidateTenant(ctx.slug);
      return { success: "Photo removed." };
    }

    return { error: "Unknown image type." };
  } catch (error) {
    return { error: describeDbError(error) };
  }
}
