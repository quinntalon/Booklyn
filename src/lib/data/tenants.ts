import { cache } from "react";
import { withRole } from "@/lib/db";
import type { ChecklistItem, Tenant, TenantWithRole } from "./types";

interface TenantDbRow {
  id: string;
  slug: string;
  name: string;
  business_type: string;
  description: string;
  phone: string;
  email: string;
  address_line: string;
  city: string;
  country: string;
  timezone: string;
  currency: string;
  logo_url: string | null;
  cover_url: string | null;
  accent_color: string;
  default_theme: Tenant["defaultTheme"];
  adaptive_nav: boolean;
  status: Tenant["status"];
  slot_interval_min: number;
  min_notice_min: number;
  max_advance_days: number;
  cancel_cutoff_hours: number;
  reschedule_cutoff_hours: number;
  allow_staff_selection: boolean;
  require_email: boolean;
  payment_mode: Tenant["paymentMode"];
  deposit_type: Tenant["depositType"];
  deposit_value: number;
  tax_rate_bps: number;
  created_at: Date;
  updated_at: Date;
  published_at: Date | null;
}

export function mapTenant(row: TenantDbRow): Tenant {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    businessType: row.business_type,
    description: row.description,
    phone: row.phone,
    email: row.email,
    addressLine: row.address_line,
    city: row.city,
    country: row.country,
    timezone: row.timezone,
    currency: row.currency,
    logoUrl: row.logo_url,
    coverUrl: row.cover_url,
    accentColor: row.accent_color,
    defaultTheme: row.default_theme,
    adaptiveNav: row.adaptive_nav,
    status: row.status,
    slotIntervalMin: row.slot_interval_min,
    minNoticeMin: row.min_notice_min,
    maxAdvanceDays: row.max_advance_days,
    cancelCutoffHours: row.cancel_cutoff_hours,
    rescheduleCutoffHours: row.reschedule_cutoff_hours,
    allowStaffSelection: row.allow_staff_selection,
    requireEmail: row.require_email,
    paymentMode: row.payment_mode,
    depositType: row.deposit_type,
    depositValue: row.deposit_value,
    taxRateBps: row.tax_rate_bps,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    publishedAt: row.published_at ? row.published_at.toISOString() : null,
  };
}

export async function listTenantsForUser(userId: string): Promise<TenantWithRole[]> {
  return withRole("authenticated", userId, async (client) => {
    const { rows } = await client.query(
      `select t.*, m.role
       from public.tenant_members m
       join public.tenants t on t.id = m.tenant_id
       where m.user_id = $1
       order by t.created_at asc`,
      [userId],
    );
    return rows.map((row) => ({ ...mapTenant(row), role: row.role as TenantWithRole["role"] }));
  });
}

export const getTenantForMember = cache(
  async (userId: string, slug: string): Promise<TenantWithRole | null> => {
    return withRole("authenticated", userId, async (client) => {
      const { rows } = await client.query(
        `select t.*, m.role
         from public.tenant_members m
         join public.tenants t on t.id = m.tenant_id
         where m.user_id = $1 and t.slug = $2`,
        [userId, slug],
      );
      if (rows.length === 0) return null;
      return { ...mapTenant(rows[0]), role: rows[0].role as TenantWithRole["role"] };
    });
  },
);

export const getTenantForMemberById = cache(
  async (userId: string, tenantId: string): Promise<TenantWithRole | null> => {
    return withRole("authenticated", userId, async (client) => {
      const { rows } = await client.query(
        `select t.*, m.role
         from public.tenant_members m
         join public.tenants t on t.id = m.tenant_id
         where m.user_id = $1 and t.id = $2`,
        [userId, tenantId],
      );
      if (rows.length === 0) return null;
      return { ...mapTenant(rows[0]), role: rows[0].role as TenantWithRole["role"] };
    });
  },
);

/** Public lookup: RLS only exposes published tenants to anon. */
export const getPublishedTenantBySlug = cache(
  async (slug: string): Promise<Tenant | null> => {
    return withRole("anon", null, async (client) => {
      const { rows } = await client.query(
        `select * from public.tenants where slug = $1 and status = 'published'`,
        [slug],
      );
      return rows.length > 0 ? mapTenant(rows[0]) : null;
    });
  },
);

export async function getFirstPublishedTenantSlug(): Promise<string | null> {
  return withRole("anon", null, async (client) => {
    const { rows } = await client.query(
      `select slug from public.tenants where status = 'published'
       order by created_at asc limit 1`,
    );
    return rows.length > 0 ? (rows[0].slug as string) : null;
  });
}

export async function getPublishChecklist(
  userId: string,
  tenantId: string,
): Promise<ChecklistItem[]> {
  return withRole("authenticated", userId, async (client) => {
    const { rows } = await client.query(
      `select item, ok, hint from public.tenant_publish_checklist($1)`,
      [tenantId],
    );
    return rows as ChecklistItem[];
  });
}

export async function isSlugAvailable(slug: string): Promise<boolean> {
  return withRole("anon", null, async (client) => {
    const { rows } = await client.query(`select public.slug_available($1) as available`, [slug]);
    return Boolean(rows[0]?.available);
  });
}
