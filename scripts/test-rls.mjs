// Cross-tenant isolation and RLS checks against the local Postgres (Supabase-shaped).
// Run with: npm run test:rls   (requires `npm run db:start` and applied migrations)

import { randomBytes } from "node:crypto";
import pg from "pg";

try {
  process.loadEnvFile(".env.local");
} catch {
  // .env.local is optional when DATABASE_URL is already exported.
}

const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://postgres@127.0.0.1:5434/aster_booking";

const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 4 });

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

async function expectRejects(name, fn) {
  await check(name, async () => {
    try {
      await fn();
      return false;
    } catch {
      return true;
    }
  });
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

/** Runs as role and rolls back (probe). */
function asRole(role, userId, fn) {
  return runRole(role, userId, fn, false);
}

/** Runs as role and commits (setup/fixtures). */
function asRoleCommit(role, userId, fn) {
  return runRole(role, userId, fn, true);
}

const runId = randomBytes(4).toString("hex");
const emails = [`rls-a-${runId}@test.local`, `rls-b-${runId}@test.local`];
const slugs = [`rls-a-${runId}`, `rls-b-${runId}`];
const state = {};

async function setup() {
  const client = await pool.connect();
  try {
    const insertUser = async (email, name) => {
      const { rows } = await client.query(
        `insert into auth.users (email, encrypted_password, raw_user_meta_data)
         values ($1, 'x', $2) returning id`,
        [email, JSON.stringify({ full_name: name })],
      );
      return rows[0].id;
    };
    state.userA = await insertUser(emails[0], "Owner A");
    state.userB = await insertUser(emails[1], "Owner B");

    const tenantA = await asRoleCommit("authenticated", state.userA, (c) =>
      c.query(`select id from public.create_tenant($1, $2, 'barber')`, ["RLS Test A", slugs[0]]),
    );
    state.tenantA = tenantA.rows[0].id;

    const tenantB = await asRoleCommit("authenticated", state.userB, (c) =>
      c.query(`select id from public.create_tenant($1, $2, 'salon')`, ["RLS Test B", slugs[1]]),
    );
    state.tenantB = tenantB.rows[0].id;
  } finally {
    client.release();
  }
}

async function cleanup() {
  const client = await pool.connect();
  try {
    await client.query(`delete from public.tenants where slug = any($1::text[])`, [slugs]);
    await client.query(`delete from auth.users where email = any($1::text[])`, [emails]);
  } finally {
    client.release();
  }
}

async function run() {
  await setup();

  console.log("\nDraft privacy & cross-tenant reads");
  await check("owner A can read their own draft tenant", async () => {
    const { rows } = await asRole("authenticated", state.userA, (c) =>
      c.query(`select status from public.tenants where id = $1`, [state.tenantA]),
    );
    return rows.length === 1 && rows[0].status === "draft";
  });

  await check("anonymous cannot read a draft tenant or resolve its slug", async () => {
    const { rows } = await asRole("anon", null, (c) =>
      c.query(`select id from public.tenants where id = $1 or slug = $2`, [
        state.tenantA,
        slugs[0],
      ]),
    );
    return rows.length === 0;
  });

  await check("owner B cannot read tenant A", async () => {
    const { rows } = await asRole("authenticated", state.userB, (c) =>
      c.query(`select id from public.tenants where id = $1`, [state.tenantA]),
    );
    return rows.length === 0;
  });

  await check("owner B sees only their own membership row", async () => {
    const { rows } = await asRole("authenticated", state.userB, (c) =>
      c.query(`select tenant_id from public.tenant_members`),
    );
    return rows.length === 1 && rows[0].tenant_id === state.tenantB;
  });

  await check("owner B can only read their own profile", async () => {
    const { rows } = await asRole("authenticated", state.userB, (c) =>
      c.query(`select id from public.profiles`),
    );
    return rows.length === 1 && rows[0].id === state.userB;
  });

  console.log("\nCross-tenant writes");
  await check("owner B updating tenant A affects zero rows", async () => {
    const result = await asRole("authenticated", state.userB, (c) =>
      c.query(`update public.tenants set name = 'Hacked' where id = $1`, [state.tenantA]),
    );
    return result.rowCount === 0;
  });

  await expectRejects("owner B cannot insert a category into tenant A", () =>
    asRole("authenticated", state.userB, (c) =>
      c.query(`insert into public.service_categories (tenant_id, name) values ($1, 'Intruder')`, [
        state.tenantA,
      ]),
    ),
  );

  await expectRejects("owner B cannot insert staff into tenant A", () =>
    asRole("authenticated", state.userB, (c) =>
      c.query(`insert into public.staff (tenant_id, display_name) values ($1, 'Intruder')`, [
        state.tenantA,
      ]),
    ),
  );

  await expectRejects("owner B cannot insert a closure into tenant A", () =>
    asRole("authenticated", state.userB, (c) =>
      c.query(
        `insert into public.tenant_closures (tenant_id, start_at, end_at) values ($1, now(), now() + interval '1 day')`,
        [state.tenantA],
      ),
    ),
  );

  await expectRejects("owner B cannot move their own tenant data into tenant A", () =>
    asRole("authenticated", state.userB, (c) =>
      c.query(
        `insert into public.services (tenant_id, name, duration_min, price_cents) values ($1, 'Sneaky', 30, 100)`,
        [state.tenantA],
      ),
    ),
  );

  await expectRejects("owner B cannot call publish_tenant for tenant A", () =>
    asRole("authenticated", state.userB, (c) =>
      c.query(`select public.publish_tenant($1)`, [state.tenantA]),
    ),
  );

  await check("owner B gets an empty publish checklist for tenant A", async () => {
    const { rows } = await asRole("authenticated", state.userB, (c) =>
      c.query(`select item from public.tenant_publish_checklist($1)`, [state.tenantA]),
    );
    return rows.length === 0;
  });

  console.log("\nDirect status tampering");
  await expectRejects("members cannot update tenants.status directly", () =>
    asRole("authenticated", state.userA, (c) =>
      c.query(`update public.tenants set status = 'published' where id = $1`, [state.tenantA]),
    ),
  );
  await expectRejects("members cannot update tenants.published_at directly", () =>
    asRole("authenticated", state.userA, (c) =>
      c.query(`update public.tenants set published_at = now() where id = $1`, [state.tenantA]),
    ),
  );
  await expectRejects("anonymous cannot create a tenant", () =>
    asRole("anon", null, (c) =>
      c.query(`select public.create_tenant('Anon Co', $1, 'other')`, [`anon-${runId}`]),
    ),
  );

  console.log("\nCatalog isolation & publish lifecycle");
  // Seed tenant A as its owner (committed so other roles can see after publish).
  const seedA = await pool.connect();
  let categoryId;
  let serviceId;
  let hiddenServiceId;
  let staffId;
  let draftAddonId;
  try {
    await asRoleCommit("authenticated", state.userA, (c) =>
      c.query(
        `update public.tenants set description = 'Neighborhood barbershop' where id = $1`,
        [state.tenantA],
      ),
    );
    const cat = await asRoleCommit("authenticated", state.userA, (c) =>
      c.query(`insert into public.service_categories (tenant_id, name) values ($1, 'Cuts') returning id`, [
        state.tenantA,
      ]),
    );
    categoryId = cat.rows[0].id;
    const svc = await asRoleCommit("authenticated", state.userA, (c) =>
      c.query(
        `insert into public.services (tenant_id, category_id, name, duration_min, price_cents)
         values ($1, $2, 'Signature Cut', 45, 4500) returning id`,
        [state.tenantA, categoryId],
      ),
    );
    serviceId = svc.rows[0].id;
    const hidden = await asRoleCommit("authenticated", state.userA, (c) =>
      c.query(
        `insert into public.services (tenant_id, name, duration_min, price_cents, is_active)
         values ($1, 'Hidden Service', 30, 3000, false) returning id`,
        [state.tenantA],
      ),
    );
    hiddenServiceId = hidden.rows[0].id;
    const addon = await asRoleCommit("authenticated", state.userA, (c) =>
      c.query(
        `insert into public.service_addons (tenant_id, service_id, name, duration_min, price_cents)
         values ($1, $2, 'Hot Towel', 10, 1500) returning id`,
        [state.tenantA, serviceId],
      ),
    );
    draftAddonId = addon.rows[0].id;
    const staff = await asRoleCommit("authenticated", state.userA, (c) =>
      c.query(`insert into public.staff (tenant_id, display_name, title) values ($1, 'Alex', 'Barber') returning id`, [
        state.tenantA,
      ]),
    );
    staffId = staff.rows[0].id;
    await asRoleCommit("authenticated", state.userA, (c) =>
      c.query(`insert into public.staff_services (staff_id, service_id, tenant_id) values ($1, $2, $3)`, [
        staffId,
        serviceId,
        state.tenantA,
      ]),
    );
    await asRoleCommit("authenticated", state.userA, (c) =>
      c.query(
        `insert into public.staff_availability (tenant_id, staff_id, day_of_week, start_time, end_time)
         values ($1, $2, 1, '09:00', '17:00')`,
        [state.tenantA, staffId],
      ),
    );
    await asRoleCommit("authenticated", state.userA, (c) =>
      c.query(
        `insert into public.staff_time_off (tenant_id, staff_id, start_at, end_at, reason)
         values ($1, $2, now(), now() + interval '1 day', 'Private note')`,
        [state.tenantA, staffId],
      ),
    );
    await asRoleCommit("authenticated", state.userA, (c) =>
      c.query(`insert into public.tenant_media (tenant_id, url, caption) values ($1, '/media/x.jpg', 'Studio')`, [
        state.tenantA,
      ]),
    );

    await check("owner B cannot see any of tenant A's catalog or team", async () => {
      const counts = await asRole("authenticated", state.userB, async (c) => {
        const out = [];
        for (const table of [
          "service_categories",
          "services",
          "service_addons",
          "staff",
          "staff_services",
          "staff_availability",
          "staff_time_off",
          "tenant_closures",
          "tenant_media",
        ]) {
          const { rows } = await c.query(`select count(*)::int as n from public.${table} where tenant_id = $1`, [
            state.tenantA,
          ]);
          out.push(rows[0].n);
        }
        return out;
      });
      return counts.every((n) => n === 0);
    });

    await check("owner B cannot update or delete tenant A's service", async () => {
      const updated = await asRole("authenticated", state.userB, (c) =>
        c.query(`update public.services set price_cents = 1 where id = $1`, [serviceId]),
      );
      const deleted = await asRole("authenticated", state.userB, (c) =>
        c.query(`delete from public.services where id = $1`, [serviceId]),
      );
      return updated.rowCount === 0 && deleted.rowCount === 0;
    });

    await check("anonymous sees nothing while tenant A is a draft", async () => {
      const tenants = await asRole("anon", null, (c) =>
        c.query(`select 1 from public.tenants where id = $1`, [state.tenantA]),
      );
      const services = await asRole("anon", null, (c) =>
        c.query(`select 1 from public.services where tenant_id = $1`, [state.tenantA]),
      );
      const media = await asRole("anon", null, (c) =>
        c.query(`select 1 from public.tenant_media where tenant_id = $1`, [state.tenantA]),
      );
      return tenants.rowCount === 0 && services.rowCount === 0 && media.rowCount === 0;
    });

    await expectRejects("publishing is blocked until the checklist is complete (tenant B empty)", () =>
      asRole("authenticated", state.userB, (c) =>
        c.query(`select public.publish_tenant($1)`, [state.tenantB]),
      ),
    );

    await check("checklist for tenant A is complete", async () => {
      const { rows } = await asRole("authenticated", state.userA, (c) =>
        c.query(`select item, ok from public.tenant_publish_checklist($1) order by item`, [state.tenantA]),
      );
      return rows.length === 4 && rows.every((row) => row.ok);
    });

    const published = await asRoleCommit("authenticated", state.userA, (c) =>
      c.query(`select status, published_at from public.publish_tenant($1)`, [state.tenantA]),
    );
    await check("owner A publishes tenant A", () => {
      return published.rows[0].status === "published" && published.rows[0].published_at !== null;
    });

    await check("anonymous can read the published tenant by slug, not the draft tenant B", async () => {
      const a = await asRole("anon", null, (c) =>
        c.query(`select id from public.tenants where slug = $1 and status = 'published'`, [slugs[0]]),
      );
      const b = await asRole("anon", null, (c) =>
        c.query(`select id from public.tenants where slug = $1`, [slugs[1]]),
      );
      return a.rowCount === 1 && b.rowCount === 0;
    });

    await check("anonymous sees only active services and addons after publish", async () => {
      const services = await asRole("anon", null, (c) =>
        c.query(`select id from public.services where tenant_id = $1`, [state.tenantA]),
      );
      const addons = await asRole("anon", null, (c) =>
        c.query(`select id from public.service_addons where tenant_id = $1`, [state.tenantA]),
      );
      const names = services.rows.map((row) => row.id);
      return (
        names.length === 1 &&
        names[0] === serviceId &&
        !names.includes(hiddenServiceId) &&
        addons.rows.length === 1 &&
        addons.rows[0].id === draftAddonId
      );
    });

    await check("anonymous cannot read time off, closures or members of the published tenant", async () => {
      const timeOff = await asRole("anon", null, (c) =>
        c.query(`select 1 from public.staff_time_off where tenant_id = $1`, [state.tenantA]),
      );
      const closures = await asRole("anon", null, (c) =>
        c.query(`select 1 from public.tenant_closures where tenant_id = $1`, [state.tenantA]),
      );
      return timeOff.rowCount === 0 && closures.rowCount === 0;
    });

    await expectRejects("anonymous cannot read tenant_members", () =>
      asRole("anon", null, (c) => c.query(`select 1 from public.tenant_members`)),
    );

    await check("unpublishing hides the tenant and its catalog again", async () => {
      await asRoleCommit("authenticated", state.userA, (c) =>
        c.query(`select public.unpublish_tenant($1)`, [state.tenantA]),
      );
      const tenants = await asRole("anon", null, (c) =>
        c.query(`select 1 from public.tenants where id = $1`, [state.tenantA]),
      );
      const services = await asRole("anon", null, (c) =>
        c.query(`select 1 from public.services where tenant_id = $1`, [state.tenantA]),
      );
      return tenants.rowCount === 0 && services.rowCount === 0;
    });

    console.log("\nSlug rules");
    await check("slug_available reflects taken, reserved and free slugs", async () => {
      const taken = await asRole("anon", null, (c) =>
        c.query(`select public.slug_available($1) as ok`, [slugs[0]]),
      );
      const reserved = await asRole("anon", null, (c) =>
        c.query(`select public.slug_available('app') as ok`),
      );
      const free = await asRole("anon", null, (c) =>
        c.query(`select public.slug_available($1) as ok`, [`free-${runId}`]),
      );
      return taken.rows[0].ok === false && reserved.rows[0].ok === false && free.rows[0].ok === true;
    });

    await expectRejects("create_tenant rejects a taken slug", () =>
      asRole("authenticated", state.userB, (c) =>
        c.query(`select public.create_tenant('Duplicate', $1, 'other')`, [slugs[0]]),
      ),
    );

    await expectRejects("create_tenant rejects a reserved slug", () =>
      asRole("authenticated", state.userB, (c) =>
        c.query(`select public.create_tenant('Reserved', 'admin', 'other')`),
      ),
    );
  } finally {
    seedA.release();
  }

  await cleanup();
}

try {
  await run();
} catch (error) {
  console.error("RLS test run crashed:", error);
  failed += 1;
  await cleanup().catch(() => {});
} finally {
  await pool.end();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
