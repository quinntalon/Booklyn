"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth/guards";
import { withRole } from "@/lib/db";
import { normalizeSlug, validateSlug } from "@/lib/slug";
import { isHexColor, normalizeHex } from "@/lib/color";
import { parseMoneyInput } from "@/lib/format";
import { isSlugAvailable } from "@/lib/data/tenants";
import { describeDbError, int, str } from "@/lib/action-utils";
import { BUSINESS_TYPES, CURRENCIES, TIMEZONES } from "@/lib/data/types";
import { getBusinessCatalog } from "@/lib/business-presets";

export type WizardState = { error?: string } | null;

export interface SlugCheckResult {
  ok: boolean;
  slug: string;
  reason?: string;
}

export async function checkSlugAction(input: string): Promise<SlugCheckResult> {
  const slug = normalizeSlug(input);
  const format = validateSlug(slug);
  if (!format.ok) return { ok: false, slug, reason: format.reason };
  const available = await isSlugAvailable(slug);
  if (!available) return { ok: false, slug, reason: "That address is already taken." };
  return { ok: true, slug };
}

const emailSchema = z.email();

export async function createTenantFromWizardAction(
  _previous: WizardState,
  formData: FormData,
): Promise<WizardState> {
  const user = await requireUser("/app/new");

  const name = str(formData, "name").trim();
  const slug = normalizeSlug(str(formData, "slug"));
  const businessType = str(formData, "businessType");
  const defaultTheme = str(formData, "defaultTheme");
  const timezone = str(formData, "timezone");
  const currency = str(formData, "currency");
  const email = str(formData, "email").trim();
  const accentRaw = str(formData, "accentColor").trim();
  const serviceName = str(formData, "serviceName").trim();

  if (name.length < 2 || name.length > 80) return { error: "Enter a business name (2–80 characters)." };
  const slugCheck = validateSlug(slug);
  if (!slugCheck.ok) return { error: slugCheck.reason };
  if (!BUSINESS_TYPES.some((type) => type.id === businessType)) {
    return { error: "Choose a business type." };
  }
  if (!["system", "light", "dark"].includes(defaultTheme)) {
    return { error: "Choose a default theme." };
  }
  if (!TIMEZONES.some((zone) => zone.id === timezone)) return { error: "Choose a timezone." };
  if (!(CURRENCIES as readonly string[]).includes(currency)) return { error: "Choose a currency." };
  if (email && !emailSchema.safeParse(email).success) {
    return { error: "Enter a valid email address." };
  }
  if (!isHexColor(accentRaw)) return { error: "Enter an accent color like #E5483F." };

  const catalog = getBusinessCatalog(businessType);

  let durationMin = 45;
  let priceCents = 0;
  if (catalog.length === 0 && serviceName) {
    if (serviceName.length > 80) return { error: "Keep the service name under 80 characters." };
    durationMin = int(formData, "durationMin", 0);
    if (durationMin < 5 || durationMin > 1440) {
      return { error: "Service duration must be between 5 and 1440 minutes." };
    }
    const price = parseMoneyInput(str(formData, "price"));
    if (price === null) return { error: "Enter a price like 45 or 45.00." };
    priceCents = price;
  }

  let createdSlug: string;
  try {
    createdSlug = await withRole("authenticated", user.id, async (client) => {
      const created = await client.query(`select id from public.create_tenant($1, $2, $3)`, [
        name,
        slug,
        businessType,
      ]);
      const tenantId = created.rows[0].id as string;

      await client.query(
        `update public.tenants
         set description = $1, phone = $2, email = $3, address_line = $4, city = $5, country = $6,
             timezone = $7, currency = $8, accent_color = $9, default_theme = $10
         where id = $11`,
        [
          str(formData, "description").trim().slice(0, 600),
          str(formData, "phone").trim().slice(0, 40),
          email.slice(0, 120),
          str(formData, "addressLine").trim().slice(0, 160),
          str(formData, "city").trim().slice(0, 80),
          str(formData, "country").trim().slice(0, 80),
          timezone,
          currency,
          normalizeHex(accentRaw),
          defaultTheme,
          tenantId,
        ],
      );

      if (catalog.length > 0) {
        let serviceOrder = 0;
        for (let categoryIndex = 0; categoryIndex < catalog.length; categoryIndex += 1) {
          const category = catalog[categoryIndex];
          const insertedCategory = await client.query(
            `insert into public.service_categories (tenant_id, name, sort_order)
             values ($1, $2, $3) returning id`,
            [tenantId, category.name, categoryIndex + 1],
          );
          for (const preset of category.services) {
            serviceOrder += 1;
            const insertedService = await client.query(
              `insert into public.services (tenant_id, category_id, name, description, duration_min, price_cents, sort_order)
               values ($1, $2, $3, $4, $5, $6, $7) returning id`,
              [
                tenantId,
                insertedCategory.rows[0].id,
                preset.name,
                preset.description,
                preset.durationMin,
                preset.priceCents,
                serviceOrder,
              ],
            );
            for (let addonIndex = 0; addonIndex < preset.addons.length; addonIndex += 1) {
              const addon = preset.addons[addonIndex];
              await client.query(
                `insert into public.service_addons (tenant_id, service_id, name, duration_min, price_cents, sort_order)
                 values ($1, $2, $3, $4, $5, $6)`,
                [
                  tenantId,
                  insertedService.rows[0].id,
                  addon.name,
                  addon.durationMin,
                  addon.priceCents,
                  addonIndex + 1,
                ],
              );
            }
          }
        }
      } else if (serviceName) {
        const categoryName = str(formData, "categoryName").trim().slice(0, 60) || "Services";
        const category = await client.query(
          `insert into public.service_categories (tenant_id, name) values ($1, $2) returning id`,
          [tenantId, categoryName],
        );
        await client.query(
          `insert into public.services (tenant_id, category_id, name, description, duration_min, price_cents)
           values ($1, $2, $3, $4, $5, $6)`,
          [
            tenantId,
            category.rows[0].id,
            serviceName,
            str(formData, "serviceDescription").trim().slice(0, 500),
            durationMin,
            priceCents,
          ],
        );
      }

      return slug;
    });
  } catch (error) {
    return { error: describeDbError(error) };
  }

  redirect(`/app/${createdSlug}`);
}
