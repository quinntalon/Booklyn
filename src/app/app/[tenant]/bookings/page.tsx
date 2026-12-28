import type { Metadata } from "next";
import { requireTenant } from "@/lib/auth/guards";
import { getServicesData, getTeamData } from "@/lib/data/admin";
import type { BookingStatus } from "@/lib/data/admin-bookings";
import { listAdminBookings } from "@/lib/data/admin-bookings";
import { getZonedNowInfo } from "@/lib/tz";
import {
  toBookingServiceOptions,
  toBookingStaffOptions,
} from "@/lib/admin-booking";
import { AdminBookingsList } from "@/components/admin/admin-bookings-list";

export const metadata: Metadata = {
  title: "Bookings",
};

const BOOKING_STATUSES: BookingStatus[] = [
  "pending_payment",
  "confirmed",
  "cancelled",
  "completed",
  "no_show",
  "expired",
];

export default async function BookingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenant: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { tenant: slug } = await params;
  const { user, tenant } = await requireTenant(slug);
  const query = await searchParams;

  const q = typeof query.q === "string" ? query.q.trim().slice(0, 80) : "";
  const rawStatus = typeof query.status === "string" ? query.status : "";
  const status = BOOKING_STATUSES.includes(rawStatus as BookingStatus)
    ? (rawStatus as BookingStatus)
    : "";
  const rawStaff = typeof query.staff === "string" ? query.staff : "";
  const { todayISO } = getZonedNowInfo(tenant.timezone);

  const [servicesData, team] = await Promise.all([
    getServicesData(user.id, tenant.id),
    getTeamData(user.id, tenant.id),
  ]);
  const staffFilter = team.some((member) => member.id === rawStaff) ? rawStaff : "";

  const rows = await listAdminBookings(user.id, tenant.id, {
    staffId: staffFilter || undefined,
    status: status || undefined,
    search: q || undefined,
    limit: 300,
  });

  const nowISO = new Date().toISOString();
  const isUpcoming = (startAt: string, bookingStatus: BookingStatus) =>
    (bookingStatus === "confirmed" || bookingStatus === "pending_payment") &&
    startAt >= nowISO;

  const upcoming = rows
    .filter((booking) => isUpcoming(booking.startAt, booking.status))
    .sort((a, b) => a.startAt.localeCompare(b.startAt));
  const past = rows
    .filter((booking) => !isUpcoming(booking.startAt, booking.status))
    .sort((a, b) => b.startAt.localeCompare(a.startAt));

  const staffOptions = toBookingStaffOptions(team);

  return (
    <AdminBookingsList
      slug={tenant.slug}
      tenantName={tenant.name}
      timezone={tenant.timezone}
      currency={tenant.currency}
      taxRateBps={tenant.taxRateBps}
      todayISO={todayISO}
      upcoming={upcoming}
      past={past}
      staff={staffOptions}
      filterStaff={staffOptions}
      services={toBookingServiceOptions(servicesData.services)}
      filters={{ q, status, staff: staffFilter }}
    />
  );
}
