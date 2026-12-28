// Admin booking RPC tests: create_booking_as_admin, reschedule_booking_as_admin
// and set_booking_outcome — validation, snapshots, events, slot release and
// membership/RLS guards.
// Run with: npm run test:admin-bookings   (requires `npm run db:start` + migrations)

import { randomBytes, randomUUID } from "node:crypto";
import pg from "pg";

try {
  process.loadEnvFile(".env.local");
} catch {
  // .env.local is optional when DATABASE_URL is already exported.
}

const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://postgres@127.0.0.1:5434/aster_booking";

const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 6 });

let passed = 0;
let failed = 0;

function ok(name) {
  passed += 1;
  console.log(`  PASS  ${name}`);
}

function fail(name, detail) {
  failed += 1;
  console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
}

async function check(name, fn) {
  try {
    const result = await fn();
    if (result === false) fail(name, "assertion returned false");
    else ok(name);
  } catch (error) {
    fail(name, error instanceof Error ? error.message : String(error));
  }
}

async function runRole(role, userId, fn, commit) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify(userId ? { sub: userId, role } : { role }),
    ]);
    await client.query(`set local role ${role}`);
    const result = await fn(client);
    await client.query(commit ? "commit" : "rollback");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

function asRole(role, userId, fn) {
  return runRole(role, userId, fn, false);
}

function asRoleCommit(role, userId, fn) {
  return runRole(role, userId, fn, true);
}

function errorCode(error) {
  const message = error instanceof Error ? error.message : String(error);
  const match = /^([A-Z_]+):/.exec(message);
  return match?.[1] ?? message;
}

async function expectRejects(name, fn, expectedCode) {
  try {
    await fn();
    fail(name, "expected rejection, call succeeded");
  } catch (error) {
    const code = errorCode(error);
    if (expectedCode && code !== expectedCode) {
      fail(name, `expected ${expectedCode}, got ${code}`);
    } else {
      ok(name);
    }
  }
}

async function dbQuery(sql, params = []) {
  const client = await pool.connect();
  try {
    return await client.query(sql, params);
  } finally {
    client.release();
  }
}

function createAdmin(c, args) {
  return c.query(
    `select public.create_booking_as_admin(
       $1, $2, $3::uuid[], $4, $5::timestamptz, $6, $7, $8, $9, $10, $11
     ) as booking`,
    args,
  );
}

function rescheduleAdmin(c, args) {
  return c.query(
    `select public.reschedule_booking_as_admin($1, $2::timestamptz, $3, $4) as result`,
    args,
  );
}

function setOutcome(c, args) {
  return c.query(`select public.set_booking_outcome($1, $2, $3) as result`, args);
}

function ownerCreate(args) {
  return asRoleCommit("authenticated", fx.ownerId, (c) => createAdmin(c, args));
}

function ownerReschedule(args) {
  return asRoleCommit("authenticated", fx.ownerId, (c) => rescheduleAdmin(c, args));
}

function ownerOutcome(args) {
  return asRoleCommit("authenticated", fx.ownerId, (c) => setOutcome(c, args));
}

async function availableSlots(args) {
  const { rows } = await asRole("anon", null, (c) =>
    c.query(
      `select start_at from public.get_available_slots($1, $2, $3::uuid[], $4, $5::date, $6::date)`,
      args,
    ),
  );
  return rows.map((row) => new Date(row.start_at).toISOString());
}

const runId = randomBytes(4).toString("hex");
const slug = `adm-${runId}`;
const draftSlug = `admd-${runId}`;
const suspendedSlug = `adms-${runId}`;
const ownerEmail = `adm-owner-${runId}@test.local`;
const outsiderEmail = `adm-out-${runId}@test.local`;

const futureDate = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
const at = (time) => new Date(`${futureDate}T${time}:00Z`).toISOString();
const pastISO = () => {
  const date = new Date(Date.now() - 60 * 60_000);
  date.setUTCSeconds(0, 0);
  return date.toISOString();
};

const fx = {};

async function setup() {
  const client = await pool.connect();
  try {
    await client.query("begin");

    const owner = await client.query(
      `insert into auth.users (email, encrypted_password, raw_user_meta_data)
       values ($1, 'x', '{}') returning id`,
      [ownerEmail],
    );
    fx.ownerId = owner.rows[0].id;
    const outsider = await client.query(
      `insert into auth.users (email, encrypted_password, raw_user_meta_data)
       values ($1, 'x', '{}') returning id`,
      [outsiderEmail],
    );
    fx.outsiderId = outsider.rows[0].id;

    const tenant = await client.query(
      `insert into public.tenants (
         name, slug, business_type, timezone, currency, status, published_at,
         slot_interval_min, min_notice_min, max_advance_days, allow_staff_selection,
         require_email, payment_mode, tax_rate_bps, created_by
       ) values (
         'Admin Test Studio', $1, 'barber', 'UTC', 'USD', 'published', now(),
         15, 0, 60, true, false, 'none', 825, $2
       ) returning id`,
      [slug, fx.ownerId],
    );
    fx.tenantId = tenant.rows[0].id;
    await client.query(
      `insert into public.tenant_members (tenant_id, user_id, role) values ($1, $2, 'owner')`,
      [fx.tenantId, fx.ownerId],
    );

    const draft = await client.query(
      `insert into public.tenants (name, slug, timezone, currency, status)
       values ('Admin Draft Studio', $1, 'UTC', 'USD', 'draft') returning id`,
      [draftSlug],
    );
    fx.draftTenantId = draft.rows[0].id;
    await client.query(
      `insert into public.tenant_members (tenant_id, user_id, role) values ($1, $2, 'owner')`,
      [fx.draftTenantId, fx.ownerId],
    );

    const suspended = await client.query(
      `insert into public.tenants (name, slug, timezone, currency, status)
       values ('Admin Suspended Studio', $1, 'UTC', 'USD', 'suspended') returning id`,
      [suspendedSlug],
    );
    fx.suspendedTenantId = suspended.rows[0].id;
    await client.query(
      `insert into public.tenant_members (tenant_id, user_id, role) values ($1, $2, 'owner')`,
      [fx.suspendedTenantId, fx.ownerId],
    );

    const service = await client.query(
      `insert into public.services (tenant_id, name, duration_min, price_cents, sort_order)
       values ($1, 'Signature Cut', 45, 4500, 1) returning id`,
      [fx.tenantId],
    );
    fx.serviceId = service.rows[0].id;

    const inactiveService = await client.query(
      `insert into public.services (tenant_id, name, duration_min, price_cents, is_active)
       values ($1, 'Retired Cut', 30, 3000, false) returning id`,
      [fx.tenantId],
    );
    fx.inactiveServiceId = inactiveService.rows[0].id;

    const otherService = await client.query(
      `insert into public.services (tenant_id, name, duration_min, price_cents, sort_order)
       values ($1, 'Beard Trim', 30, 2500, 2) returning id`,
      [fx.tenantId],
    );
    fx.otherServiceId = otherService.rows[0].id;

    const addon = await client.query(
      `insert into public.service_addons (tenant_id, service_id, name, duration_min, price_cents, sort_order)
       values ($1, $2, 'Hot Towel', 10, 800, 1) returning id`,
      [fx.tenantId, fx.serviceId],
    );
    fx.addonId = addon.rows[0].id;

    const foreignAddon = await client.query(
      `insert into public.service_addons (tenant_id, service_id, name, duration_min, price_cents)
       values ($1, $2, 'Beard Oil', 5, 600) returning id`,
      [fx.tenantId, fx.otherServiceId],
    );
    fx.foreignAddonId = foreignAddon.rows[0].id;

    const staff1 = await client.query(
      `insert into public.staff (tenant_id, display_name, sort_order)
       values ($1, 'First Barber', 1) returning id`,
      [fx.tenantId],
    );
    fx.staff1Id = staff1.rows[0].id;
    const staff2 = await client.query(
      `insert into public.staff (tenant_id, display_name, sort_order)
       values ($1, 'Second Barber', 2) returning id`,
      [fx.tenantId],
    );
    fx.staff2Id = staff2.rows[0].id;
    const staff3 = await client.query(
      `insert into public.staff (tenant_id, display_name, sort_order)
       values ($1, 'Unassigned Barber', 3) returning id`,
      [fx.tenantId],
    );
    fx.staff3Id = staff3.rows[0].id;

    for (const staffId of [fx.staff1Id, fx.staff2Id]) {
      for (const serviceId of [fx.serviceId, fx.otherServiceId]) {
        await client.query(
          `insert into public.staff_services (tenant_id, staff_id, service_id) values ($1, $2, $3)`,
          [fx.tenantId, staffId, serviceId],
        );
      }
      await client.query(
        `insert into public.staff_availability (tenant_id, staff_id, day_of_week, start_time, end_time)
         select $1, $2, d, '09:00', '19:00' from generate_series(0, 6) as d`,
        [fx.tenantId, staffId],
      );
    }

    // Draft tenant fixtures so manual bookings can be taken before publishing.
    const draftService = await client.query(
      `insert into public.services (tenant_id, name, duration_min, price_cents)
       values ($1, 'Draft Cut', 30, 2000) returning id`,
      [fx.draftTenantId],
    );
    fx.draftServiceId = draftService.rows[0].id;
    const draftStaff = await client.query(
      `insert into public.staff (tenant_id, display_name)
       values ($1, 'Draft Barber') returning id`,
      [fx.draftTenantId],
    );
    fx.draftStaffId = draftStaff.rows[0].id;
    await client.query(
      `insert into public.staff_services (tenant_id, staff_id, service_id) values ($1, $2, $3)`,
      [fx.draftTenantId, fx.draftStaffId, fx.draftServiceId],
    );
    await client.query(
      `insert into public.staff_availability (tenant_id, staff_id, day_of_week, start_time, end_time)
       select $1, $2, d, '09:00', '19:00' from generate_series(0, 6) as d`,
      [fx.draftTenantId, fx.draftStaffId],
    );

    await client.query("commit");
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function cleanup() {
  const client = await pool.connect();
  try {
    await client.query(`delete from public.tenants where slug = any($1::text[])`, [
      [slug, draftSlug, suspendedSlug],
    ]);
    await client.query(`delete from auth.users where email = any($1::text[])`, [
      [ownerEmail, outsiderEmail],
    ]);
  } finally {
    client.release();
  }
}

async function run() {
  await setup();
  const bookings = {};

  console.log("\ncreate_booking_as_admin basics");

  await check("member creates booking with snapshot totals, tax, customer, event and admin source", async () => {
    const { rows } = await ownerCreate([
      slug,
      fx.serviceId,
      [fx.addonId],
      null,
      at("10:00"),
      "Jordan Lee",
      "(212) 555-0100",
      "Jordan@Example.com",
      "Call on arrival",
      "Prefers quiet chair",
      `adm-${runId}-1`,
    ]);
    const booking = rows[0].booking;
    bookings.b1 = booking;
    const db = await dbQuery(
      `select b.id, b.customer_id, b.service_name, b.addons_duration_min, b.subtotal_cents,
              b.tax_cents, b.total_cents, b.source, b.created_by, b.internal_notes,
              b.customer_notes, b.status, b.payment_status, b.payment_mode,
              b.start_at, b.end_at, b.block_start_at, b.block_end_at, b.request_key
       from public.bookings b where b.id = $1`,
      [booking.id],
    );
    const row = db.rows[0];
    const events = await dbQuery(
      `select event_type, actor, metadata from public.booking_events where booking_id = $1`,
      [booking.id],
    );
    return (
      booking.status === "confirmed" &&
      /^[A-Za-z0-9_-]{43}$/.test(booking.manageToken) &&
      booking.servicePriceCents === 4500 &&
      booking.addonsPriceCents === 800 &&
      booking.subtotalCents === 5300 &&
      booking.taxCents === 437 &&
      booking.totalCents === 5737 &&
      booking.durationMin === 55 &&
      booking.staffId === fx.staff1Id &&
      booking.staffName === "First Barber" &&
      booking.dateISO === futureDate &&
      booking.time24 === "10:00" &&
      booking.tenantSlug === slug &&
      booking.customerPhone === "(212) 555-0100" &&
      booking.customerEmail === "jordan@example.com" &&
      booking.notes === "Call on arrival" &&
      booking.addons.length === 1 &&
      booking.addons[0].name === "Hot Towel" &&
      booking.addons[0].priceCents === 800 &&
      row.source === "admin" &&
      row.created_by === fx.ownerId &&
      row.internal_notes === "Prefers quiet chair" &&
      row.customer_notes === "Call on arrival" &&
      row.payment_status === "not_required" &&
      row.payment_mode === "none" &&
      row.subtotal_cents === 5300 &&
      row.tax_cents === 437 &&
      row.total_cents === 5737 &&
      row.request_key === `adm-${runId}-1` &&
      new Date(row.start_at).toISOString() === at("10:00") &&
      new Date(row.end_at).toISOString() === at("10:55") &&
      new Date(row.block_start_at).toISOString() === at("10:00") &&
      new Date(row.block_end_at).toISOString() === at("10:55") &&
      events.rows.length === 1 &&
      events.rows[0].event_type === "created" &&
      events.rows[0].actor === "business" &&
      events.rows[0].metadata.source === "admin" &&
      events.rows[0].metadata.status === "confirmed"
    );
  });

  await check("explicit staff member is honored", async () => {
    const { rows } = await ownerCreate([
      slug, fx.serviceId, [], fx.staff2Id, at("11:00"),
      "Casey Morgan", "(212) 555-0200", null, "", "", null,
    ]);
    bookings.b2 = rows[0].booking;
    return (
      bookings.b2.staffId === fx.staff2Id &&
      bookings.b2.staffName === "Second Barber" &&
      bookings.b2.taxCents === Math.round((4500 * 825) / 10000) &&
      bookings.b2.totalCents === 4500 + Math.round((4500 * 825) / 10000)
    );
  });

  await check("auto-assign skips a busy team member and picks the next free one", async () => {
    const { rows } = await ownerCreate([
      slug, fx.serviceId, [], null, at("10:00"),
      "Auto Assign", "(212) 555-0210", null, "", "", null,
    ]);
    bookings.b3 = rows[0].booking;
    return bookings.b3.staffId === fx.staff2Id;
  });

  await check("request key replay returns the original booking without creating another", async () => {
    const { rows } = await ownerCreate([
      slug, fx.serviceId, [], null, at("12:00"),
      "Replay Person", "(212) 555-0220", null, "", "", `adm-${runId}-1`,
    ]);
    const replay = rows[0].booking;
    const count = await dbQuery(
      `select count(*)::int as n from public.bookings where request_key = $1`,
      [`adm-${runId}-1`],
    );
    const total = await dbQuery(
      `select count(*)::int as n from public.bookings where tenant_id = $1`,
      [fx.tenantId],
    );
    return (
      replay.id === bookings.b1.id &&
      replay.manageToken === bookings.b1.manageToken &&
      replay.customerName === "Jordan Lee" &&
      count.rows[0].n === 1 &&
      total.rows[0].n === 3
    );
  });

  console.log("\ncustomer linking");

  await check("matching phone reuses the tenant customer and keeps the stored email", async () => {
    const before = await dbQuery(
      `select id, name, phone, email from public.customers where tenant_id = $1`,
      [fx.tenantId],
    );
    const { rows } = await ownerCreate([
      slug, fx.serviceId, [], null, at("13:00"),
      "Jordan Updated", "(212) 555-0100", null, "", "", null,
    ]);
    bookings.b5 = rows[0].booking;
    const after = await dbQuery(
      `select id, name, phone, email from public.customers where tenant_id = $1 order by created_at`,
      [fx.tenantId],
    );
    const first = before.rows.find((row) => row.phone === "2125550100");
    const linked = after.rows.find((row) => row.id === first?.id);
    return (
      before.rows.length === 3 &&
      after.rows.length === 3 &&
      linked?.name === "Jordan Updated" &&
      linked?.email === "jordan@example.com" &&
      bookings.b5.staffId === fx.staff1Id
    );
  });

  await check("matching email (case-insensitive) reuses the customer and updates the phone", async () => {
    const before = await dbQuery(
      `select count(*)::int as n from public.customers where tenant_id = $1`,
      [fx.tenantId],
    );
    const first = await dbQuery(
      `select id from public.customers where tenant_id = $1 and lower(email) = 'jordan@example.com'`,
      [fx.tenantId],
    );
    const { rows } = await ownerCreate([
      slug, fx.serviceId, [], null, at("14:00"),
      "Jordan Third", "(212) 555-0300", "JORDAN@example.com", "", "", null,
    ]);
    bookings.b6 = rows[0].booking;
    const after = await dbQuery(
      `select id, name, phone, email from public.customers where tenant_id = $1`,
      [fx.tenantId],
    );
    const linked = after.rows.find((row) => row.id === first.rows[0]?.id);
    return (
      before.rows[0].n === 3 &&
      after.rows.length === 3 &&
      linked?.phone === "2125550300" &&
      linked?.name === "Jordan Third" &&
      bookings.b6.customerEmail === "jordan@example.com"
    );
  });

  console.log("\ncreate_booking_as_admin validation");

  const rejectCreate = (name, overrides, expectedCode) =>
    expectRejects(
      name,
      () => {
        const args = [
          slug, fx.serviceId, [], null, at("15:00"),
          "Taylor Reed", "(212) 555-0400", null, "", "", null,
        ];
        for (const [index, value] of Object.entries(overrides)) args[Number(index)] = value;
        return asRole("authenticated", fx.ownerId, (c) => createAdmin(c, args));
      },
      expectedCode,
    );

  await rejectCreate("rejects an invalid phone number", { 6: "123" }, "INVALID_INPUT");
  await rejectCreate("rejects an empty customer name", { 5: "   " }, "INVALID_INPUT");
  await rejectCreate("rejects an invalid email address", { 7: "not-an-email" }, "INVALID_INPUT");
  await rejectCreate("rejects an inactive service", { 1: fx.inactiveServiceId }, "SERVICE_UNAVAILABLE");
  await rejectCreate(
    "rejects an add-on from another service",
    { 2: [fx.foreignAddonId] },
    "INVALID_INPUT",
  );
  await rejectCreate(
    "rejects a staff member not assigned to the service",
    { 3: fx.staff3Id },
    "STAFF_UNAVAILABLE",
  );
  await rejectCreate("rejects a start time off the slot grid", { 4: at("15:07") }, "SLOT_UNAVAILABLE");
  await rejectCreate(
    "rejects a time outside working hours",
    { 3: fx.staff1Id, 4: at("20:00") },
    "SLOT_UNAVAILABLE",
  );
  await rejectCreate(
    "rejects a past start time",
    { 4: pastISO() },
    "SLOT_UNAVAILABLE",
  );
  await rejectCreate(
    "rejects an overlapping booking for the requested staff member",
    { 3: fx.staff1Id, 4: at("10:00") },
    "SLOT_UNAVAILABLE",
  );
  await rejectCreate(
    "rejects an unknown tenant slug",
    { 0: `missing-${runId}` },
    "TENANT_UNAVAILABLE",
  );
  await rejectCreate(
    "rejects a suspended tenant",
    { 0: suspendedSlug, 1: fx.serviceId },
    "TENANT_UNAVAILABLE",
  );

  await expectRejects(
    "rejects a closure conflict",
    async () => {
      await dbQuery(
        `insert into public.tenant_closures (tenant_id, start_at, end_at, reason)
         values ($1, $2::timestamptz, $3::timestamptz, 'Test closure')`,
        [fx.tenantId, at("15:00"), at("16:00")],
      );
      try {
        await asRole("authenticated", fx.ownerId, (c) =>
          createAdmin(c, [
            slug, fx.serviceId, [], fx.staff1Id, at("15:00"),
            "Taylor Reed", "(212) 555-0400", null, "", "", null,
          ]),
        );
      } finally {
        await dbQuery(
          `delete from public.tenant_closures where tenant_id = $1 and reason = 'Test closure'`,
          [fx.tenantId],
        );
      }
    },
    "SLOT_UNAVAILABLE",
  );

  await expectRejects(
    "rejects a staff time-off conflict",
    async () => {
      await dbQuery(
        `insert into public.staff_time_off (tenant_id, staff_id, start_at, end_at, reason)
         values ($1, $2, $3::timestamptz, $4::timestamptz, 'Test time off')`,
        [fx.tenantId, fx.staff2Id, at("15:00"), at("16:00")],
      );
      try {
        await asRole("authenticated", fx.ownerId, (c) =>
          createAdmin(c, [
            slug, fx.serviceId, [], fx.staff2Id, at("15:00"),
            "Taylor Reed", "(212) 555-0400", null, "", "", null,
          ]),
        );
      } finally {
        await dbQuery(
          `delete from public.staff_time_off where tenant_id = $1 and reason = 'Test time off'`,
          [fx.tenantId],
        );
      }
    },
    "SLOT_UNAVAILABLE",
  );

  await expectRejects(
    "non-member cannot create a booking",
    () =>
      asRole("authenticated", fx.outsiderId, (c) =>
        createAdmin(c, [
          slug, fx.serviceId, [], null, at("16:00"),
          "Outsider", "(212) 555-0500", null, "", "", null,
        ]),
      ),
    "FORBIDDEN",
  );

  await expectRejects("anonymous cannot call create_booking_as_admin", () =>
    asRole("anon", null, (c) =>
      createAdmin(c, [
        slug, fx.serviceId, [], null, at("16:00"),
        "Anon", "(212) 555-0501", null, "", "", null,
      ]),
    ),
  );

  await expectRejects("members cannot insert bookings directly", () =>
    asRole("authenticated", fx.ownerId, (c) =>
      c.query(
        `insert into public.bookings (
           tenant_id, customer_id, staff_id, service_id, currency, start_at, end_at,
           block_start_at, block_end_at, service_name, service_duration_min,
           service_price_cents, subtotal_cents, total_cents, customer_name,
           customer_phone, manage_token
         ) values ($1, gen_random_uuid(), $2, $3, 'USD', now(), now() + interval '30 min',
           now(), now() + interval '30 min', 'X', 30, 100, 100, 100, 'X', '1234567', gen_random_uuid()::text)`,
        [fx.tenantId, fx.staff1Id, fx.serviceId],
      ),
    ),
  );

  await check("draft tenant members can take a manual booking", async () => {
    const { rows } = await ownerCreate([
      draftSlug, fx.draftServiceId, [], null, at("10:00"),
      "Draft Client", "(212) 555-0600", null, "", "Before launch", null,
    ]);
    const booking = rows[0].booking;
    const db = await dbQuery(
      `select b.id, b.status, b.source, c.id as customer_id
       from public.bookings b
       join public.customers c on c.id = b.customer_id
       where b.id = $1 and b.tenant_id = $2`,
      [booking.id, fx.draftTenantId],
    );
    return (
      booking.status === "confirmed" &&
      booking.staffId === fx.draftStaffId &&
      booking.tenantSlug === draftSlug &&
      db.rows.length === 1 &&
      db.rows[0].source === "admin" &&
      db.rows[0].status === "confirmed"
    );
  });

  console.log("\nreschedule_booking_as_admin");

  await check("reschedule moves the booking, keeps snapshotted duration and logs the event", async () => {
    await dbQuery(`update public.services set duration_min = 30 where id = $1`, [fx.serviceId]);
    try {
      const { rows } = await ownerReschedule([
        bookings.b1.id, at("16:00"), null, "Running late",
      ]);
      const result = rows[0].result;
      const db = await dbQuery(
        `select staff_id, start_at, end_at, block_start_at, block_end_at,
                service_duration_min, addons_duration_min, subtotal_cents, total_cents
         from public.bookings where id = $1`,
        [bookings.b1.id],
      );
      const row = db.rows[0];
      const events = await dbQuery(
        `select metadata from public.booking_events
         where booking_id = $1 and event_type = 'rescheduled'`,
        [bookings.b1.id],
      );
      const meta = events.rows[0]?.metadata ?? {};
      return (
        result.id === bookings.b1.id &&
        result.status === "confirmed" &&
        result.staffId === fx.staff1Id &&
        result.staffName === "First Barber" &&
        new Date(result.startAt).toISOString() === at("16:00") &&
        new Date(result.endAt).toISOString() === at("16:55") &&
        row.staff_id === fx.staff1Id &&
        new Date(row.start_at).toISOString() === at("16:00") &&
        new Date(row.end_at).toISOString() === at("16:55") &&
        new Date(row.block_start_at).toISOString() === at("16:00") &&
        new Date(row.block_end_at).toISOString() === at("16:55") &&
        row.service_duration_min === 45 &&
        row.addons_duration_min === 10 &&
        row.subtotal_cents === 5300 &&
        row.total_cents === 5737 &&
        events.rows.length === 1 &&
        new Date(meta.fromStartAt).toISOString() === at("10:00") &&
        new Date(meta.toStartAt).toISOString() === at("16:00") &&
        meta.fromStaffId === fx.staff1Id &&
        meta.toStaffId === fx.staff1Id &&
        meta.reason === "Running late"
      );
    } finally {
      await dbQuery(`update public.services set duration_min = 45 where id = $1`, [fx.serviceId]);
    }
  });

  await check("old slot stays blocked while another staff booking holds it and the new slot is blocked", async () => {
    const slots = await availableSlots([slug, fx.serviceId, [], fx.staff1Id, futureDate, futureDate]);
    return !slots.includes(at("10:00")) && !slots.includes(at("16:00"));
  });

  await check("rescheduling to the same staff and time is a no-op", async () => {
    const before = await dbQuery(
      `select count(*)::int as n from public.booking_events
       where booking_id = $1 and event_type = 'rescheduled'`,
      [bookings.b1.id],
    );
    const { rows } = await ownerReschedule([bookings.b1.id, at("16:00"), fx.staff1Id, null]);
    const result = rows[0].result;
    const after = await dbQuery(
      `select count(*)::int as n from public.booking_events
       where booking_id = $1 and event_type = 'rescheduled'`,
      [bookings.b1.id],
    );
    return (
      result.staffId === fx.staff1Id &&
      new Date(result.startAt).toISOString() === at("16:00") &&
      after.rows[0].n === before.rows[0].n
    );
  });

  await check("reschedule can move the booking to another eligible staff member", async () => {
    const { rows } = await ownerReschedule([bookings.b1.id, at("17:00"), fx.staff2Id, null]);
    const result = rows[0].result;
    const staff1Slots = await availableSlots([
      slug, fx.serviceId, [], fx.staff1Id, futureDate, futureDate,
    ]);
    const staff2Slots = await availableSlots([
      slug, fx.serviceId, [], fx.staff2Id, futureDate, futureDate,
    ]);
    const db = await dbQuery(
      `select staff_id, start_at, end_at from public.bookings where id = $1`,
      [bookings.b1.id],
    );
    return (
      result.staffId === fx.staff2Id &&
      result.staffName === "Second Barber" &&
      new Date(result.startAt).toISOString() === at("17:00") &&
      new Date(result.endAt).toISOString() === at("17:55") &&
      db.rows[0].staff_id === fx.staff2Id &&
      staff1Slots.includes(at("16:00")) &&
      !staff2Slots.includes(at("17:00"))
    );
  });

  const rejectReschedule = (name, overrides, expectedCode) =>
    expectRejects(
      name,
      () => {
        const args = [bookings.b1.id, at("18:00"), null, null];
        for (const [index, value] of Object.entries(overrides)) args[Number(index)] = value;
        return asRole("authenticated", fx.ownerId, (c) => rescheduleAdmin(c, args));
      },
      expectedCode,
    );

  await rejectReschedule("rejects rescheduling onto another booking", { 1: at("11:00"), 2: fx.staff2Id }, "SLOT_UNAVAILABLE");
  await rejectReschedule("rejects a start time off the slot grid", { 1: at("18:07"), 2: fx.staff2Id }, "SLOT_UNAVAILABLE");
  await rejectReschedule("rejects a time outside working hours", { 1: at("20:00"), 2: fx.staff2Id }, "SLOT_UNAVAILABLE");
  await rejectReschedule(
    "rejects a past start time",
    { 1: pastISO() },
    "SLOT_UNAVAILABLE",
  );
  await rejectReschedule("rejects a null start time", { 1: null }, "INVALID_INPUT");
  await rejectReschedule(
    "rejects staff who are not assigned to the service",
    { 2: fx.staff3Id },
    "STAFF_UNAVAILABLE",
  );

  await expectRejects(
    "rejects rescheduling onto a tenant closure",
    async () => {
      await dbQuery(
        `insert into public.tenant_closures (tenant_id, start_at, end_at, reason)
         values ($1, $2::timestamptz, $3::timestamptz, 'Reschedule closure')`,
        [fx.tenantId, at("18:00"), at("19:00")],
      );
      try {
        await asRole("authenticated", fx.ownerId, (c) =>
          rescheduleAdmin(c, [bookings.b1.id, at("18:00"), fx.staff2Id, null]),
        );
      } finally {
        await dbQuery(
          `delete from public.tenant_closures where tenant_id = $1 and reason = 'Reschedule closure'`,
          [fx.tenantId],
        );
      }
    },
    "SLOT_UNAVAILABLE",
  );

  await expectRejects(
    "rejects rescheduling onto staff time off",
    async () => {
      await dbQuery(
        `insert into public.staff_time_off (tenant_id, staff_id, start_at, end_at, reason)
         values ($1, $2, $3::timestamptz, $4::timestamptz, 'Reschedule time off')`,
        [fx.tenantId, fx.staff2Id, at("18:00"), at("19:00")],
      );
      try {
        await asRole("authenticated", fx.ownerId, (c) =>
          rescheduleAdmin(c, [bookings.b1.id, at("18:00"), fx.staff2Id, null]),
        );
      } finally {
        await dbQuery(
          `delete from public.staff_time_off where tenant_id = $1 and reason = 'Reschedule time off'`,
          [fx.tenantId],
        );
      }
    },
    "SLOT_UNAVAILABLE",
  );

  await expectRejects(
    "rejects rescheduling an unknown booking",
    () =>
      asRole("authenticated", fx.ownerId, (c) =>
        rescheduleAdmin(c, [randomUUID(), at("18:00"), null, null]),
      ),
    "NOT_FOUND",
  );

  await expectRejects(
    "non-member cannot reschedule a booking",
    () =>
      asRole("authenticated", fx.outsiderId, (c) =>
        rescheduleAdmin(c, [bookings.b1.id, at("18:00"), null, null]),
      ),
    "FORBIDDEN",
  );

  console.log("\nset_booking_outcome");

  await check("cancelling a booking records reason, actor and frees the slot", async () => {
    const { rows } = await ownerOutcome([bookings.b5.id, "cancelled", "Customer requested"]);
    const result = rows[0].result;
    const db = await dbQuery(
      `select status, cancelled_at, cancelled_by, cancellation_reason
       from public.bookings where id = $1`,
      [bookings.b5.id],
    );
    const row = db.rows[0];
    const events = await dbQuery(
      `select event_type, actor, metadata from public.booking_events
       where booking_id = $1 and event_type = 'cancelled'`,
      [bookings.b5.id],
    );
    const event = events.rows[0];
    const slots = await availableSlots([
      slug, fx.serviceId, [], fx.staff1Id, futureDate, futureDate,
    ]);
    return (
      result.status === "cancelled" &&
      row.status === "cancelled" &&
      row.cancelled_at !== null &&
      row.cancelled_by === "business" &&
      row.cancellation_reason === "Customer requested" &&
      events.rows.length === 1 &&
      event.actor === "business" &&
      event.metadata.fromStatus === "confirmed" &&
      event.metadata.toStatus === "cancelled" &&
      event.metadata.reason === "Customer requested" &&
      slots.includes(at("13:00"))
    );
  });

  await check("cancelling again is idempotent and logs no extra event", async () => {
    const { rows } = await ownerOutcome([bookings.b5.id, "cancelled", "Again"]);
    const events = await dbQuery(
      `select count(*)::int as n from public.booking_events
       where booking_id = $1 and event_type = 'cancelled'`,
      [bookings.b5.id],
    );
    return rows[0].result.status === "cancelled" && events.rows[0].n === 1;
  });

  await expectRejects(
    "rejects completing a cancelled booking",
    () =>
      asRole("authenticated", fx.ownerId, (c) => setOutcome(c, [bookings.b5.id, "completed", null])),
    "INVALID_INPUT",
  );

  await expectRejects(
    "rejects rescheduling a cancelled booking",
    () =>
      asRole("authenticated", fx.ownerId, (c) =>
        rescheduleAdmin(c, [bookings.b5.id, at("15:00"), null, null]),
      ),
    "INVALID_INPUT",
  );

  await expectRejects(
    "rejects re-confirming a cancelled booking",
    () =>
      asRole("authenticated", fx.ownerId, (c) => setOutcome(c, [bookings.b5.id, "confirmed", null])),
    "INVALID_INPUT",
  );

  await check("completing a confirmed booking records the outcome event", async () => {
    const { rows } = await ownerOutcome([bookings.b6.id, "completed", null]);
    const db = await dbQuery(
      `select status, cancelled_at from public.bookings where id = $1`,
      [bookings.b6.id],
    );
    const events = await dbQuery(
      `select event_type, actor, metadata from public.booking_events
       where booking_id = $1 and event_type = 'completed'`,
      [bookings.b6.id],
    );
    return (
      rows[0].result.status === "completed" &&
      db.rows[0].status === "completed" &&
      db.rows[0].cancelled_at === null &&
      events.rows.length === 1 &&
      events.rows[0].actor === "business" &&
      events.rows[0].metadata.fromStatus === "confirmed" &&
      events.rows[0].metadata.toStatus === "completed"
    );
  });

  await expectRejects(
    "rejects cancelling a completed booking",
    () =>
      asRole("authenticated", fx.ownerId, (c) => setOutcome(c, [bookings.b6.id, "cancelled", null])),
    "INVALID_INPUT",
  );

  await expectRejects(
    "rejects marking a completed booking as no-show",
    () =>
      asRole("authenticated", fx.ownerId, (c) => setOutcome(c, [bookings.b6.id, "no_show", null])),
    "INVALID_INPUT",
  );

  await expectRejects(
    "rejects rescheduling a completed booking",
    () =>
      asRole("authenticated", fx.ownerId, (c) =>
        rescheduleAdmin(c, [bookings.b6.id, at("15:00"), null, null]),
      ),
    "INVALID_INPUT",
  );

  await check("marking a confirmed booking as no-show works", async () => {
    const created = await ownerCreate([
      slug, fx.serviceId, [], null, at("15:00"),
      "No Show Nina", "(212) 555-0700", null, "", "", null,
    ]);
    bookings.b7 = created.rows[0].booking;
    const { rows } = await ownerOutcome([bookings.b7.id, "no_show", null]);
    const db = await dbQuery(
      `select status from public.bookings where id = $1`,
      [bookings.b7.id],
    );
    const events = await dbQuery(
      `select count(*)::int as n from public.booking_events
       where booking_id = $1 and event_type = 'no_show' and actor = 'business'`,
      [bookings.b7.id],
    );
    return (
      rows[0].result.status === "no_show" &&
      db.rows[0].status === "no_show" &&
      events.rows[0].n === 1
    );
  });

  await expectRejects(
    "rejects cancelling a no-show booking",
    () =>
      asRole("authenticated", fx.ownerId, (c) => setOutcome(c, [bookings.b7.id, "cancelled", null])),
    "INVALID_INPUT",
  );

  await check("pending_payment bookings must be confirmed, not completed", async () => {
    const created = await ownerCreate([
      slug, fx.serviceId, [], null, at("16:00"),
      "Pending Pat", "(212) 555-0800", null, "", "", null,
    ]);
    bookings.b8 = created.rows[0].booking;
    await dbQuery(
      `update public.bookings set status = 'pending_payment' where id = $1`,
      [bookings.b8.id],
    );
    let completedRejected = false;
    try {
      await asRole("authenticated", fx.ownerId, (c) =>
        setOutcome(c, [bookings.b8.id, "completed", null]),
      );
    } catch (error) {
      completedRejected = errorCode(error) === "INVALID_INPUT";
    }
    const { rows } = await ownerOutcome([bookings.b8.id, "confirmed", null]);
    const db = await dbQuery(
      `select status from public.bookings where id = $1`,
      [bookings.b8.id],
    );
    const events = await dbQuery(
      `select metadata from public.booking_events
       where booking_id = $1 and event_type = 'confirmed' and actor = 'business'`,
      [bookings.b8.id],
    );
    const again = await ownerOutcome([bookings.b8.id, "confirmed", null]);
    return (
      completedRejected &&
      rows[0].result.status === "confirmed" &&
      db.rows[0].status === "confirmed" &&
      events.rows.length === 1 &&
      events.rows[0].metadata.fromStatus === "pending_payment" &&
      events.rows[0].metadata.toStatus === "confirmed" &&
      again.rows[0].result.status === "confirmed"
    );
  });

  await expectRejects(
    "rejects an unknown outcome status",
    () =>
      asRole("authenticated", fx.ownerId, (c) => setOutcome(c, [bookings.b2.id, "expired", null])),
    "INVALID_INPUT",
  );

  await expectRejects(
    "rejects an overlong cancellation reason",
    () =>
      asRole("authenticated", fx.ownerId, (c) =>
        setOutcome(c, [bookings.b2.id, "cancelled", "x".repeat(301)]),
      ),
    "INVALID_INPUT",
  );

  await expectRejects(
    "rejects an outcome on an unknown booking",
    () =>
      asRole("authenticated", fx.ownerId, (c) =>
        setOutcome(c, [randomUUID(), "completed", null]),
      ),
    "NOT_FOUND",
  );

  await expectRejects(
    "non-member cannot change a booking outcome",
    () =>
      asRole("authenticated", fx.outsiderId, (c) =>
        setOutcome(c, [bookings.b2.id, "completed", null]),
      ),
    "FORBIDDEN",
  );

  await expectRejects("anonymous cannot call set_booking_outcome", () =>
    asRole("anon", null, (c) => setOutcome(c, [bookings.b2.id, "completed", null])),
  );
}

let cleanupFailed = false;
try {
  await run();
} catch (error) {
  console.error("Admin booking test run crashed:", error);
  failed += 1;
  cleanupFailed = true;
} finally {
  await cleanup().catch((error) => {
    console.error("Cleanup failed:", error);
    cleanupFailed = true;
  });
  await pool.end();
}

if (cleanupFailed) failed += 1;

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
