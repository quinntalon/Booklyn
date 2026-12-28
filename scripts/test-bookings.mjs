// create_booking RPC tests: validation, snapshots, slot blocking, idempotency,
// concurrency, exclusion constraint and RLS isolation.
// Run with: npm run test:bookings   (requires `npm run db:start` + migrations)

import { randomBytes } from "node:crypto";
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

/** Probe as role; always rolls back. */
function asRole(role, userId, fn) {
  return runRole(role, userId, fn, false);
}

/** Runs as role and commits. */
function asRoleCommit(role, userId, fn) {
  return runRole(role, userId, fn, true);
}

function asAnon(fn) {
  return asRoleCommit("anon", null, fn);
}

function createBooking(c, args) {
  return c.query(
    `select public.create_booking($1, $2, $3::uuid[], $4, $5::timestamptz, $6, $7, $8, $9, $10) as booking`,
    args,
  );
}

function cancelByToken(c, token, reason = null) {
  return c.query(`select public.cancel_booking_by_token($1, $2) as booking`, [
    token,
    reason,
  ]);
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

const runId = randomBytes(4).toString("hex");
const slug = `bk-${runId}`;
const draftSlug = `bkd-${runId}`;
const ownerEmail = `bk-owner-${runId}@test.local`;
const outsiderEmail = `bk-out-${runId}@test.local`;
const otherEmail = `bk-other-${runId}@test.local`;

const futureDate = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
const at = (time) => new Date(`${futureDate}T${time}:00Z`).toISOString();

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
    const other = await client.query(
      `insert into auth.users (email, encrypted_password, raw_user_meta_data)
       values ($1, 'x', '{}') returning id`,
      [otherEmail],
    );
    fx.otherId = other.rows[0].id;

    const tenant = await client.query(
      `insert into public.tenants (
         name, slug, business_type, timezone, currency, status, published_at,
         slot_interval_min, min_notice_min, max_advance_days, allow_staff_selection,
         require_email, payment_mode, tax_rate_bps, created_by
       ) values (
         'Booking Test Studio', $1, 'barber', 'UTC', 'USD', 'published', now(),
         15, 0, 60, true, false, 'none', 0, $2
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
       values ('Draft Studio', $1, 'UTC', 'USD', 'draft') returning id`,
      [draftSlug],
    );
    fx.draftTenantId = draft.rows[0].id;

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
      [slug, draftSlug],
    ]);
    await client.query(`delete from auth.users where email = any($1::text[])`, [
      [ownerEmail, outsiderEmail, otherEmail],
    ]);
  } finally {
    client.release();
  }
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

async function run() {
  await setup();

  console.log("\ncreate_booking basics");

  let booking = null;
  await check("anonymous create_booking succeeds and snapshots totals, staff, addons", async () => {
    const { rows } = await asAnon((c) =>
      createBooking(c, [
        slug,
        fx.serviceId,
        [fx.addonId],
        null,
        at("10:00"),
        "Jordan Lee",
        "(212) 555-0100",
        "Jordan@Example.com",
        "Please call on arrival",
        `req-${runId}-1`,
      ]),
    );
    booking = rows[0].booking;
    return (
      booking &&
      booking.status === "confirmed" &&
      /^[A-Za-z0-9_-]{43}$/.test(booking.manageToken) &&
      booking.servicePriceCents === 4500 &&
      booking.addonsPriceCents === 800 &&
      booking.subtotalCents === 5300 &&
      booking.totalCents === 5300 &&
      booking.durationMin === 55 &&
      booking.staffId === fx.staff1Id &&
      booking.staffName === "First Barber" &&
      booking.dateISO === futureDate &&
      booking.time24 === "10:00" &&
      booking.tenantSlug === slug &&
      booking.addons.length === 1 &&
      booking.addons[0].name === "Hot Towel" &&
      booking.addons[0].priceCents === 800 &&
      booking.customerEmail === "jordan@example.com"
    );
  });

  await check("booking persists rows, add-ons, created event and normalized customer", async () => {
    const client = await pool.connect();
    try {
      const db = await client.query(
        `select b.id, b.manage_token, b.status, b.total_cents, b.customer_email,
                b.start_at, b.end_at, b.block_start_at, b.block_end_at
         from public.bookings b where b.id = $1`,
        [booking.id],
      );
      const addons = await client.query(
        `select addon_id, name, duration_min, price_cents from public.booking_addons where booking_id = $1`,
        [booking.id],
      );
      const events = await client.query(
        `select event_type from public.booking_events where booking_id = $1`,
        [booking.id],
      );
      const customers = await client.query(
        `select name, phone, email from public.customers where tenant_id = $1`,
        [fx.tenantId],
      );
      const row = db.rows[0];
      const start = new Date(row.start_at).toISOString();
      const end = new Date(row.end_at).toISOString();
      return (
        row.status === "confirmed" &&
        row.total_cents === 5300 &&
        start === new Date(at("10:00")).toISOString() &&
        end === new Date(at("10:55")).toISOString() &&
        new Date(row.block_start_at).toISOString() === start &&
        new Date(row.block_end_at).toISOString() === end &&
        addons.rows.length === 1 &&
        addons.rows[0].addon_id === fx.addonId &&
        events.rows.length === 1 &&
        events.rows[0].event_type === "created" &&
        customers.rows.length === 1 &&
        customers.rows[0].phone === "2125550100" &&
        customers.rows[0].email === "jordan@example.com"
      );
    } finally {
      client.release();
    }
  });

  await check("booked block disappears from availability for everyone until cancelled", async () => {
    const staff1 = await availableSlots([slug, fx.serviceId, [], fx.staff1Id, futureDate, futureDate]);
    const staff2 = await availableSlots([slug, fx.serviceId, [], fx.staff2Id, futureDate, futureDate]);
    const any = await availableSlots([slug, fx.serviceId, [], null, futureDate, futureDate]);
    return (
      !staff1.includes(at("10:00")) &&
      !staff1.includes(at("10:15")) &&
      !staff1.includes(at("10:30")) &&
      staff1.includes(at("09:15")) &&
      staff1.includes(at("11:00")) &&
      !staff2.includes(at("10:00")) &&
      !any.includes(at("10:00"))
    );
  });

  await check("rejects another staff member booking a taken time", async () => {
    let code = null;
    try {
      await asAnon((c) =>
        createBooking(c, [
          slug, fx.serviceId, [], fx.staff2Id, at("10:00"),
          "Morgan", "2125550104", null, "", null,
        ]),
      );
    } catch (error) {
      code = errorCode(error);
    }
    return code === "SLOT_UNAVAILABLE";
  });

  await check("idempotent replay with the same request key returns the same booking", async () => {
    const { rows } = await asAnon((c) =>
      createBooking(c, [
        slug,
        fx.serviceId,
        [fx.addonId],
        null,
        at("10:00"),
        "Someone Else",
        "(212) 555-0199",
        null,
        "",
        `req-${runId}-1`,
      ]),
    );
    const replay = rows[0].booking;
    const count = await asRole("anon", null, async (c) => {
      const result = await c.query(`select 1 from public.bookings`);
      return result.rowCount;
    }).catch(() => "denied");
    const client = await pool.connect();
    let dbCount = 0;
    try {
      const res = await client.query(
        `select count(*)::int as n from public.bookings where request_key = $1`,
        [`req-${runId}-1`],
      );
      dbCount = res.rows[0].n;
    } finally {
      client.release();
    }
    return (
      replay.id === booking.id &&
      replay.manageToken === booking.manageToken &&
      replay.customerName === "Jordan Lee" &&
      dbCount === 1 &&
      count === "denied"
    );
  });

  console.log("\ncreate_booking validation");

  await expectRejects(
    "rejects an inactive service",
    () =>
      asAnon((c) =>
        createBooking(c, [
          slug, fx.inactiveServiceId, [], null, at("12:00"),
          "Taylor", "2125550101", null, "", null,
        ]),
      ),
    "SERVICE_UNAVAILABLE",
  );

  await expectRejects(
    "rejects an add-on that belongs to another service",
    () =>
      asAnon((c) =>
        createBooking(c, [
          slug, fx.serviceId, [fx.foreignAddonId], null, at("12:00"),
          "Taylor", "2125550101", null, "", null,
        ]),
      ),
    "INVALID_INPUT",
  );

  await expectRejects(
    "rejects unknown / unassigned staff",
    () =>
      asAnon((c) =>
        createBooking(c, [
          slug, fx.serviceId, [], fx.otherId, at("12:00"),
          "Taylor", "2125550101", null, "", null,
        ]),
      ),
    "STAFF_UNAVAILABLE",
  );

  await expectRejects(
    "rejects a draft (unpublished) tenant",
    () =>
      asAnon((c) =>
        createBooking(c, [
          draftSlug, fx.serviceId, [], null, at("12:00"),
          "Taylor", "2125550101", null, "", null,
        ]),
      ),
    "TENANT_UNAVAILABLE",
  );

  await expectRejects(
    "rejects a start time off the slot grid",
    () =>
      asAnon((c) =>
        createBooking(c, [
          slug, fx.serviceId, [], fx.staff1Id, at("12:07"),
          "Taylor", "2125550101", null, "", null,
        ]),
      ),
    "SLOT_UNAVAILABLE",
  );

  await expectRejects(
    "rejects a time outside working hours",
    () =>
      asAnon((c) =>
        createBooking(c, [
          slug, fx.serviceId, [], fx.staff1Id, at("20:00"),
          "Taylor", "2125550101", null, "", null,
        ]),
      ),
    "SLOT_UNAVAILABLE",
  );

  await expectRejects(
    "rejects a past start time",
    () => {
      const past = new Date(Date.now() - 60 * 60 * 1000);
      past.setUTCMinutes(Math.floor(past.getUTCMinutes() / 15) * 15, 0, 0);
      return asAnon((c) =>
        createBooking(c, [
          slug, fx.serviceId, [], fx.staff1Id, past.toISOString(),
          "Taylor", "2125550101", null, "", null,
        ]),
      );
    },
    "SLOT_UNAVAILABLE",
  );

  await expectRejects(
    "rejects an invalid phone number",
    () =>
      asAnon((c) =>
        createBooking(c, [
          slug, fx.serviceId, [], fx.staff1Id, at("12:00"),
          "Taylor", "123", null, "", null,
        ]),
      ),
    "INVALID_INPUT",
  );

  await expectRejects(
    "rejects an empty customer name",
    () =>
      asAnon((c) =>
        createBooking(c, [
          slug, fx.serviceId, [], fx.staff1Id, at("12:00"),
          "   ", "2125550101", null, "", null,
        ]),
      ),
    "INVALID_INPUT",
  );

  await expectRejects(
    "rejects a time covered by a tenant closure",
    async () => {
      const client = await pool.connect();
      try {
        await client.query(
          `insert into public.tenant_closures (tenant_id, start_at, end_at, reason)
           values ($1, $2::timestamptz, $3::timestamptz, 'Staff meeting')`,
          [fx.tenantId, at("12:00"), at("13:00")],
        );
      } finally {
        client.release();
      }
      try {
        await asAnon((c) =>
          createBooking(c, [
            slug, fx.serviceId, [], fx.staff1Id, at("12:00"),
            "Taylor", "2125550101", null, "", null,
          ]),
        );
      } finally {
        const cleanupClient = await pool.connect();
        try {
          await cleanupClient.query(
            `delete from public.tenant_closures where tenant_id = $1 and reason = 'Staff meeting'`,
            [fx.tenantId],
          );
        } finally {
          cleanupClient.release();
        }
      }
    },
    "SLOT_UNAVAILABLE",
  );

  await check("requires email when tenant.require_email is on", async () => {
    const client = await pool.connect();
    try {
      await client.query(`update public.tenants set require_email = true where id = $1`, [fx.tenantId]);
    } finally {
      client.release();
    }
    try {
      let missingRejected = false;
      try {
        await asAnon((c) =>
          createBooking(c, [
            slug, fx.serviceId, [], null, at("14:00"),
            "Riley", "2125550102", null, "", null,
          ]),
        );
      } catch (error) {
        missingRejected = errorCode(error) === "INVALID_INPUT";
      }
      const { rows } = await asAnon((c) =>
        createBooking(c, [
          slug, fx.serviceId, [], null, at("14:00"),
          "Riley", "2125550102", "riley@example.com", "", null,
        ]),
      );
      return missingRejected && rows[0].booking.status === "confirmed";
    } finally {
      const reset = await pool.connect();
      try {
        await reset.query(`update public.tenants set require_email = false where id = $1`, [fx.tenantId]);
      } finally {
        reset.release();
      }
    }
  });

  await check("rejects explicit staff when staff selection is disabled, auto-assigns otherwise", async () => {
    const client = await pool.connect();
    try {
      await client.query(
        `update public.tenants set allow_staff_selection = false where id = $1`,
        [fx.tenantId],
      );
    } finally {
      client.release();
    }
    try {
      let rejected = false;
      try {
        await asAnon((c) =>
          createBooking(c, [
            slug, fx.serviceId, [], fx.staff2Id, at("15:00"),
            "Morgan", "2125550103", null, "", null,
          ]),
        );
      } catch (error) {
        rejected = errorCode(error) === "STAFF_UNAVAILABLE";
      }
      const { rows } = await asAnon((c) =>
        createBooking(c, [
          slug, fx.serviceId, [], null, at("15:00"),
          "Morgan", "2125550103", null, "", null,
        ]),
      );
      return rejected && rows[0].booking.status === "confirmed" && rows[0].booking.staffId === fx.staff1Id;
    } finally {
      const reset = await pool.connect();
      try {
        await reset.query(
          `update public.tenants set allow_staff_selection = true where id = $1`,
          [fx.tenantId],
        );
      } finally {
        reset.release();
      }
    }
  });

  console.log("\ncreate_booking concurrency & constraints");

  await check("parallel bookings for the same staff/time yield one success and one SLOT_UNAVAILABLE", async () => {
    const attempt = (name, phone) =>
      asAnon((c) =>
        createBooking(c, [
          slug, fx.serviceId, [], fx.staff2Id, at("11:00"),
          name, phone, null, "", null,
        ]),
      );

    const results = await Promise.allSettled([
      attempt("Runner One", "2125550111"),
      attempt("Runner Two", "2125550112"),
    ]);
    const successes = results.filter((r) => r.status === "fulfilled");
    const failures = results.filter((r) => r.status === "rejected");
    if (successes.length !== 1 || failures.length !== 1) return false;
    const code = errorCode(failures[0].reason);
    const client = await pool.connect();
    let dbCount = 0;
    try {
      const res = await client.query(
        `select count(*)::int as n from public.bookings
         where tenant_id = $1 and staff_id = $2 and start_at = $3::timestamptz and status = 'confirmed'`,
        [fx.tenantId, fx.staff2Id, at("11:00")],
      );
      dbCount = res.rows[0].n;
    } finally {
      client.release();
    }
    return code === "SLOT_UNAVAILABLE" && dbCount === 1;
  });

  await check("parallel bookings for different staff at the same time yield one success and one SLOT_UNAVAILABLE", async () => {
    const attempt = (staffId, name, phone) =>
      asAnon((c) =>
        createBooking(c, [
          slug, fx.serviceId, [], staffId, at("12:00"),
          name, phone, null, "", null,
        ]),
      );

    const results = await Promise.allSettled([
      attempt(fx.staff1Id, "Runner Three", "2125550113"),
      attempt(fx.staff2Id, "Runner Four", "2125550114"),
    ]);
    const successes = results.filter((r) => r.status === "fulfilled");
    const failures = results.filter((r) => r.status === "rejected");
    if (successes.length !== 1 || failures.length !== 1) return false;
    const code = errorCode(failures[0].reason);
    const client = await pool.connect();
    let activeCount = 0;
    try {
      const res = await client.query(
        `select count(*)::int as n from public.bookings
         where tenant_id = $1 and start_at = $2::timestamptz and status = 'confirmed'`,
        [fx.tenantId, at("12:00")],
      );
      activeCount = res.rows[0].n;
    } finally {
      client.release();
    }
    return code === "SLOT_UNAVAILABLE" && activeCount === 1;
  });

  await check("exclusion constraint blocks overlapping confirmed bookings at the database level", async () => {
    const client = await pool.connect();
    try {
      await client.query(
        `insert into public.bookings (
           tenant_id, customer_id, staff_id, service_id, status, payment_mode, payment_status, currency,
           start_at, end_at, block_start_at, block_end_at,
           service_name, service_duration_min, addons_duration_min,
           service_price_cents, addons_price_cents, subtotal_cents, discount_cents, tax_cents,
           total_cents, amount_paid_cents, customer_name, customer_phone, manage_token
         )
         select tenant_id, customer_id, staff_id, service_id, 'confirmed', 'none', 'not_required', currency,
                $2::timestamptz, $3::timestamptz, $2::timestamptz, $3::timestamptz,
                service_name, service_duration_min, 0,
                service_price_cents, 0, service_price_cents, 0, 0,
                service_price_cents, 0, 'Overlap Test', '2125550199', gen_random_uuid()::text
         from public.bookings
         where id = $1`,
        [booking.id, at("10:15"), at("11:00")],
      );
      return false;
    } catch (error) {
      return error?.code === "23P01";
    } finally {
      client.release();
    }
  });

  await check("cancelled booking releases the slot for new bookings", async () => {
    const client = await pool.connect();
    try {
      await client.query(
        `update public.bookings
         set status = 'cancelled', cancelled_at = now(), cancelled_by = 'customer', cancellation_reason = 'Changed plans'
         where id = $1`,
        [booking.id],
      );
    } finally {
      client.release();
    }
    const staff1 = await availableSlots([slug, fx.serviceId, [], fx.staff1Id, futureDate, futureDate]);
    const { rows } = await asAnon((c) =>
      createBooking(c, [
        slug, fx.serviceId, [], fx.staff1Id, at("10:00"),
        "Casey", "2125550120", null, "", null,
      ]),
    );
    return (
      staff1.includes(at("10:00")) &&
      rows[0].booking.status === "confirmed" &&
      rows[0].booking.manageToken !== booking.manageToken
    );
  });

  console.log("\ncancel_booking_by_token");

  // Allow cancelling up to the start time for the normal-path checks; the
  // cutoff-window check sets its own cutoff and restores the default after.
  const cutoffSetup = await pool.connect();
  try {
    await cutoffSetup.query(
      `update public.tenants set cancel_cutoff_hours = 0 where id = $1`,
      [fx.tenantId],
    );
  } finally {
    cutoffSetup.release();
  }

  let cancelTarget = null;
  let cancelResult = null;
  await check(
    "anonymous cancellation updates the booking, logs an event and frees the slot",
    async () => {
      const created = await asAnon((c) =>
        createBooking(c, [
          slug, fx.serviceId, [], fx.staff1Id, at("16:00"),
          "Alex Cancel", "2125550130", null, "", null,
        ]),
      );
      cancelTarget = created.rows[0].booking;
      const before = await availableSlots([
        slug, fx.serviceId, [], fx.staff1Id, futureDate, futureDate,
      ]);
      const { rows } = await asAnon((c) =>
        cancelByToken(c, cancelTarget.manageToken, "Changed plans"),
      );
      cancelResult = rows[0].booking;
      const after = await availableSlots([
        slug, fx.serviceId, [], fx.staff1Id, futureDate, futureDate,
      ]);

      const client = await pool.connect();
      try {
        const db = await client.query(
          `select status::text as status, cancelled_at, cancelled_by, cancellation_reason
           from public.bookings where id = $1`,
          [cancelTarget.id],
        );
        const events = await client.query(
          `select actor, metadata from public.booking_events
           where booking_id = $1 and event_type = 'cancelled'`,
          [cancelTarget.id],
        );
        const row = db.rows[0];
        return (
          !before.includes(at("16:00")) &&
          after.includes(at("16:00")) &&
          cancelResult.status === "cancelled" &&
          typeof cancelResult.cancelledAt === "string" &&
          cancelResult.cancelledBy === "customer" &&
          cancelResult.cancellationReason === "Changed plans" &&
          row.status === "cancelled" &&
          row.cancelled_by === "customer" &&
          row.cancellation_reason === "Changed plans" &&
          row.cancelled_at !== null &&
          events.rows.length === 1 &&
          events.rows[0].actor === "customer" &&
          events.rows[0].metadata?.reason === "Changed plans" &&
          events.rows[0].metadata?.toStatus === "cancelled"
        );
      } finally {
        client.release();
      }
    },
  );

  await check("repeating the cancellation is idempotent", async () => {
    const { rows } = await asAnon((c) =>
      cancelByToken(c, cancelTarget.manageToken, "Again"),
    );
    const again = rows[0].booking;
    const client = await pool.connect();
    try {
      const events = await client.query(
        `select 1 from public.booking_events
         where booking_id = $1 and event_type = 'cancelled'`,
        [cancelTarget.id],
      );
      const db = await client.query(
        `select cancellation_reason from public.bookings where id = $1`,
        [cancelTarget.id],
      );
      return (
        again.status === "cancelled" &&
        again.cancelledAt === cancelResult.cancelledAt &&
        again.cancellationReason === "Changed plans" &&
        events.rowCount === 1 &&
        db.rows[0].cancellation_reason === "Changed plans"
      );
    } finally {
      client.release();
    }
  });

  let windowTarget = null;
  await check("rejects cancellations inside the tenant's cutoff window", async () => {
    const created = await asAnon((c) =>
      createBooking(c, [
        slug, fx.serviceId, [], fx.staff1Id, at("17:00"),
        "Window Test", "2125550131", null, "", null,
      ]),
    );
    windowTarget = created.rows[0].booking;
    const admin = await pool.connect();
    try {
      await admin.query(
        `update public.tenants set cancel_cutoff_hours = 720 where id = $1`,
        [fx.tenantId],
      );
    } finally {
      admin.release();
    }
    try {
      try {
        await asAnon((c) => cancelByToken(c, windowTarget.manageToken, null));
        return false;
      } catch (error) {
        if (errorCode(error) !== "CANCELLATION_CLOSED") throw error;
      }
      const client = await pool.connect();
      try {
        const db = await client.query(
          `select status::text as status from public.bookings where id = $1`,
          [windowTarget.id],
        );
        return db.rows[0].status === "confirmed";
      } finally {
        client.release();
      }
    } finally {
      const reset = await pool.connect();
      try {
        await reset.query(
          `update public.tenants set cancel_cutoff_hours = 24 where id = $1`,
          [fx.tenantId],
        );
      } finally {
        reset.release();
      }
    }
  });

  await expectRejects(
    "rejects cancelling a completed booking",
    async () => {
      const client = await pool.connect();
      try {
        await client.query(
          `update public.bookings set status = 'completed' where id = $1`,
          [windowTarget.id],
        );
      } finally {
        client.release();
      }
      await asAnon((c) => cancelByToken(c, windowTarget.manageToken, null));
    },
    "BOOKING_NOT_CANCELLABLE",
  );

  await check("rejects cancelling a booking that has already started", async () => {
    const created = await asAnon((c) =>
      createBooking(c, [
        slug, fx.serviceId, [], fx.staff1Id, at("18:00"),
        "Started Test", "2125550132", null, "", null,
      ]),
    );
    const target = created.rows[0].booking;
    const client = await pool.connect();
    try {
      await client.query(
        `update public.bookings
         set start_at = now() - interval '2 hours',
             end_at = now() - interval '1 hour',
             block_start_at = now() - interval '2 hours',
             block_end_at = now() - interval '1 hour'
         where id = $1`,
        [target.id],
      );
    } finally {
      client.release();
    }
    try {
      await asAnon((c) => cancelByToken(c, target.manageToken, null));
      return false;
    } catch (error) {
      return errorCode(error) === "CANCELLATION_CLOSED";
    }
  });

  await expectRejects(
    "rejects an unknown token",
    () => asAnon((c) => cancelByToken(c, `missing-${runId}`, null)),
    "BOOKING_NOT_FOUND",
  );

  await expectRejects(
    "rejects a blank token",
    () => asAnon((c) => cancelByToken(c, "   ", null)),
    "INVALID_INPUT",
  );

  await check("rejects a reason longer than 500 characters and keeps the booking active", async () => {
    const created = await asAnon((c) =>
      createBooking(c, [
        slug, fx.serviceId, [], fx.staff2Id, at("13:00"),
        "Reason Test", "2125550133", null, "", null,
      ]),
    );
    const target = created.rows[0].booking;
    let rejected = false;
    try {
      await asAnon((c) => cancelByToken(c, target.manageToken, "x".repeat(501)));
    } catch (error) {
      rejected = errorCode(error) === "INVALID_INPUT";
    }
    const client = await pool.connect();
    try {
      const db = await client.query(
        `select status::text as status from public.bookings where id = $1`,
        [target.id],
      );
      return rejected && db.rows[0].status === "confirmed";
    } finally {
      client.release();
    }
  });

  console.log("\nBookings RLS");

  await expectRejects("anonymous cannot read bookings directly", () =>
    asRole("anon", null, (c) => c.query(`select 1 from public.bookings`)),
  );

  await expectRejects("anonymous cannot read customers directly", () =>
    asRole("anon", null, (c) => c.query(`select 1 from public.customers`)),
  );

  await expectRejects("anonymous cannot cancel by updating bookings directly", () =>
    asRole("anon", null, (c) =>
      c.query(`update public.bookings set status = 'cancelled'`),
    ),
  );

  await check("members see their own tenant's bookings and add-ons/events", async () => {
    const counts = await asRole("authenticated", fx.ownerId, async (c) => {
      const bookings = await c.query(`select count(*)::int as n from public.bookings where tenant_id = $1`, [
        fx.tenantId,
      ]);
      const addons = await c.query(`select count(*)::int as n from public.booking_addons where tenant_id = $1`, [
        fx.tenantId,
      ]);
      const events = await c.query(`select count(*)::int as n from public.booking_events where tenant_id = $1`, [
        fx.tenantId,
      ]);
      const customers = await c.query(`select count(*)::int as n from public.customers where tenant_id = $1`, [
        fx.tenantId,
      ]);
      return [bookings, addons, events, customers].map((r) => r.rows[0].n);
    });
    return counts[0] >= 2 && counts[1] >= 1 && counts[2] >= 2 && counts[3] >= 1;
  });

  await check("non-members see zero bookings, customers, add-ons and events", async () => {
    const counts = await asRole("authenticated", fx.outsiderId, async (c) => {
      const out = [];
      for (const table of [
        "bookings",
        "booking_addons",
        "booking_events",
        "customers",
        "payments",
        "notification_log",
      ]) {
        const { rows } = await c.query(`select count(*)::int as n from public.${table}`);
        out.push(rows[0].n);
      }
      return out;
    });
    return counts.every((n) => n === 0);
  });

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
}

let cleanupFailed = false;
try {
  await run();
} catch (error) {
  console.error("Booking test run crashed:", error);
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
