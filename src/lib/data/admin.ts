import { withRole } from "@/lib/db";
import type {
  Addon,
  AvailabilityRow,
  Category,
  ChecklistItem,
  ClosureRow,
  MediaRow,
  ServiceRow,
  StaffRow,
  TimeOffRow,
} from "./types";

export interface ServicesData {
  categories: Category[];
  services: ServiceRow[];
}

export async function getServicesData(userId: string, tenantId: string): Promise<ServicesData> {
  return withRole("authenticated", userId, async (client) => {
    const categoriesResult = await client.query(
      `select id, name, sort_order, is_active
       from public.service_categories
       where tenant_id = $1
       order by sort_order asc, created_at asc`,
      [tenantId],
    );
    const servicesResult = await client.query(
      `select id, category_id, name, description, duration_min, buffer_before_min, buffer_after_min,
              price_cents, image_url, is_active, sort_order
       from public.services
       where tenant_id = $1
       order by sort_order asc, created_at asc`,
      [tenantId],
    );
    const addonsResult = await client.query(
      `select id, service_id, name, duration_min, price_cents, sort_order, is_active
       from public.service_addons
       where tenant_id = $1
       order by sort_order asc, created_at asc`,
      [tenantId],
    );

    const addonsByService = new Map<string, Addon[]>();
    for (const row of addonsResult.rows) {
      const addon: Addon = {
        id: row.id,
        serviceId: row.service_id,
        name: row.name,
        durationMin: row.duration_min,
        priceCents: row.price_cents,
        sortOrder: row.sort_order,
        isActive: row.is_active,
      };
      const list = addonsByService.get(addon.serviceId) ?? [];
      list.push(addon);
      addonsByService.set(addon.serviceId, list);
    }

    return {
      categories: categoriesResult.rows.map((row) => ({
        id: row.id,
        name: row.name,
        sortOrder: row.sort_order,
        isActive: row.is_active,
      })),
      services: servicesResult.rows.map((row) => ({
        id: row.id,
        categoryId: row.category_id,
        name: row.name,
        description: row.description,
        durationMin: row.duration_min,
        bufferBeforeMin: row.buffer_before_min,
        bufferAfterMin: row.buffer_after_min,
        priceCents: row.price_cents,
        imageUrl: row.image_url,
        isActive: row.is_active,
        sortOrder: row.sort_order,
        addons: addonsByService.get(row.id) ?? [],
      })),
    };
  });
}

export async function getTeamData(userId: string, tenantId: string): Promise<StaffRow[]> {
  return withRole("authenticated", userId, async (client) => {
    const staffResult = await client.query(
      `select id, display_name, title, bio, avatar_url, is_active, sort_order
       from public.staff
       where tenant_id = $1
       order by sort_order asc, created_at asc`,
      [tenantId],
    );
    const assignmentsResult = await client.query(
      `select staff_id, service_id from public.staff_services where tenant_id = $1`,
      [tenantId],
    );
    const availabilityResult = await client.query(
      `select id, staff_id, day_of_week, start_time, end_time
       from public.staff_availability
       where tenant_id = $1
       order by day_of_week asc, start_time asc`,
      [tenantId],
    );
    const timeOffResult = await client.query(
      `select id, staff_id, start_at, end_at, reason
       from public.staff_time_off
       where tenant_id = $1
       order by start_at asc`,
      [tenantId],
    );

    return staffResult.rows.map((row) => ({
      id: row.id,
      displayName: row.display_name,
      title: row.title,
      bio: row.bio,
      avatarUrl: row.avatar_url,
      isActive: row.is_active,
      sortOrder: row.sort_order,
      serviceIds: assignmentsResult.rows
        .filter((assignment) => assignment.staff_id === row.id)
        .map((assignment) => assignment.service_id as string),
      availability: availabilityResult.rows
        .filter((block) => block.staff_id === row.id)
        .map(
          (block): AvailabilityRow => ({
            id: block.id,
            staffId: block.staff_id,
            dayOfWeek: block.day_of_week,
            startTime: String(block.start_time),
            endTime: String(block.end_time),
          }),
        ),
      timeOff: timeOffResult.rows
        .filter((entry) => entry.staff_id === row.id)
        .map(
          (entry): TimeOffRow => ({
            id: entry.id,
            staffId: entry.staff_id,
            startAt: entry.start_at.toISOString(),
            endAt: entry.end_at.toISOString(),
            reason: entry.reason,
          }),
        ),
    }));
  });
}

export async function getMedia(userId: string, tenantId: string): Promise<MediaRow[]> {
  return withRole("authenticated", userId, async (client) => {
    const { rows } = await client.query(
      `select id, url, caption, sort_order
       from public.tenant_media
       where tenant_id = $1
       order by sort_order asc, created_at asc`,
      [tenantId],
    );
    return rows.map((row) => ({
      id: row.id,
      url: row.url,
      caption: row.caption,
      sortOrder: row.sort_order,
    }));
  });
}

export async function getClosures(userId: string, tenantId: string): Promise<ClosureRow[]> {
  return withRole("authenticated", userId, async (client) => {
    const { rows } = await client.query(
      `select id, start_at, end_at, reason
       from public.tenant_closures
       where tenant_id = $1
       order by start_at asc`,
      [tenantId],
    );
    return rows.map((row) => ({
      id: row.id,
      startAt: row.start_at.toISOString(),
      endAt: row.end_at.toISOString(),
      reason: row.reason,
    }));
  });
}

export interface SetupSummary {
  activeServices: number;
  activeStaff: number;
  availabilityBlocks: number;
  checklist: ChecklistItem[];
}

export async function getSetupSummary(userId: string, tenantId: string): Promise<SetupSummary> {
  return withRole("authenticated", userId, async (client) => {
    const counts = await client.query(
      `select
         (select count(*)::int from public.services where tenant_id = $1 and is_active) as active_services,
         (select count(*)::int from public.staff where tenant_id = $1 and is_active) as active_staff,
         (select count(*)::int from public.staff_availability a
            join public.staff s on s.id = a.staff_id
            where a.tenant_id = $1 and s.is_active) as availability_blocks`,
      [tenantId],
    );
    const checklist = await client.query(
      `select item, ok, hint from public.tenant_publish_checklist($1)`,
      [tenantId],
    );
    return {
      activeServices: counts.rows[0].active_services,
      activeStaff: counts.rows[0].active_staff,
      availabilityBlocks: counts.rows[0].availability_blocks,
      checklist: checklist.rows as ChecklistItem[],
    };
  });
}
