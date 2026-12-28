import { cache } from "react";
import { withRole } from "@/lib/db";
import { openStatusFromLocal, weeklyHoursFromEntries } from "@/lib/hours";
import { getZonedNowInfo } from "@/lib/tz";
import { getPublishedTenantBySlug } from "./tenants";
import type {
  Storefront,
  StorefrontAddon,
  StorefrontCategory,
  StorefrontMedia,
  StorefrontService,
  StorefrontStaff,
} from "@/lib/storefront-types";

interface ServiceDbRow {
  id: string;
  category_id: string | null;
  name: string;
  description: string;
  duration_min: number;
  price_cents: number;
  image_url: string | null;
}

interface AddonDbRow {
  id: string;
  service_id: string;
  name: string;
  duration_min: number;
  price_cents: number;
}

interface StaffDbRow {
  id: string;
  display_name: string;
  title: string;
  bio: string;
  avatar_url: string | null;
}

interface AvailabilityDbRow {
  day_of_week: number;
  start_time: string;
  end_time: string;
}

/** Public storefront for a published tenant, read through anon RLS. */
export const getStorefront = cache(async (slug: string): Promise<Storefront | null> => {
  const tenant = await getPublishedTenantBySlug(slug);
  if (!tenant) return null;

  return withRole("anon", null, async (client) => {
    const [
      categoriesResult,
      servicesResult,
      addonsResult,
      staffResult,
      staffServicesResult,
      mediaResult,
      availabilityResult,
    ] = await Promise.all([
      client.query(
        `select id, name from public.service_categories
         where tenant_id = $1 and is_active
         order by sort_order, name`,
        [tenant.id],
      ),
      client.query(
        `select id, category_id, name, description, duration_min, price_cents, image_url
         from public.services
         where tenant_id = $1 and is_active
         order by sort_order, name`,
        [tenant.id],
      ),
      client.query(
        `select id, service_id, name, duration_min, price_cents
         from public.service_addons
         where tenant_id = $1 and is_active
         order by sort_order, name`,
        [tenant.id],
      ),
      client.query(
        `select id, display_name, title, bio, avatar_url
         from public.staff
         where tenant_id = $1 and is_active
         order by sort_order, display_name`,
        [tenant.id],
      ),
      client.query(
        `select staff_id, service_id from public.staff_services where tenant_id = $1`,
        [tenant.id],
      ),
      client.query(
        `select id, url, caption from public.tenant_media
         where tenant_id = $1
         order by sort_order, created_at`,
        [tenant.id],
      ),
      client.query(
        `select sa.staff_id, sa.day_of_week, sa.start_time, sa.end_time
         from public.staff_availability sa
         join public.staff st on st.id = sa.staff_id and st.tenant_id = sa.tenant_id
         where sa.tenant_id = $1 and st.is_active`,
        [tenant.id],
      ),
    ]);

    const serviceIds = new Set(servicesResult.rows.map((row: ServiceDbRow) => row.id));

    const assignments = new Map<string, string[]>();
    for (const row of staffServicesResult.rows as Array<{ staff_id: string; service_id: string }>) {
      if (!serviceIds.has(row.service_id)) continue;
      const list = assignments.get(row.staff_id) ?? [];
      list.push(row.service_id);
      assignments.set(row.staff_id, list);
    }

    const staff: StorefrontStaff[] = (staffResult.rows as StaffDbRow[])
      .map((row) => ({
        id: row.id,
        name: row.display_name,
        title: row.title,
        bio: row.bio,
        avatarUrl: row.avatar_url,
        serviceIds: assignments.get(row.id) ?? [],
      }))
      .filter((member) => member.serviceIds.length > 0);

    const bookableStaffIds = new Set(staff.map((member) => member.id));

    const hours = weeklyHoursFromEntries(
      (availabilityResult.rows as Array<AvailabilityDbRow & { staff_id: string }>)
        .filter((row) => bookableStaffIds.has(row.staff_id))
        .map((row) => ({
          dayOfWeek: row.day_of_week,
          startTime: row.start_time,
          endTime: row.end_time,
        })),
    );

    const categories: StorefrontCategory[] = categoriesResult.rows.map(
      (row: { id: string; name: string }) => ({ id: row.id, name: row.name }),
    );
    const categoryNames = new Map(categories.map((category) => [category.id, category.name]));

    const addonsByService = new Map<string, StorefrontAddon[]>();
    for (const row of addonsResult.rows as AddonDbRow[]) {
      const list = addonsByService.get(row.service_id) ?? [];
      list.push({
        id: row.id,
        name: row.name,
        durationMin: row.duration_min,
        priceCents: row.price_cents,
      });
      addonsByService.set(row.service_id, list);
    }

    const services: StorefrontService[] = (servicesResult.rows as ServiceDbRow[]).map((row) => ({
      id: row.id,
      categoryId: row.category_id,
      categoryName: row.category_id ? categoryNames.get(row.category_id) ?? null : null,
      name: row.name,
      description: row.description,
      durationMin: row.duration_min,
      priceCents: row.price_cents,
      imageUrl: row.image_url,
      addons: addonsByService.get(row.id) ?? [],
    }));

    const gallery: StorefrontMedia[] = mediaResult.rows.map(
      (row: { id: string; url: string; caption: string }) => ({
        id: row.id,
        url: row.url,
        caption: row.caption,
      }),
    );

    const now = getZonedNowInfo(tenant.timezone);

    return {
      tenant,
      categories,
      services,
      staff,
      gallery,
      hours,
      todayISO: now.todayISO,
      openStatus: openStatusFromLocal(hours, now.weekday, now.minutes),
    };
  });
});
