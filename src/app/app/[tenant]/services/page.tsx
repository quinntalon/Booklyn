import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Pencil, Plus, X } from "lucide-react";
import { requireTenant } from "@/lib/auth/guards";
import { getServicesData } from "@/lib/data/admin";
import type { Addon, Category, ServiceRow } from "@/lib/data/types";
import { centsToInput, formatDurationMinutes } from "@/lib/format";
import { Price } from "@/components/price";
import { AdminHeader } from "@/components/admin/admin-header";
import { ActionForm } from "@/components/admin/action-form";
import { Field, Panel } from "@/components/admin/field";
import {
  deleteAddonAction,
  deleteCategoryAction,
  deleteServiceAction,
  saveAddonAction,
  saveCategoryAction,
  saveServiceAction,
  toggleServiceAction,
} from "./actions";
import { cn } from "@/lib/cn";

export const metadata: Metadata = {
  title: "Services",
};

interface ServicesSearchParams {
  cat?: string;
  add?: string;
  edit?: string;
  addon?: string;
  editAddon?: string;
}

export default async function ServicesPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenant: string }>;
  searchParams: Promise<ServicesSearchParams>;
}) {
  const { tenant: slug } = await params;
  const query = await searchParams;
  const { user, tenant } = await requireTenant(slug);
  const { categories, services } = await getServicesData(user.id, tenant.id);
  const base = `/app/${tenant.slug}/services`;
  const currency = tenant.currency;

  const editingCategory =
    query.edit && query.edit !== "new" ? categories.find((c) => c.id === query.edit) : undefined;
  const showCategoryForm = query.add === "category" || Boolean(editingCategory) || query.edit === "new";

  const editingService = query.edit ? services.find((s) => s.id === query.edit) : undefined;
  const showServiceForm = query.add === "service" || Boolean(editingService);

  const parentService = editingService;
  const addonScopeService = parentService ?? services.find((s) => s.id === query.addon);
  const editingAddon = addonScopeService?.addons.find((a) => a.id === query.editAddon);
  const showAddonForm = Boolean(addonScopeService) && (Boolean(query.addon) || Boolean(query.editAddon));

  const activeCategory = query.cat && categories.some((c) => c.id === query.cat) ? query.cat : null;
  const visibleServices = activeCategory
    ? services.filter((s) => s.categoryId === activeCategory)
    : services;

  const grouped = new Map<string | null, ServiceRow[]>();
  for (const service of visibleServices) {
    const key = service.categoryId;
    grouped.set(key, [...(grouped.get(key) ?? []), service]);
  }

  const sections: { category: Category | null; services: ServiceRow[] }[] = [];
  for (const category of categories) {
    if (activeCategory && category.id !== activeCategory) continue;
    sections.push({ category, services: grouped.get(category.id) ?? [] });
  }
  const uncategorized = grouped.get(null) ?? [];
  if (uncategorized.length > 0) sections.push({ category: null, services: uncategorized });

  const activeCount = services.filter((s) => s.isActive).length;

  return (
    <main className="min-h-dvh pb-32">
      <AdminHeader
        eyebrow={tenant.name}
        title="Services"
        backHref={showCategoryForm || showServiceForm ? base : undefined}
        backLabel="Close editor"
        actions={
          !showServiceForm ? (
            <Link href={`${base}?add=service`} aria-label="Add service" className="icon-btn size-10">
              <Plus className="size-[18px]" strokeWidth={2} />
            </Link>
          ) : null
        }
      />

      <div className="flex flex-col gap-4 px-5 pt-4">
        {showCategoryForm ? (
          <Panel
            title={editingCategory ? "Edit category" : "New category"}
            description="Categories group services on your booking page."
          >
            <ActionForm
              action={saveCategoryAction}
              submitLabel={editingCategory ? "Save category" : "Add category"}
            >
              <input type="hidden" name="slug" value={tenant.slug} />
              {editingCategory ? (
                <input type="hidden" name="categoryId" value={editingCategory.id} />
              ) : null}
              <div className="flex flex-col gap-3">
                <Field label="Name">
                  <input
                    name="name"
                    defaultValue={editingCategory?.name ?? ""}
                    placeholder="e.g. Haircuts"
                    required
                    maxLength={60}
                    autoFocus
                  />
                </Field>
                {editingCategory ? (
                  <label className="flex items-center gap-2.5 px-1 text-[13.5px]">
                    <input
                      type="checkbox"
                      name="isActive"
                      defaultChecked={editingCategory.isActive}
                      className="size-4"
                      style={{ accentColor: "var(--active)" }}
                    />
                    Visible on booking page
                  </label>
                ) : null}
              </div>
            </ActionForm>
            <div className="mt-3 flex items-center justify-between">
              <Link href={base} className="text-[13px] font-medium text-muted">
                Cancel
              </Link>
              {editingCategory ? (
                <ActionForm
                  action={deleteCategoryAction}
                  submitLabel="Delete category"
                  pendingLabel="Deleting…"
                  submitClassName="text-[13px] font-semibold text-danger disabled:opacity-50"
                >
                  <input type="hidden" name="slug" value={tenant.slug} />
                  <input type="hidden" name="categoryId" value={editingCategory.id} />
                </ActionForm>
              ) : null}
            </div>
            {editingCategory ? (
              <p className="mt-2 text-[12px] leading-snug text-muted">
                Deleting a category keeps its services and moves them to Uncategorized.
              </p>
            ) : null}
          </Panel>
        ) : null}

        {showServiceForm ? (
          <Panel
            title={editingService ? "Edit service" : "New service"}
            description="Duration and price are shown to customers. Buffers block extra time before and after a booking."
          >
            <ActionForm
              action={saveServiceAction}
              submitLabel={editingService ? "Save service" : "Add service"}
            >
              <input type="hidden" name="slug" value={tenant.slug} />
              {editingService ? (
                <input type="hidden" name="serviceId" value={editingService.id} />
              ) : null}
              <div className="flex flex-col gap-3">
                <Field label="Service name">
                  <input
                    name="name"
                    defaultValue={editingService?.name ?? ""}
                    placeholder="Signature haircut"
                    required
                    maxLength={100}
                    autoFocus
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Duration (min)">
                    <input
                      name="durationMin"
                      inputMode="numeric"
                      defaultValue={editingService?.durationMin ?? 45}
                      required
                    />
                  </Field>
                  <Field label={`Price (${currency})`}>
                    <input
                      name="price"
                      inputMode="decimal"
                      defaultValue={editingService ? centsToInput(editingService.priceCents) : ""}
                      placeholder="45"
                      required
                    />
                  </Field>
                </div>
                <Field label="Category">
                  <select name="categoryId" defaultValue={editingService?.categoryId ?? ""}>
                    <option value="">Uncategorized</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Description">
                  <textarea
                    name="description"
                    rows={2}
                    maxLength={1000}
                    defaultValue={editingService?.description ?? ""}
                    placeholder="What's included?"
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Buffer before (min)">
                    <input
                      name="bufferBeforeMin"
                      inputMode="numeric"
                      defaultValue={editingService?.bufferBeforeMin ?? 0}
                    />
                  </Field>
                  <Field label="Buffer after (min)">
                    <input
                      name="bufferAfterMin"
                      inputMode="numeric"
                      defaultValue={editingService?.bufferAfterMin ?? 0}
                    />
                  </Field>
                </div>
                <label className="flex items-center gap-2.5 px-1 text-[13.5px]">
                  <input
                    type="checkbox"
                    name="isActive"
                    defaultChecked={editingService ? editingService.isActive : true}
                    className="size-4"
                    style={{ accentColor: "var(--active)" }}
                  />
                  Bookable on your page
                </label>
              </div>
            </ActionForm>

            {editingService ? (
              <div className="mt-4 border-t border-line pt-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-[13.5px] font-semibold tracking-[-0.01em]">Add-ons</h3>
                  <Link
                    href={`${base}?edit=${editingService.id}&addon=1`}
                    className="text-[12.5px] font-semibold text-accent"
                  >
                    + Add add-on
                  </Link>
                </div>
                {editingService.addons.length === 0 && !showAddonForm ? (
                  <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
                    Optional extras customers can attach to this service.
                  </p>
                ) : null}
                <ul className="mt-2.5 flex flex-col gap-2">
                  {editingService.addons.map((addon) => (
                    <li
                      key={addon.id}
                      className="flex items-center gap-2 rounded-[14px] bg-panel px-3 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p
                          className={cn(
                            "truncate text-[13px] font-medium",
                            !addon.isActive && "text-muted line-through",
                          )}
                        >
                          {addon.name}
                        </p>
                        <p className="text-[11.5px] text-muted tabular">
                          {addon.durationMin > 0 ? `+${addon.durationMin} min · ` : ""}
                          +<Price cents={addon.priceCents} currency={currency} />
                        </p>
                      </div>
                      <Link
                        href={`${base}?edit=${editingService.id}&editAddon=${addon.id}`}
                        aria-label={`Edit ${addon.name}`}
                        className="grid size-8 place-items-center rounded-full text-muted active:bg-surface"
                      >
                        <Pencil className="size-3.5" strokeWidth={1.9} />
                      </Link>
                      <ActionForm
                        action={deleteAddonAction}
                        submitLabel="Remove"
                        pendingLabel="…"
                        submitClassName="rounded-full px-2.5 py-1 text-[12px] font-medium text-danger active:bg-surface disabled:opacity-50"
                      >
                        <input type="hidden" name="slug" value={tenant.slug} />
                        <input type="hidden" name="addonId" value={addon.id} />
                      </ActionForm>
                    </li>
                  ))}
                </ul>
                {showAddonForm && addonScopeService ? (
                  <div className="mt-3 rounded-[16px] bg-panel p-3.5">
                    <div className="flex items-center justify-between">
                      <p className="text-[12.5px] font-semibold">
                        {editingAddon ? "Edit add-on" : "New add-on"}
                      </p>
                      <Link
                        href={`${base}?edit=${addonScopeService.id}`}
                        aria-label="Close add-on editor"
                        className="grid size-7 place-items-center rounded-full text-muted"
                      >
                        <X className="size-3.5" strokeWidth={2} />
                      </Link>
                    </div>
                    <div className="mt-2">
                      <AddonForm
                        slug={tenant.slug}
                        serviceId={addonScopeService.id}
                        addon={editingAddon}
                        currency={currency}
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="mt-4 flex items-center justify-between">
              <Link href={base} className="text-[13px] font-medium text-muted">
                Cancel
              </Link>
              {editingService ? (
                <ActionForm
                  action={deleteServiceAction}
                  submitLabel="Delete service"
                  pendingLabel="Deleting…"
                  submitClassName="text-[13px] font-semibold text-danger disabled:opacity-50"
                >
                  <input type="hidden" name="slug" value={tenant.slug} />
                  <input type="hidden" name="serviceId" value={editingService.id} />
                </ActionForm>
              ) : null}
            </div>
          </Panel>
        ) : null}

        {!showServiceForm && !showCategoryForm ? (
          <>
            <div className="flex items-center justify-between px-1">
              <p className="text-[12.5px] text-muted">
                {services.length} service{services.length === 1 ? "" : "s"} · {activeCount} bookable
              </p>
              <Link href={`${base}?add=category`} className="text-[12.5px] font-semibold text-accent">
                + Category
              </Link>
            </div>

            {categories.length > 0 ? (
              <div className="hide-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
                <Link href={base} className="chip" data-active={activeCategory === null}>
                  All
                </Link>
                {categories.map((category) => (
                  <Link
                    key={category.id}
                    href={`${base}?cat=${category.id}`}
                    className="chip"
                    data-active={activeCategory === category.id}
                  >
                    {category.name}
                    {!category.isActive ? " · hidden" : ""}
                  </Link>
                ))}
              </div>
            ) : null}

            {services.length === 0 ? (
              <div className="rounded-[24px] border border-dashed border-line-strong bg-surface px-5 py-8 text-center">
                <p className="text-[16px] font-semibold tracking-[-0.02em]">No services yet</p>
                <p className="mx-auto mt-1.5 max-w-[250px] text-[13.5px] leading-relaxed text-muted">
                  Add your first bookable service with a duration and price.
                </p>
                <Link href={`${base}?add=service`} className="btn btn-primary mt-4 w-full">
                  <Plus className="size-[18px]" />
                  Add a service
                </Link>
              </div>
            ) : (
              sections.map((section) => (
                <section key={section.category?.id ?? "uncategorized"}>
                  <div className="flex items-center justify-between px-1 pb-2">
                    <div className="flex items-center gap-2">
                      <h2 className="text-[15px] font-semibold tracking-[-0.02em]">
                        {section.category?.name ?? "Uncategorized"}
                      </h2>
                      {section.category && !section.category.isActive ? (
                        <span className="rounded-full bg-panel px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                          Hidden
                        </span>
                      ) : null}
                    </div>
                    {section.category ? (
                      <Link
                        href={`${base}?edit=${section.category.id}`}
                        aria-label={`Edit ${section.category.name}`}
                        className="rounded-full px-2 py-1 text-[12px] font-medium text-muted"
                      >
                        Edit
                      </Link>
                    ) : null}
                  </div>
                  {section.services.length === 0 ? (
                    <p className="rounded-[18px] bg-panel px-4 py-3 text-[12.5px] text-muted">
                      No services in this category yet.
                    </p>
                  ) : (
                    <ul className="flex flex-col gap-2.5">
                      {section.services.map((service) => (
                        <li
                          key={service.id}
                          className={cn(
                            "surface-card flex items-center gap-3 p-2.5",
                            !service.isActive && "opacity-60",
                          )}
                        >
                          <span className="relative block size-[60px] flex-none overflow-hidden rounded-[16px] bg-panel">
                            {service.imageUrl ? (
                              <Image
                                src={service.imageUrl}
                                alt=""
                                fill
                                sizes="60px"
                                className="object-cover"
                              />
                            ) : (
                              <span
                                className="grid size-full place-items-center text-[18px] font-semibold text-[#f6f4ef]"
                                style={{ background: "var(--accent)" }}
                              >
                                {service.name.charAt(0).toUpperCase()}
                              </span>
                            )}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[14.5px] font-semibold tracking-[-0.015em]">
                              {service.name}
                            </p>
                            <p className="mt-0.5 text-[12px] text-muted tabular">
                              {formatDurationMinutes(service.durationMin)} ·{" "}
                              <Price cents={service.priceCents} currency={currency} />
                              {service.addons.length > 0
                                ? ` · ${service.addons.length} add-on${service.addons.length === 1 ? "" : "s"}`
                                : ""}
                            </p>
                            {!service.isActive ? (
                              <p className="mt-1 text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
                                Not bookable
                              </p>
                            ) : null}
                          </div>
                          <div className="flex flex-none flex-col items-end gap-1">
                            <Link
                              href={`${base}?edit=${service.id}`}
                              className="rounded-full px-2.5 py-1.5 text-[12px] font-semibold text-ink active:bg-panel"
                              style={{
                                background: "color-mix(in srgb, var(--accent) 12%, transparent)",
                              }}
                            >
                              Edit
                            </Link>
                            <ActionForm
                              action={toggleServiceAction}
                              submitLabel={service.isActive ? "Hide" : "Show"}
                              pendingLabel="…"
                              submitClassName="rounded-full px-2.5 py-1 text-[12px] font-medium text-muted active:bg-panel disabled:opacity-50"
                            >
                              <input type="hidden" name="slug" value={tenant.slug} />
                              <input type="hidden" name="serviceId" value={service.id} />
                            </ActionForm>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ))
            )}

            {services.length > 0 ? (
              <Link href={`${base}?add=service`} className="btn btn-secondary w-full">
                <Plus className="size-[18px]" />
                Add service
              </Link>
            ) : null}
          </>
        ) : null}
      </div>
    </main>
  );
}

function AddonForm({
  slug,
  serviceId,
  addon,
  currency,
}: {
  slug: string;
  serviceId: string;
  addon?: Addon;
  currency: string;
}) {
  return (
    <ActionForm
      action={saveAddonAction}
      submitLabel={addon ? "Save add-on" : "Add add-on"}
      submitClassName="btn btn-primary mt-3 h-11 min-h-0 w-full text-[13.5px]"
    >
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="serviceId" value={serviceId} />
      {addon ? <input type="hidden" name="addonId" value={addon.id} /> : null}
      <div className="flex flex-col gap-2.5">
        <Field label="Name">
          <input
            name="name"
            defaultValue={addon?.name ?? ""}
            placeholder="Beard trim"
            required
            maxLength={80}
          />
        </Field>
        <div className="grid grid-cols-2 gap-2.5">
          <Field label="Extra minutes">
            <input
              name="durationMin"
              inputMode="numeric"
              defaultValue={addon?.durationMin ?? 0}
            />
          </Field>
          <Field label={`Price (${currency})`}>
            <input
              name="price"
              inputMode="decimal"
              defaultValue={addon ? centsToInput(addon.priceCents) : ""}
              placeholder="15"
              required
            />
          </Field>
        </div>
        <label className="flex items-center gap-2.5 px-1 text-[13px]">
          <input
            type="checkbox"
            name="isActive"
            defaultChecked={addon ? addon.isActive : true}
            className="size-4"
            style={{ accentColor: "var(--active)" }}
          />
          Available
        </label>
      </div>
    </ActionForm>
  );
}
