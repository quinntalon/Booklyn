export const RESERVED_SLUGS = new Set([
  "app",
  "api",
  "auth",
  "login",
  "booking",
  "ops",
  "admin",
  "assets",
  "manifest",
  "favicon",
  "robots",
  "sitemap",
  "new",
  "images",
  "media",
  "_next",
]);

export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/;

export function normalizeSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30)
    .replace(/-+$/g, "");
}

export type SlugCheck = { ok: true } | { ok: false; reason: string };

export function validateSlug(slug: string): SlugCheck {
  if (slug.length < 3) return { ok: false, reason: "Use at least 3 characters." };
  if (slug.length > 30) return { ok: false, reason: "Use 30 characters or fewer." };
  if (!SLUG_PATTERN.test(slug) || slug.includes("--")) {
    return {
      ok: false,
      reason: "Use lowercase letters, numbers, or single hyphens, starting and ending with a letter or number.",
    };
  }
  if (RESERVED_SLUGS.has(slug)) return { ok: false, reason: "That address is reserved." };
  return { ok: true };
}
