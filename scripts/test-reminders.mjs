// WhatsApp booking reminder SQL/RPC tests: consent, scheduling, past-window
// skipping, duplicate prevention, reschedule/cancel triggers and RLS.
// Run with: npm run test:reminders   (requires `npm run db:start` + migrations)

import { randomBytes } from "node:crypto";
import pg from "pg";

try {
  process.loadEnvFile(".env.local");
} catch {
  // .env.local is optional when DATABASE_URL is already exported.
}

const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://postgres@127.0.0.1:5434/aster_booking";

const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 5 });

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

function asAnon(fn) {
  return asRoleCommit("anon", null, fn);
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

const STEP_MS = 15 * 60 * 1000;

function alignedIn(minutesFromNow) {
  const base = Math.ceil(Date.now() / STEP_MS) * STEP_MS;
  return new Date(base + minutesFromNow * 60 * 1000).toISOString();
}

const runId = randomBytes(4).toString("hex");
const slug = `rem-${runId}`;
const otherSlug = `remo-${runId}`;
const ownerEmail = `rem-owner-${runId}@test.local`;
const outsiderEmail = `rem-out-${runId}@test.local`;

const fx = {};
const bookings = {};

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
         'Reminder Test Studio', $1, 'barber', 'UTC', 'GHS', 'published', now(),
         15, 0, 60, false, false, 'none', 0, $2
       ) returning id`,
      [slug, fx.ownerId],
    );
    fx.tenantId = tenant.rows[0].id;
    await client.query(
      `insert into public.tenant_members (tenant_id, user_id, role) values ($1, $2, 'owner')`,
      [fx.tenantId, fx.ownerId],
    );

    const otherTenant = await client.query(
      `insert into public.tenants (name, slug, timezone, currency, status)
       values ('Other Reminder Studio', $1, 'UTC', 'GHS', 'draft') returning id`,
      [otherSlug],
    );
    fx.otherTenantId = otherTenant.rows[0].id;

    const service = await client.query(
      `insert into public.services (tenant_id, name, duration_min, price_cents)
       values ($1, 'Signature Cut', 30, 4500) returning id`,
      [fx.tenantId],
    );
    fx.serviceId = service.rows[0].id;

    const staff = await client.query(
      `insert into public.staff (tenant_id, display_name, sort_order)
       values ($1, 'First Barber', 1) returning id`,
      [fx.tenantId],
    );
    fx.staffId = staff.rows[0].id;

    await client.query(
      `insert into public.staff_services (tenant_id, staff_id, service_id) values ($1, $2, $3)`,
      [fx.tenantId, fx.staffId, fx.serviceId],
    );
    await client.query(
      `insert into public.staff_availability (tenant_id, staff_id, day_of_week, start_time, end_time)
       select $1, $2, d, '00:00', '23:59' from generate_series(0, 6) as d`,
      [fx.tenantId, fx.staffId],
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
      [slug, otherSlug],
    ]);
    await client.query(`delete from auth.users where email = any($1::text[])`, [
      [ownerEmail, outsiderEmail],
    ]);
  } finally {
    client.release();
  }
}

async function createBooking(startAt, phone, name, requestKey) {
  const { rows } = await asAnon((c) =>
    c.query(
      `select public.create_booking(
         $1, $2, $3::uuid[], $4, $5::timestamptz, $6, $7, $8, $9, $10
       ) as booking`,
      [slug, fx.serviceId, [], null, startAt, name, phone, null, "", requestKey],
    ),
  );
  return rows[0].booking;
}

function setConsent(token, phone) {
  return asAnon((c) =>
    c.query(`select public.set_booking_reminder_consent($1, $2) as state`, [
      token,
      phone,
    ]),
  );
}

function reminderState(token) {
  return asAnon((c) =>
    c.query(`select public.get_booking_reminder_state($1) as state`, [token]),
  );
}

function dbReminders(bookingId) {
  return pool.query(
    `select hours_before, scheduled_for, status, attempts
     from public.booking_reminders
     where booking_id = $1
     order by hours_before desc`,
    [bookingId],
  );
}

function isoMinusHours(iso, hours) {
  return new Date(new Date(iso).getTime() - hours * 3_600_000).toISOString();
}

async function run() {
  await setup();

  console.log("\ninitial state");

  bookings.main = await createBooking(
    alignedIn(3 * 24 * 60),
    "+233 24 000 0001",
    "Ama Mensah",
    `rem-${runId}-main`,
  );
  bookings.soon = await createBooking(
    alignedIn(180),
    "+233 24 000 0002",
    "Kofi Boateng",
    `rem-${runId}-soon`,
  );
  bookings.urgent = await createBooking(
    alignedIn(60),
    "+233 24 000 0003",
    "Esi Owusu",
    `rem-${runId}-urgent`,
  );

  await check("new booking has no reminder consent or scheduled reminders", async () => {
    const { rows } = await reminderState(bookings.main.manageToken);
    return (
      rows[0].state.granted === false &&
      rows[0].state.whatsappNumber === null &&
      rows[0].state.reminders.length === 0
    );
  });

  console.log("\nconsent validation");

  await expectRejects(
    "consent rejects a local number without a country code",
    () => setConsent(bookings.main.manageToken, "0241234567"),
    "INVALID_INPUT",
  );
  await expectRejects(
    "consent rejects an unknown booking token",
    () => setConsent("not-a-real-token", "+233241234567"),
    "BOOKING_NOT_FOUND",
  );

  console.log("\nconsent + scheduling");

  await check("consent saves normalized number and schedules both reminders", async () => {
    const { rows } = await setConsent(
      bookings.main.manageToken,
      "+233 (24) 111-2222",
    );
    const state = rows[0].state;
    return (
      state.granted === true &&
      state.whatsappNumber === "+233241112222" &&
      state.reminders.length === 2 &&
      state.reminders[0].hoursBefore === 24 &&
      state.reminders[0].status === "pending" &&
      state.reminders[1].hoursBefore === 2 &&
      state.reminders[1].status === "pending" &&
      new Date(state.reminders[0].scheduledFor).toISOString() ===
        isoMinusHours(bookings.main.startAt, 24) &&
      new Date(state.reminders[1].scheduledFor).toISOString() ===
        isoMinusHours(bookings.main.startAt, 2)
    );
  });

  await check("consent persists rows, audit event and public token status", async () => {
    const client = await pool.connect();
    try {
      const consent = await client.query(
        `select whatsapp_number, status, source, granted_at from public.booking_reminder_consents where booking_id = $1`,
        [bookings.main.id],
      );
      const events = await client.query(
        `select event_type, actor from public.booking_events where booking_id = $1 and event_type = 'reminder_consent_granted'`,
        [bookings.main.id],
      );
      const row = consent.rows[0];
      return (
        consent.rows.length === 1 &&
        row.whatsapp_number === "+233241112222" &&
        row.status === "granted" &&
        row.source === "confirmation_page" &&
        row.granted_at instanceof Date &&
        events.rows.length === 1 &&
        events.rows[0].actor === "customer"
      );
    } finally {
      client.release();
    }
  });

  await check("repeating consent updates number without duplicating reminders", async () => {
    const { rows } = await setConsent(
      bookings.main.manageToken,
      "00233241112222",
    );
    const db = await dbReminders(bookings.main.id);
    return (
      rows[0].state.whatsappNumber === "+233241112222" &&
      rows[0].state.reminders.length === 2 &&
      db.rows.length === 2 &&
      db.rows.every((row) => row.status === "pending")
    );
  });

  await check("reminders already in the past are skipped", async () => {
    const { rows: soonRows } = await setConsent(
      bookings.soon.manageToken,
      "+233241112223",
    );
    const soon = soonRows[0].state.reminders;
    const { rows: urgentRows } = await setConsent(
      bookings.urgent.manageToken,
      "+233241112224",
    );
    const urgent = urgentRows[0].state.reminders;
    return (
      soon.find((r) => r.hoursBefore === 24)?.status === "skipped" &&
      soon.find((r) => r.hoursBefore === 2)?.status === "pending" &&
      urgent.every((r) => r.status === "skipped") &&
      urgent.length === 2
    );
  });

  console.log("\nreschedule + cancel sync");

  await check("admin reschedule moves pending reminders to the new times", async () => {
    const newStart = alignedIn(4 * 24 * 60);
    await asRoleCommit("authenticated", fx.ownerId, (c) =>
      c.query(
        `select public.reschedule_booking_as_admin($1, $2::timestamptz, $3, $4)`,
        [bookings.main.id, newStart, fx.staffId, "test reschedule"],
      ),
    );
    const db = await dbReminders(bookings.main.id);
    return (
      db.rows.length === 2 &&
      db.rows[0].hours_before === 24 &&
      db.rows[0].status === "pending" &&
      new Date(db.rows[0].scheduled_for).toISOString() ===
        isoMinusHours(newStart, 24) &&
      new Date(db.rows[1].scheduled_for).toISOString() ===
        isoMinusHours(newStart, 2)
    );
  });

  await check("reschedule revives a previously skipped reminder", async () => {
    const newStart = alignedIn(5 * 24 * 60);
    await asRoleCommit("authenticated", fx.ownerId, (c) =>
      c.query(
        `select public.reschedule_booking_as_admin($1, $2::timestamptz, $3, $4)`,
        [bookings.soon.id, newStart, fx.staffId, "moved out"],
      ),
    );
    const db = await dbReminders(bookings.soon.id);
    return (
      db.rows[0].hours_before === 24 &&
      db.rows[0].status === "pending" &&
      new Date(db.rows[0].scheduled_for).toISOString() ===
        isoMinusHours(newStart, 24) &&
      db.rows[1].status === "pending"
    );
  });

  await check("customer cancellation cancels pending reminders", async () => {
    await asAnon((c) =>
      c.query(`select public.cancel_booking_by_token($1, $2) as booking`, [
        bookings.main.manageToken,
        "test cancel",
      ]),
    );
    const db = await dbReminders(bookings.main.id);
    const { rows } = await reminderState(bookings.main.manageToken);
    return (
      db.rows.length === 2 &&
      db.rows.every((row) => row.status === "cancelled") &&
      rows[0].state.reminders.every((row) => row.status === "cancelled")
    );
  });

  await expectRejects(
    "consent is rejected once a booking is cancelled",
    () => setConsent(bookings.main.manageToken, "+233241112222"),
    "BOOKING_NOT_ACTIVE",
  );

  await check("admin cancellation cancels pending reminders", async () => {
    await asRoleCommit("authenticated", fx.ownerId, (c) =>
      c.query(`select public.set_booking_outcome($1, $2, $3)`, [
        bookings.soon.id,
        "cancelled",
        "admin cancel",
      ]),
    );
    const db = await dbReminders(bookings.soon.id);
    return db.rows.every((row) => row.status === "cancelled");
  });

  console.log("\nRLS");

  await check("tenant members can read consent and reminders", async () => {
    const consent = await asRole("authenticated", fx.ownerId, (c) =>
      c.query(
        `select whatsapp_number from public.booking_reminder_consents where tenant_id = $1`,
        [fx.tenantId],
      ),
    );
    const reminders = await asRole("authenticated", fx.ownerId, (c) =>
      c.query(`select id from public.booking_reminders where tenant_id = $1`, [
        fx.tenantId,
      ]),
    );
    return consent.rows.length === 3 && reminders.rows.length === 6;
  });

  await check("outsiders cannot read consent or reminders", async () => {
    const consent = await asRole("authenticated", fx.outsiderId, (c) =>
      c.query(`select id from public.booking_reminder_consents`),
    );
    const reminders = await asRole("authenticated", fx.outsiderId, (c) =>
      c.query(`select id from public.booking_reminders`),
    );
    return consent.rows.length === 0 && reminders.rows.length === 0;
  });

  await check("clients cannot write reminder tables directly", async () => {
    try {
      await asRole("authenticated", fx.ownerId, (c) =>
        c.query(
          `insert into public.booking_reminders (tenant_id, booking_id, hours_before, scheduled_for)
           values ($1, $2, 24, now())`,
          [fx.tenantId, bookings.urgent.id],
        ),
      );
      return false;
    } catch {
      return true;
    }
  });

  await cleanup();
}

run()
  .catch((error) => {
    fail("suite crashed", error instanceof Error ? error.message : String(error));
  })
  .finally(async () => {
    await pool.end().catch(() => {});
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed > 0 ? 1 : 0);
  });
