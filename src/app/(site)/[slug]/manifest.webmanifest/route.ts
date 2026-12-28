import { withRole } from "@/lib/db";

interface ManifestDbRow {
  slug: string;
  name: string;
  description: string;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const tenant = await withRole("anon", null, async (client) => {
    const { rows } = await client.query(
      `select slug, name, description from public.tenants
       where slug = $1 and status = 'published'`,
      [slug],
    );
    return (rows[0] as ManifestDbRow | undefined) ?? null;
  });

  if (!tenant) {
    return Response.json(
      { error: "NOT_FOUND", message: "Business not found." },
      { status: 404 },
    );
  }

  const manifest = {
    name: tenant.name,
    short_name: tenant.name,
    description:
      tenant.description || `Book an appointment at ${tenant.name}.`,
    start_url: `/${tenant.slug}`,
    scope: `/${tenant.slug}`,
    display: "standalone",
    background_color: "#f6f5f2",
    theme_color: "#f6f5f2",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };

  return Response.json(manifest, {
    headers: {
      "Content-Type": "application/manifest+json",
      "Cache-Control": "public, max-age=300",
    },
  });
}
