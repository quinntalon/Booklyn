import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { del, put } from "@vercel/blob";

export const UPLOAD_KINDS = ["logo", "cover", "gallery", "services", "staff"] as const;
export type UploadKind = (typeof UPLOAD_KINDS)[number];

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

const IMAGE_TYPES = [
  {
    ext: "jpg",
    mime: "image/jpeg",
    test: (b: Buffer) => b.length > 2 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  {
    ext: "png",
    mime: "image/png",
    test: (b: Buffer) =>
      b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  {
    ext: "webp",
    mime: "image/webp",
    test: (b: Buffer) =>
      b.length > 12 &&
      b.subarray(0, 4).toString("ascii") === "RIFF" &&
      b.subarray(8, 12).toString("ascii") === "WEBP",
  },
];

export function uploadRoot(): string {
  return path.join(process.cwd(), ".data", "uploads");
}

export type UploadResult = { ok: true; url: string } | { ok: false; error: string };

export async function saveUpload(
  tenantId: string,
  kind: UploadKind,
  file: File,
): Promise<UploadResult> {
  if (file.size === 0) return { ok: false, error: "Choose an image file." };
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, error: "Images must be 5 MB or smaller." };

  const buffer = Buffer.from(await file.arrayBuffer());
  const type = IMAGE_TYPES.find((candidate) => candidate.test(buffer));
  if (!type) return { ok: false, error: "Use a JPG, PNG, or WebP image." };

  const fileName = `${randomUUID()}.${type.ext}`;
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const blob = await put(`${tenantId}/${kind}/${fileName}`, buffer, {
      access: "public",
      contentType: type.mime,
    });
    return { ok: true, url: blob.url };
  }
  const dir = path.join(uploadRoot(), tenantId, kind);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, fileName), buffer);
  return { ok: true, url: `/media/${tenantId}/${kind}/${fileName}` };
}

export async function deleteUpload(url: string | null | undefined): Promise<void> {
  if (!url) return;
  if (url.startsWith("https://") && url.includes(".blob.vercel-storage.com")) {
    await del(url).catch(() => {});
    return;
  }
  if (!url.startsWith("/media/")) return;
  const root = path.resolve(uploadRoot());
  const resolved = path.resolve(root, url.slice("/media/".length));
  if (!resolved.startsWith(root + path.sep)) return;
  await fs.rm(resolved, { force: true }).catch(() => {});
}
