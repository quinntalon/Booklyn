import type { Metadata } from "next";
import { requireTenant } from "@/lib/auth/guards";
import { getServicesData, getTeamData } from "@/lib/data/admin";
import { listAdminBookings } from "@/lib/data/admin-bookings";
import { getZonedNowInfo, localInputToUtc } from "@/lib/tz";
import { addDaysISO, parseISODateUTC } from "@/lib/booking";
import {
  toBookingServiceOptions,
  toBookingStaffOptions,
} from "@/lib/admin-booking";
import {
  AdminCalendar,
  type CalendarColumn,
} from "@/components/admin/admin-calendar";

export const metadata: Metadata = {
  title: "Calendar",
};

function isValidISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return addDaysISO(value, 0) === value;
}

function localMidnightUTC(dateISO: string, timeZone: string): string {
  const date = localInputToUtc(`${dateISO}T00:00`, timeZone);
  return (date ?? new Date(`${dateISO}T00:00:00Z`)).toISOString();
}

export default async function CalendarPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenant: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { tenant: slug } = await params;
  const { user, tenant } = await requireTenant(slug);
  const query = await searchParams;

  const view = query.view === "week" ? "week" : "day";
  const rawDate = typeof query.date === "string" ? query.date : "";
  const rawStaff = typeof query.staff === "string" ? query.staff : "";
  const { todayISO } = getZonedNowInfo(tenant.timezone);
  const dateISO = isValidISODate(rawDate) ? rawDate : todayISO;
  const weekday = parseISODateUTC(dateISO).getUTCDay();
  const weekStartISO = addDaysISO(dateISO, -((weekday + 6) % 7));

  const rangeStartISO = view === "day" ? dateISO : weekStartISO;
  const rangeEndISO =
    view === "day" ? addDaysISO(dateISO, 1) : addDaysISO(weekStartISO, 7);
  const from = localMidnightUTC(rangeStartISO, tenant.timezone);
  const to = localMidnightUTC(rangeEndISO, tenant.timezone);

  const [servicesData, team] = await Promise.all([
    getServicesData(user.id, tenant.id),
    getTeamData(user.id, tenant.id),
  ]);
  const activeTeam = team.filter((member) => member.isActive);
  const staffFilter = activeTeam.some((member) => member.id === rawStaff)
    ? rawStaff
    : "";

  const rows = await listAdminBookings(user.id, tenant.id, {
    from,
    to,
    staffId: staffFilter || undefined,
    limit: 500,
  });
  const bookings = rows.filter(
    (booking) => booking.status !== "cancelled" && booking.status !== "expired",
  );

  const staffOptions = toBookingStaffOptions(team);
  const columns: CalendarColumn[] = activeTeam
    .filter((member) => !staffFilter || member.id === staffFilter)
    .map((member) => ({
      id: member.id,
      displayName: member.displayName,
      availability: member.availability.map((block) => ({
        dayOfWeek: block.dayOfWeek,
        startTime: block.startTime,
        endTime: block.endTime,
      })),
    }));

  return (
    <AdminCalendar
      slug={tenant.slug}
      tenantName={tenant.name}
      timezone={tenant.timezone}
      currency={tenant.currency}
      taxRateBps={tenant.taxRateBps}
      todayISO={todayISO}
      view={view}
      dateISO={dateISO}
      weekStartISO={weekStartISO}
      columns={columns}
      filterStaff={staffOptions}
      staffFilter={staffFilter}
      bookings={bookings}
      services={toBookingServiceOptions(servicesData.services)}
      staffOptions={staffOptions}
    />
  );
}
