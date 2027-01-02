import { randomBytes, scryptSync } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadEnv() {
  const envFile = path.join(root, ".env.local");
  if (!fs.existsSync(envFile)) return {};
  const vars = {};
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match) vars[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
  return vars;
}

function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

const DEMO = {
  ownerEmail: "owner@queueup.app",
  ownerName: "Elias Ward",
  ownerPassword: "queueup-demo",
  tenant: {
    name: "QueueUp",
    slug: "queueup",
    businessType: "barber",
    description:
      "Precision cuts, considered beard work, and hot towel rituals in the heart of SoHo. Booked in under a minute.",
    phone: "(212) 555-0148",
    email: "hello@queueup.app",
    addressLine: "214 Mercer Street",
    city: "New York, NY 10012",
    country: "United States",
    timezone: "America/New_York",
    currency: "GHS",
    accentColor: "#E5483F",
    defaultTheme: "system",
    coverUrl: "/images/cover.jpg",
  },
  categories: ["Haircuts", "Beard", "Shave", "Rituals"],
  services: [
    {
      category: "Haircuts",
      name: "Signature Haircut",
      description:
        "A proper consultation, precision scissor cut, and an easy finish that still looks right three weeks later.",
      durationMin: 45,
      priceCents: 4800,
      imageUrl: "/images/service-haircut.jpg",
      addons: [
        { name: "Hot towel finish", durationMin: 10, priceCents: 800 },
        { name: "Scalp massage", durationMin: 15, priceCents: 1400 },
      ],
    },
    {
      category: "Haircuts",
      name: "Skin Fade",
      description:
        "A seamless fade blended to the skin, crisp edges, and a sharp line-up around the hairline.",
      durationMin: 40,
      priceCents: 4200,
      imageUrl: "/images/service-fade.jpg",
      addons: [
        { name: "Beard line-up", durationMin: 10, priceCents: 1000 },
        { name: "Hot towel finish", durationMin: 10, priceCents: 800 },
      ],
    },
    {
      category: "Beard",
      name: "Beard Sculpt",
      description:
        "Shape, trim, and straight-razor detail for a beard that looks considered — never overdone.",
      durationMin: 30,
      priceCents: 2800,
      imageUrl: "/images/service-beard.png",
      addons: [
        { name: "Hot towel finish", durationMin: 10, priceCents: 800 },
        { name: "Beard oil & balm", durationMin: 5, priceCents: 600 },
      ],
    },
    {
      category: "Shave",
      name: "Hot Towel Shave",
      description:
        "Warm towels, rich lather, and a close straight-razor finish, cooled with a light balm.",
      durationMin: 35,
      priceCents: 3600,
      imageUrl: "/images/service-shave.png",
      addons: [
        { name: "Express facial cleanse", durationMin: 10, priceCents: 1000 },
        { name: "Beard oil finish", durationMin: 5, priceCents: 600 },
      ],
    },
    {
      category: "Rituals",
      name: "The Full Reset",
      description:
        "Haircut, beard sculpt, and hot towel shave in one sitting, finished with a scalp massage.",
      durationMin: 80,
      priceCents: 8400,
      imageUrl: "/images/service-full-reset.jpg",
      addons: [
        { name: "Extra scalp massage", durationMin: 15, priceCents: 1400 },
        { name: "Express facial", durationMin: 15, priceCents: 1800 },
      ],
    },
  ],
  staff: [
    { name: "Elias Ward", title: "Founder & master barber", avatarUrl: "/images/team-1.jpg" },
    { name: "Marcus Hale", title: "Senior barber", avatarUrl: "/images/team-2.jpg" },
    { name: "Nora Chen", title: "Cut & texture specialist", avatarUrl: "/images/team-3.jpg" },
  ],
  availability: [
    { days: [2, 3, 4, 5], start: "09:00", end: "19:00" },
    { days: [6], start: "09:00", end: "18:00" },
    { days: [0], start: "10:00", end: "16:00" },
  ],
  gallery: [
    { url: "/images/gallery-1.jpg", caption: "The studio floor at QueueUp" },
    { url: "/images/gallery-3.jpg", caption: "A stylist finishing a blow dry" },
    { url: "/images/service-beard.png", caption: "A beard being shaped with a straight razor" },
  ],
};

async function seed() {
  const env = { ...loadEnv(), ...process.env };
  const connectionString =
    env.DATABASE_URL || "postgres://postgres@127.0.0.1:5434/aster_booking";
  const client = new pg.Client({ connectionString });
  await client.connect();

  try {
    await client.query("begin");

    // Owner account (trigger creates the profile row)
    let ownerId;
    const existingUser = await client.query("select id from auth.users where email = $1", [
      DEMO.ownerEmail,
    ]);
    if (existingUser.rows.length > 0) {
      ownerId = existingUser.rows[0].id;
    } else {
      const inserted = await client.query(
        `insert into auth.users (id, email, encrypted_password, raw_user_meta_data)
         values (gen_random_uuid(), $1, $2, $3) returning id`,
        [
          DEMO.ownerEmail,
          hashPassword(DEMO.ownerPassword),
          JSON.stringify({ full_name: DEMO.ownerName }),
        ],
      );
      ownerId = inserted.rows[0].id;
      console.log(`Created demo owner ${DEMO.ownerEmail} (password: ${DEMO.ownerPassword})`);
    }

    const existingTenant = await client.query(
      "select id from public.tenants where slug = $1",
      [DEMO.tenant.slug],
    );
    if (existingTenant.rows.length > 0) {
      const tenantId = existingTenant.rows[0].id;
      await client.query(
        `insert into public.tenant_members (tenant_id, user_id, role)
         values ($1, $2, 'owner') on conflict do nothing`,
        [tenantId, ownerId],
      );
      console.log("Demo tenant already exists — nothing to seed.");
      await client.query("commit");
      return;
    }

    const t = DEMO.tenant;
    const tenantResult = await client.query(
      `insert into public.tenants (
         name, slug, business_type, description, phone, email, address_line, city, country,
         timezone, currency, accent_color, default_theme, status, published_at,
         cover_url, created_by, allow_staff_selection
       ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'published',now(),$14,$15,true)
       returning id`,
      [
        t.name, t.slug, t.businessType, t.description, t.phone, t.email, t.addressLine,
        t.city, t.country, t.timezone, t.currency, t.accentColor, t.defaultTheme,
        t.coverUrl, ownerId,
      ],
    );
    const tenantId = tenantResult.rows[0].id;

    await client.query(
      `insert into public.tenant_members (tenant_id, user_id, role) values ($1, $2, 'owner')`,
      [tenantId, ownerId],
    );

    const categoryIds = new Map();
    for (let i = 0; i < DEMO.categories.length; i += 1) {
      const result = await client.query(
        `insert into public.service_categories (tenant_id, name, sort_order) values ($1, $2, $3) returning id`,
        [tenantId, DEMO.categories[i], i + 1],
      );
      categoryIds.set(DEMO.categories[i], result.rows[0].id);
    }

    const serviceIds = [];
    for (let i = 0; i < DEMO.services.length; i += 1) {
      const s = DEMO.services[i];
      const result = await client.query(
        `insert into public.services (
           tenant_id, category_id, name, description, duration_min, price_cents, image_url, sort_order
         ) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
        [tenantId, categoryIds.get(s.category), s.name, s.description, s.durationMin, s.priceCents, s.imageUrl, i + 1],
      );
      const serviceId = result.rows[0].id;
      serviceIds.push(serviceId);

      for (let j = 0; j < s.addons.length; j += 1) {
        const a = s.addons[j];
        await client.query(
          `insert into public.service_addons (tenant_id, service_id, name, duration_min, price_cents, sort_order)
           values ($1,$2,$3,$4,$5,$6)`,
          [tenantId, serviceId, a.name, a.durationMin, a.priceCents, j + 1],
        );
      }
    }

    for (let i = 0; i < DEMO.staff.length; i += 1) {
      const member = DEMO.staff[i];
      const result = await client.query(
        `insert into public.staff (tenant_id, display_name, title, avatar_url, sort_order)
         values ($1,$2,$3,$4,$5) returning id`,
        [tenantId, member.name, member.title, member.avatarUrl, i + 1],
      );
      const staffId = result.rows[0].id;

      for (const serviceId of serviceIds) {
        await client.query(
          `insert into public.staff_services (tenant_id, staff_id, service_id) values ($1,$2,$3)`,
          [tenantId, staffId, serviceId],
        );
      }

      for (const block of DEMO.availability) {
        for (const day of block.days) {
          await client.query(
            `insert into public.staff_availability (tenant_id, staff_id, day_of_week, start_time, end_time)
             values ($1,$2,$3,$4,$5)`,
            [tenantId, staffId, day, block.start, block.end],
          );
        }
      }
    }

    for (let i = 0; i < DEMO.gallery.length; i += 1) {
      await client.query(
        `insert into public.tenant_media (tenant_id, url, caption, sort_order) values ($1,$2,$3,$4)`,
        [tenantId, DEMO.gallery[i].url, DEMO.gallery[i].caption, i + 1],
      );
    }

    await client.query("commit");
    console.log(`Seeded demo tenant "${t.name}" (/` + t.slug + ") with catalog, team and hours.");
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}

seed().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
