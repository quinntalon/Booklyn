"use server";

import { redirect } from "next/navigation";
import { withRole } from "@/lib/db";
import { actionContext, checked, revalidateTenant } from "@/lib/action-guard";
import { describeDbError, int, str, type FormState } from "@/lib/action-utils";
import { parseMoneyInput } from "@/lib/format";
import { normalizeSlug } from "@/lib/slug";

export async function saveCategoryAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const slug = normalizeSlug(str(formData, "slug"));
  const id = str(formData, "categoryId").trim();
  const name = str(formData, "name").trim();
  const isActive = checked(formData, "isActive");

  if (name.length < 1 || name.length > 60) {
    return { error: "Enter a category name (up to 60 characters)." };
  }

  try {
    const ctx = await actionContext(formData);
    await withRole("authenticated", ctx.userId, async (client) => {
      if (id) {
        const result = await client.query(
          `update public.service_categories set name = $1, is_active = $2
           where id = $3 and tenant_id = $4`,
          [name, isActive, id, ctx.tenantId],
        );
        if (result.rowCount === 0) throw new Error("NOT_FOUND: That category no longer exists.");
      } else {
        await client.query(
          `insert into public.service_categories (tenant_id, name, sort_order)
           values ($1, $2, coalesce((select max(sort_order) + 1 from public.service_categories where tenant_id = $1), 0))`,
          [ctx.tenantId, name],
        );
      }
    });
    revalidateTenant(ctx.slug);
  } catch (error) {
    return { error: describeDbError(error) };
  }
  redirect(`/app/${slug}/services`);
}

export async function deleteCategoryAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  try {
    const ctx = await actionContext(formData);
    await withRole("authenticated", ctx.userId, async (client) => {
      const result = await client.query(
        `delete from public.service_categories where id = $1 and tenant_id = $2`,
        [str(formData, "categoryId"), ctx.tenantId],
      );
      if (result.rowCount === 0) throw new Error("NOT_FOUND: That category no longer exists.");
    });
    revalidateTenant(ctx.slug);
    return { success: "Category removed." };
  } catch (error) {
    return { error: describeDbError(error) };
  }
}

export async function saveServiceAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const slug = normalizeSlug(str(formData, "slug"));
  const id = str(formData, "serviceId").trim();
  const name = str(formData, "name").trim();
  const description = str(formData, "description").trim();
  const categoryId = str(formData, "categoryId").trim() || null;
  const durationMin = int(formData, "durationMin", 0);
  const bufferBeforeMin = int(formData, "bufferBeforeMin", 0);
  const bufferAfterMin = int(formData, "bufferAfterMin", 0);
  const priceCents = parseMoneyInput(str(formData, "price"));
  const isActive = checked(formData, "isActive");

  if (name.length < 2 || name.length > 100) {
    return { error: "Enter a service name (2–100 characters)." };
  }
  if (description.length > 1000) return { error: "Keep the description under 1000 characters." };
  if (durationMin < 1 || durationMin > 1440) {
    return { error: "Duration must be between 1 and 1440 minutes." };
  }
  if (bufferBeforeMin < 0 || bufferBeforeMin > 240 || bufferAfterMin < 0 || bufferAfterMin > 240) {
    return { error: "Buffers must be between 0 and 240 minutes." };
  }
  if (priceCents === null) return { error: "Enter a price like 45 or 45.00." };

  try {
    const ctx = await actionContext(formData);
    await withRole("authenticated", ctx.userId, async (client) => {
      if (categoryId) {
        const category = await client.query(
          `select 1 from public.service_categories where id = $1 and tenant_id = $2`,
          [categoryId, ctx.tenantId],
        );
        if (category.rowCount === 0) throw new Error("NOT_FOUND: Pick a valid category.");
      }
      if (id) {
        const result = await client.query(
          `update public.services
           set name = $1, description = $2, category_id = $3, duration_min = $4,
               buffer_before_min = $5, buffer_after_min = $6, price_cents = $7, is_active = $8
           where id = $9 and tenant_id = $10`,
          [
            name,
            description,
            categoryId,
            durationMin,
            bufferBeforeMin,
            bufferAfterMin,
            priceCents,
            isActive,
            id,
            ctx.tenantId,
          ],
        );
        if (result.rowCount === 0) throw new Error("NOT_FOUND: That service no longer exists.");
      } else {
        await client.query(
          `insert into public.services
             (tenant_id, category_id, name, description, duration_min, buffer_before_min,
              buffer_after_min, price_cents, is_active, sort_order)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9,
             coalesce((select max(sort_order) + 1 from public.services where tenant_id = $1), 0))`,
          [
            ctx.tenantId,
            categoryId,
            name,
            description,
            durationMin,
            bufferBeforeMin,
            bufferAfterMin,
            priceCents,
            isActive,
          ],
        );
      }
    });
    revalidateTenant(ctx.slug);
  } catch (error) {
    return { error: describeDbError(error) };
  }
  redirect(`/app/${slug}/services`);
}

export async function toggleServiceAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  try {
    const ctx = await actionContext(formData);
    await withRole("authenticated", ctx.userId, async (client) => {
      const result = await client.query(
        `update public.services set is_active = not is_active where id = $1 and tenant_id = $2`,
        [str(formData, "serviceId"), ctx.tenantId],
      );
      if (result.rowCount === 0) throw new Error("NOT_FOUND: That service no longer exists.");
    });
    revalidateTenant(ctx.slug);
    return null;
  } catch (error) {
    return { error: describeDbError(error) };
  }
}

export async function deleteServiceAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  try {
    const ctx = await actionContext(formData);
    await withRole("authenticated", ctx.userId, async (client) => {
      const result = await client.query(
        `delete from public.services where id = $1 and tenant_id = $2`,
        [str(formData, "serviceId"), ctx.tenantId],
      );
      if (result.rowCount === 0) throw new Error("NOT_FOUND: That service no longer exists.");
    });
    revalidateTenant(ctx.slug);
    return { success: "Service removed." };
  } catch (error) {
    return { error: describeDbError(error) };
  }
}

export async function saveAddonAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const slug = normalizeSlug(str(formData, "slug"));
  const id = str(formData, "addonId").trim();
  const serviceId = str(formData, "serviceId").trim();
  const name = str(formData, "name").trim();
  const durationMin = int(formData, "durationMin", 0);
  const priceCents = parseMoneyInput(str(formData, "price"));
  const isActive = checked(formData, "isActive");

  if (name.length < 1 || name.length > 80) {
    return { error: "Enter an add-on name (up to 80 characters)." };
  }
  if (durationMin < 0 || durationMin > 480) {
    return { error: "Add-on duration must be between 0 and 480 minutes." };
  }
  if (priceCents === null) return { error: "Enter a price like 15 or 15.00." };

  try {
    const ctx = await actionContext(formData);
    await withRole("authenticated", ctx.userId, async (client) => {
      const service = await client.query(
        `select 1 from public.services where id = $1 and tenant_id = $2`,
        [serviceId, ctx.tenantId],
      );
      if (service.rowCount === 0) throw new Error("NOT_FOUND: That service no longer exists.");

      if (id) {
        const result = await client.query(
          `update public.service_addons
           set name = $1, duration_min = $2, price_cents = $3, is_active = $4
           where id = $5 and tenant_id = $6 and service_id = $7`,
          [name, durationMin, priceCents, isActive, id, ctx.tenantId, serviceId],
        );
        if (result.rowCount === 0) throw new Error("NOT_FOUND: That add-on no longer exists.");
      } else {
        await client.query(
          `insert into public.service_addons
             (tenant_id, service_id, name, duration_min, price_cents, is_active, sort_order)
           values ($1, $2, $3, $4, $5, $6,
             coalesce((select max(sort_order) + 1 from public.service_addons where service_id = $2), 0))`,
          [ctx.tenantId, serviceId, name, durationMin, priceCents, isActive],
        );
      }
    });
    revalidateTenant(ctx.slug);
  } catch (error) {
    return { error: describeDbError(error) };
  }
  redirect(`/app/${slug}/services?edit=${serviceId}`);
}

export async function deleteAddonAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  try {
    const ctx = await actionContext(formData);
    await withRole("authenticated", ctx.userId, async (client) => {
      const result = await client.query(
        `delete from public.service_addons where id = $1 and tenant_id = $2`,
        [str(formData, "addonId"), ctx.tenantId],
      );
      if (result.rowCount === 0) throw new Error("NOT_FOUND: That add-on no longer exists.");
    });
    revalidateTenant(ctx.slug);
    return null;
  } catch (error) {
    return { error: describeDbError(error) };
  }
}
