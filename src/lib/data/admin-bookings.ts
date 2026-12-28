import { withRole } from "@/lib/db";

export type BookingStatus =
  | "pending_payment"
  | "confirmed"
  | "cancelled"
  | "completed"
  | "no_show"
  | "expired";

export interface AdminBookingAddon {
  id: string | null;
  name: string;
  durationMin: number;
  priceCents: number;
}

export interface AdminBookingEvent {
  id: string;
  eventType: string;
  actor: "customer" | "business" | "system";
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AdminBooking {
  id: string;
  status: BookingStatus;
  source: "storefront" | "admin";
  startAt: string;
  endAt: string;
  staffId: string;
  staffName: string;
  serviceId: string;
  serviceName: string;
  serviceDurationMin: number;
  addonsDurationMin: number;
  durationMin: number;
  servicePriceCents: number;
  addonsPriceCents: number;
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  totalCents: number;
  currency: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  customerNotes: string;
  internalNotes: string;
  createdAt: string;
  cancelledAt: string | null;
  cancelledBy: string | null;
  cancellationReason: string | null;
  addons: AdminBookingAddon[];
  events: AdminBookingEvent[];
}

export interface AdminBookingFilters {
  /** Inclusive UTC ISO lower bound on start_at. */
  from?: string;
  /** Exclusive UTC ISO upper bound on start_at. */
  to?: string;
  staffId?: string;
  status?: BookingStatus;
  search?: string;
  limit?: number;
}

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return new Date(String(value)).toISOString();
}

function toIsoOrNull(value: unknown): string | null {
  return value === null || value === undefined ? null : toIso(value);
}

/** Tenant-wide booking list with add-ons and audit events, scoped by RLS. */
export async function listAdminBookings(
  userId: string,
  tenantId: string,
  filters: AdminBookingFilters = {},
): Promise<AdminBooking[]> {
  return withRole("authenticated", userId, async (client) => {
    const params: unknown[] = [tenantId];
    const where = ["b.tenant_id = $1"];

    if (filters.from) {
      params.push(filters.from);
      where.push(`b.start_at >= $${params.length}::timestamptz`);
    }
    if (filters.to) {
      params.push(filters.to);
      where.push(`b.start_at < $${params.length}::timestamptz`);
    }
    if (filters.staffId) {
      params.push(filters.staffId);
      where.push(`b.staff_id = $${params.length}::uuid`);
    }
    if (filters.status) {
      params.push(filters.status);
      where.push(`b.status = $${params.length}::public.booking_status`);
    }

    const search = filters.search?.trim();
    if (search) {
      const escaped = search.replace(/[\\%_]/g, "\\$&");
      params.push(`%${escaped}%`);
      const pattern = `$${params.length}`;
      const clauses = [
        `b.customer_name ilike ${pattern}`,
        `b.customer_phone ilike ${pattern}`,
        `coalesce(b.customer_email, '') ilike ${pattern}`,
        `b.service_name ilike ${pattern}`,
      ];
      const digits = search.replace(/\D/g, "");
      if (digits.length >= 3) {
        params.push(`%${digits}%`);
        clauses.push(
          `regexp_replace(b.customer_phone, '[^0-9]', '', 'g') like $${params.length}`,
        );
      }
      where.push(`(${clauses.join(" or ")})`);
    }

    const limit = Math.min(Math.max(filters.limit ?? 200, 1), 500);
    params.push(limit);

    const bookingsResult = await client.query(
      `select b.id, b.status, b.source, b.start_at, b.end_at,
              b.staff_id, coalesce(st.display_name, 'Former team member') as staff_name,
              b.service_id, b.service_name, b.service_duration_min, b.addons_duration_min,
              b.service_price_cents, b.addons_price_cents, b.subtotal_cents, b.discount_cents,
              b.tax_cents, b.total_cents, b.currency,
              b.customer_name, b.customer_phone, coalesce(b.customer_email, '') as customer_email,
              b.customer_notes, b.internal_notes, b.created_at,
              b.cancelled_at, b.cancelled_by, b.cancellation_reason,
              coalesce((
                select jsonb_agg(
                  jsonb_build_object(
                    'id', ba.addon_id,
                    'name', ba.name,
                    'durationMin', ba.duration_min,
                    'priceCents', ba.price_cents
                  )
                  order by ba.name, ba.id
                )
                from public.booking_addons ba
                where ba.booking_id = b.id
              ), '[]'::jsonb) as addons
       from public.bookings b
       left join public.staff st on st.id = b.staff_id and st.tenant_id = b.tenant_id
       where ${where.join(" and ")}
       order by b.start_at desc, b.created_at desc
       limit $${params.length}`,
      params,
    );

    const bookingIds = bookingsResult.rows.map((row) => row.id as string);
    const eventsByBooking = new Map<string, AdminBookingEvent[]>();

    if (bookingIds.length > 0) {
      const eventsResult = await client.query(
        `select id, booking_id, event_type, actor, metadata, created_at
         from public.booking_events
         where tenant_id = $1 and booking_id = any($2::uuid[])
         order by created_at asc, id asc`,
        [tenantId, bookingIds],
      );
      for (const row of eventsResult.rows) {
        const event: AdminBookingEvent = {
          id: row.id,
          eventType: row.event_type,
          actor: row.actor,
          metadata:
            row.metadata && typeof row.metadata === "object"
              ? (row.metadata as Record<string, unknown>)
              : {},
          createdAt: toIso(row.created_at),
        };
        const list = eventsByBooking.get(row.booking_id) ?? [];
        list.push(event);
        eventsByBooking.set(row.booking_id, list);
      }
    }

    return bookingsResult.rows.map((row) => {
      const rawAddons = Array.isArray(row.addons) ? (row.addons as AdminBookingAddon[]) : [];
      return {
        id: row.id,
        status: row.status as BookingStatus,
        source: row.source === "admin" ? "admin" : "storefront",
        startAt: toIso(row.start_at),
        endAt: toIso(row.end_at),
        staffId: row.staff_id,
        staffName: row.staff_name,
        serviceId: row.service_id,
        serviceName: row.service_name,
        serviceDurationMin: row.service_duration_min,
        addonsDurationMin: row.addons_duration_min,
        durationMin: row.service_duration_min + row.addons_duration_min,
        servicePriceCents: row.service_price_cents,
        addonsPriceCents: row.addons_price_cents,
        subtotalCents: row.subtotal_cents,
        discountCents: row.discount_cents,
        taxCents: row.tax_cents,
        totalCents: row.total_cents,
        currency: row.currency,
        customerName: row.customer_name,
        customerPhone: row.customer_phone,
        customerEmail: row.customer_email,
        customerNotes: row.customer_notes,
        internalNotes: row.internal_notes,
        createdAt: toIso(row.created_at),
        cancelledAt: toIsoOrNull(row.cancelled_at),
        cancelledBy: row.cancelled_by,
        cancellationReason: row.cancellation_reason,
        addons: rawAddons.map((addon) => ({
          id: addon.id ?? null,
          name: addon.name,
          durationMin: addon.durationMin,
          priceCents: addon.priceCents,
        })),
        events: eventsByBooking.get(row.id) ?? [],
      } satisfies AdminBooking;
    });
  });
}
