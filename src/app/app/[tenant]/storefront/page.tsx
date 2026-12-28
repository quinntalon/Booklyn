import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ExternalLink, ImagePlus } from "lucide-react";
import { requireTenant } from "@/lib/auth/guards";
import { getMedia } from "@/lib/data/admin";
import { AdminHeader } from "@/components/admin/admin-header";
import { ActionForm } from "@/components/admin/action-form";
import { Panel } from "@/components/admin/field";
import { BrandEditor } from "@/components/admin/brand-editor";
import { removeImageAction, uploadImageAction } from "./actions";

export const metadata: Metadata = {
  title: "Storefront",
};

export default async function StorefrontPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant: slug } = await params;
  const { user, tenant } = await requireTenant(slug);
  const media = await getMedia(user.id, tenant.id);
  const published = tenant.status === "published";

  return (
    <main className="min-h-dvh pb-32">
      <AdminHeader
        eyebrow={tenant.name}
        title="Storefront"
        actions={
          published ? (
            <Link
              href={`/${tenant.slug}`}
              target="_blank"
              aria-label="Open public page"
              className="icon-btn size-10"
            >
              <ExternalLink className="size-[18px]" strokeWidth={1.9} />
            </Link>
          ) : null
        }
      />

      <div className="flex flex-col gap-4 px-5 pt-4">
        {!published ? (
          <p className="rounded-[16px] bg-panel px-4 py-3 text-[12.5px] leading-relaxed text-muted">
            Your page is a private draft — changes here go live when you publish from the overview.
          </p>
        ) : null}

        <BrandEditor
          slug={tenant.slug}
          name={tenant.name}
          initialAccent={tenant.accentColor}
          initialTheme={tenant.defaultTheme}
          initialAdaptiveNav={tenant.adaptiveNav}
          currency={tenant.currency}
        />

        <Panel title="Logo" description="Square works best. JPG, PNG or WebP up to 5 MB.">
          <div className="flex items-center gap-4">
            <span className="relative block size-[68px] flex-none overflow-hidden rounded-[20px] border border-line bg-panel">
              {tenant.logoUrl ? (
                <Image src={tenant.logoUrl} alt="" fill sizes="68px" className="object-cover" />
              ) : (
                <span className="grid size-full place-items-center text-[22px] font-semibold text-faint">
                  {tenant.name.trim().charAt(0).toUpperCase()}
                </span>
              )}
            </span>
            <div className="min-w-0 flex-1">
              <ImageUploadForm slug={tenant.slug} kind="logo" submitLabel="Upload logo" />
              {tenant.logoUrl ? (
                <RemoveImageForm slug={tenant.slug} kind="logo" label="Remove logo" />
              ) : null}
            </div>
          </div>
        </Panel>

        <Panel title="Cover photo" description="Wide banner at the top of your public page.">
          <div className="relative mb-3 h-[132px] w-full overflow-hidden rounded-[18px] bg-panel">
            {tenant.coverUrl ? (
              <Image
                src={tenant.coverUrl}
                alt=""
                fill
                sizes="390px"
                className="object-cover"
              />
            ) : (
              <span className="grid size-full place-items-center text-[12.5px] text-faint">
                No cover photo yet
              </span>
            )}
          </div>
          <ImageUploadForm slug={tenant.slug} kind="cover" submitLabel="Upload cover" />
          {tenant.coverUrl ? (
            <RemoveImageForm slug={tenant.slug} kind="cover" label="Remove cover" />
          ) : null}
        </Panel>

        <Panel
          title="Gallery"
          description="Show off your space and work. Add a short caption for each photo."
        >
          {media.length === 0 ? (
            <p className="text-[13px] text-muted">No gallery photos yet.</p>
          ) : (
            <ul className="mb-3 grid grid-cols-2 gap-2.5">
              {media.map((item) => (
                <li key={item.id} className="overflow-hidden rounded-[18px] border border-line bg-panel">
                  <div className="relative aspect-[4/3] w-full bg-panel-strong">
                    <Image src={item.url} alt={item.caption} fill sizes="180px" className="object-cover" />
                  </div>
                  <div className="p-2.5">
                    {item.caption ? (
                      <p className="truncate text-[12px] font-medium">{item.caption}</p>
                    ) : (
                      <p className="text-[12px] text-muted">No caption</p>
                    )}
                    <RemoveImageForm
                      slug={tenant.slug}
                      kind="gallery"
                      mediaId={item.id}
                      label="Remove"
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="rounded-[16px] bg-panel p-3.5">
            <p className="flex items-center gap-1.5 text-[12.5px] font-semibold">
              <ImagePlus className="size-4" strokeWidth={1.9} />
              Add a gallery photo
            </p>
            <div className="mt-2.5">
              <ImageUploadForm
                slug={tenant.slug}
                kind="gallery"
                submitLabel="Add photo"
                withCaption
              />
            </div>
          </div>
        </Panel>
      </div>
    </main>
  );
}

function ImageUploadForm({
  slug,
  kind,
  submitLabel,
  withCaption = false,
}: {
  slug: string;
  kind: "logo" | "cover" | "gallery";
  submitLabel: string;
  withCaption?: boolean;
}) {
  return (
    <ActionForm
      action={uploadImageAction}
      submitLabel={submitLabel}
      pendingLabel="Uploading…"
      submitClassName="btn btn-secondary h-10 min-h-0 w-full text-[13px]"
      showSuccess
    >
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="kind" value={kind} />
      <div className="flex flex-col gap-2">
        {withCaption ? (
          <label className="field-shell bg-surface">
            <span className="field-label">Caption (optional)</span>
            <input name="caption" placeholder="Our studio floor" maxLength={120} />
          </label>
        ) : null}
        <input
          type="file"
          name="file"
          accept="image/jpeg,image/png,image/webp"
          required
          className="block w-full text-[12px] file:mr-3 file:rounded-full file:border-0 file:bg-active file:px-3.5 file:py-1.5 file:text-[12px] file:font-semibold file:text-active-ink"
        />
      </div>
    </ActionForm>
  );
}

function RemoveImageForm({
  slug,
  kind,
  mediaId,
  label,
}: {
  slug: string;
  kind: "logo" | "cover" | "gallery";
  mediaId?: string;
  label: string;
}) {
  return (
    <ActionForm
      action={removeImageAction}
      submitLabel={label}
      pendingLabel="Removing…"
      submitClassName="mt-2 text-[12.5px] font-medium text-danger disabled:opacity-50"
    >
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="kind" value={kind} />
      {mediaId ? <input type="hidden" name="mediaId" value={mediaId} /> : null}
    </ActionForm>
  );
}
