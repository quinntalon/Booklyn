import fs from "node:fs/promises";
import path from "node:path";
import { uploadRoot } from "@/lib/storage";

const MIME: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path: segments } = await params;
  if (segments.length !== 3) return new Response("Not found", { status: 404 });

  const [tenantId, kind, fileName] = segments;
  const validTenant = /^[0-9a-f-]{36}$/i.test(tenantId);
  const validKind = /^[a-z]{1,20}$/.test(kind);
  const validFile = /^[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(fileName);
  if (!validTenant || !validKind || !validFile) {
    return new Response("Not found", { status: 404 });
  }

  const root = path.resolve(uploadRoot());
  const resolved = path.resolve(root, tenantId, kind, fileName);
  if (!resolved.startsWith(root + path.sep)) {
    return new Response("Not found", { status: 404 });
  }

  try {
    const data = await fs.readFile(resolved);
    const ext = fileName.split(".").pop() ?? "";
    return new Response(new Uint8Array(data), {
      headers: {
        "content-type": MIME[ext] ?? "application/octet-stream",
        "cache-control": "public, max-age=31536000, immutable",
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
