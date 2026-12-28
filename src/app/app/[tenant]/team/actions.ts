"use server";

import { redirect } from "next/navigation";
import { withRole } from "@/lib/db";
import { actionContext, checked, revalidateTenant } from "@/lib/action-guard";
import { describeDbError, int, str, type FormState } from "@/lib/action-utils";
import { formatTime12, WEEKDAYS } from "@/lib/format";
import { localInputToUtc } from "@/lib/tz";
import { deleteUpload, saveUpload } from "@/lib/storage";
import { normalizeSlug } from "@/lib/slug";

export async function saveStaffAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const slug = normalizeSlug(str(formData, "slug"));
  const id = str(formData, "staffId").trim();
  const displayName = str(formData, "displayName").trim();
  const title = str(formData, "title").trim();
  const bio = str(formData, "bio").trim();
  const isActive = checked(formData, "isActive");

  if (displayName.length < 1 || displayName.length > 80) {
    return { error: "Enter a name (up to 80 characters)." };
  }
  if (title.length > 80) return { error: "Keep the title under 80 characters." };
  if (bio.length > 600) return { error: "Keep the bio under 600 characters." };

  let targetId = id;
  try {
    const ctx = await actionContext(formData);
    targetId = await withRole("authenticated", ctx.userId, async (client) => {
      if (id) {
        const result = await client.query(
          `update public.staff set display_name = $1, title = $2, bio = $3, is_active = $4
           where id = $5 and tenant_id = $6`,
          [displayName, title, bio, isActive, id, ctx.tenantId],
        );
        if (result.rowCount === 0) throw new Error("NOT_FOUND: That team member no longer exists.");
        return id;
      }
      const inserted = await client.query(
        `insert into public.staff (tenant_id, display_name, title, bio, is_active, sort_order)
         values ($1, $2, $3, $4, $5,
           coalesce((select max(sort_order) + 1 from public.staff where tenant_id = $1), 0))
         returning id`,
        [ctx.tenantId, displayName, title, bio, isActive],
      );
      return inserted.rows[0].id as string;
    });
    revalidateTenant(ctx.slug);
  } catch (error) {
    return { error: describeDbError(error) };
  }
  redirect(`/app/${slug}/team/${targetId}`);
}

export async function uploadStaffAvatarAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  try {
    const ctx = await actionContext(formData);
    const staffId = str(formData, "staffId");
    const file = formData.get("file");
    if (!(file instanceof File)) return { error: "Choose an image file." };

    const staff = await withRole("authenticated", ctx.userId, (client) =>
      client.query(`select avatar_url from public.staff where id = $1 and tenant_id = $2`, [
        staffId,
        ctx.tenantId,
      ]),
    );
    if (staff.rowCount === 0) return { error: "That team member no longer exists." };

    const upload = await saveUpload(ctx.tenantId, "staff", file);
    if (!upload.ok) return { error: upload.error };

    const previous = staff.rows[0].avatar_url as string | null;
    await withRole("authenticated", ctx.userId, (client) =>
      client.query(`update public.staff set avatar_url = $1 where id = $2 and tenant_id = $3`, [
        upload.url,
        staffId,
        ctx.tenantId,
      ]),
    );
    if (previous && previous !== upload.url) await deleteUpload(previous);
    revalidateTenant(ctx.slug);
    return { success: "Photo updated." };
  } catch (error) {
    return { error: describeDbError(error) };
  }
}

export async function removeStaffAvatarAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  try {
    const ctx = await actionContext(formData);
    const staffId = str(formData, "staffId");
    const previous = await withRole("authenticated", ctx.userId, async (client) => {
      const { rows } = await client.query(
        `select avatar_url from public.staff where id = $1 and tenant_id = $2`,
        [staffId, ctx.tenantId],
      );
      if (rows.length === 0) return undefined;
      await client.query(
        `update public.staff set avatar_url = null where id = $1 and tenant_id = $2`,
        [staffId, ctx.tenantId],
      );
      return rows[0].avatar_url as string | null;
    });
    if (previous === undefined) return { error: "That team member no longer exists." };
    if (previous) await deleteUpload(previous);
    revalidateTenant(ctx.slug);
    return { success: "Photo removed." };
  } catch (error) {
    return { error: describeDbError(error) };
  }
}

export async function deleteStaffAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const slug = normalizeSlug(str(formData, "slug"));
  try {
    const ctx = await actionContext(formData);
    const avatar = await withRole("authenticated", ctx.userId, async (client) => {
      const { rows } = await client.query(
        `delete from public.staff where id = $1 and tenant_id = $2 returning avatar_url`,
        [str(formData, "staffId"), ctx.tenantId],
      );
      if (rows.length === 0) throw new Error("NOT_FOUND: That team member no longer exists.");
      return rows[0].avatar_url as string | null;
    });
    if (avatar) await deleteUpload(avatar);
    revalidateTenant(ctx.slug);
  } catch (error) {
    return { error: describeDbError(error) };
  }
  redirect(`/app/${slug}/team`);
}

export async function setStaffServicesAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  try {
    const ctx = await actionContext(formData);
    const staffId = str(formData, "staffId");
    const serviceIds = formData
      .getAll("serviceIds")
      .filter((value): value is string => typeof value === "string" && value.length > 0);

    await withRole("authenticated", ctx.userId, async (client) => {
      const staff = await client.query(
        `select 1 from public.staff where id = $1 and tenant_id = $2`,
        [staffId, ctx.tenantId],
      );
      if (staff.rowCount === 0) throw new Error("NOT_FOUND: That team member no longer exists.");

      if (serviceIds.length > 0) {
        const valid = await client.query(
          `select id from public.services where tenant_id = $1 and id = any($2::uuid[])`,
          [ctx.tenantId, serviceIds],
        );
        if (valid.rowCount !== new Set(serviceIds).size) {
          throw new Error("NOT_FOUND: One of those services no longer exists.");
        }
      }

      await client.query(`delete from public.staff_services where staff_id = $1 and tenant_id = $2`, [
        staffId,
        ctx.tenantId,
      ]);
      for (const serviceId of new Set(serviceIds)) {
        await client.query(
          `insert into public.staff_services (staff_id, service_id, tenant_id) values ($1, $2, $3)`,
          [staffId, serviceId, ctx.tenantId],
        );
      }
    });
    revalidateTenant(ctx.slug);
    return { success: "Services updated." };
  } catch (error) {
    return { error: describeDbError(error) };
  }
}

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export async function addAvailabilityAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  try {
    const ctx = await actionContext(formData);
    const staffId = str(formData, "staffId");
    const dayOfWeek = int(formData, "dayOfWeek", -1);
    const startTime = str(formData, "startTime");
    const endTime = str(formData, "endTime");

    if (dayOfWeek < 0 || dayOfWeek > 6) return { error: "Pick a day of the week." };
    if (!TIME_PATTERN.test(startTime) || !TIME_PATTERN.test(endTime)) {
      return { error: "Enter valid start and end times." };
    }
    if (endTime <= startTime) return { error: "End time must be after start time." };

    const overlapMessage = await withRole("authenticated", ctx.userId, async (client) => {
      const staff = await client.query(
        `select 1 from public.staff where id = $1 and tenant_id = $2`,
        [staffId, ctx.tenantId],
      );
      if (staff.rowCount === 0) return "That team member no longer exists.";

      const existing = await client.query(
        `select start_time::text as start_time, end_time::text as end_time
         from public.staff_availability
         where staff_id = $1 and tenant_id = $2 and day_of_week = $3`,
        [staffId, ctx.tenantId, dayOfWeek],
      );
      for (const row of existing.rows) {
        const existingStart = String(row.start_time).slice(0, 5);
        const existingEnd = String(row.end_time).slice(0, 5);
        if (startTime < existingEnd && endTime > existingStart) {
          return `That overlaps an existing block (${formatTime12(existingStart)} – ${formatTime12(existingEnd)}) on ${WEEKDAYS[dayOfWeek]}.`;
        }
      }

      await client.query(
        `insert into public.staff_availability (tenant_id, staff_id, day_of_week, start_time, end_time)
         values ($1, $2, $3, $4, $5)`,
        [ctx.tenantId, staffId, dayOfWeek, startTime, endTime],
      );
      return null;
    });

    if (overlapMessage) return { error: overlapMessage };
    revalidateTenant(ctx.slug);
    return { success: "Hours added." };
  } catch (error) {
    return { error: describeDbError(error) };
  }
}

export async function deleteAvailabilityAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  try {
    const ctx = await actionContext(formData);
    await withRole("authenticated", ctx.userId, async (client) => {
      const result = await client.query(
        `delete from public.staff_availability where id = $1 and tenant_id = $2`,
        [str(formData, "availabilityId"), ctx.tenantId],
      );
      if (result.rowCount === 0) throw new Error("NOT_FOUND: That block no longer exists.");
    });
    revalidateTenant(ctx.slug);
    return { success: "Removed." };
  } catch (error) {
    return { error: describeDbError(error) };
  }
}

export async function addTimeOffAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  try {
    const ctx = await actionContext(formData);
    const staffId = str(formData, "staffId");
    const reason = str(formData, "reason").trim();
    const startAt = localInputToUtc(str(formData, "startLocal"), ctx.tenant.timezone);
    const endAt = localInputToUtc(str(formData, "endLocal"), ctx.tenant.timezone);

    if (!startAt || !endAt) return { error: "Enter a start and end date and time." };
    if (endAt.getTime() <= startAt.getTime()) {
      return { error: "The end must be after the start." };
    }
    if (reason.length > 160) return { error: "Keep the note under 160 characters." };

    const error = await withRole("authenticated", ctx.userId, async (client) => {
      const staff = await client.query(
        `select 1 from public.staff where id = $1 and tenant_id = $2`,
        [staffId, ctx.tenantId],
      );
      if (staff.rowCount === 0) return "That team member no longer exists.";
      await client.query(
        `insert into public.staff_time_off (tenant_id, staff_id, start_at, end_at, reason)
         values ($1, $2, $3, $4, $5)`,
        [ctx.tenantId, staffId, startAt.toISOString(), endAt.toISOString(), reason || null],
      );
      return null;
    });
    if (error) return { error };
    revalidateTenant(ctx.slug);
    return { success: "Time off added." };
  } catch (error) {
    return { error: describeDbError(error) };
  }
}

export async function deleteTimeOffAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  try {
    const ctx = await actionContext(formData);
    await withRole("authenticated", ctx.userId, async (client) => {
      const result = await client.query(
        `delete from public.staff_time_off where id = $1 and tenant_id = $2`,
        [str(formData, "timeOffId"), ctx.tenantId],
      );
      if (result.rowCount === 0) throw new Error("NOT_FOUND: That entry no longer exists.");
    });
    revalidateTenant(ctx.slug);
    return { success: "Removed." };
  } catch (error) {
    return { error: describeDbError(error) };
  }
}
