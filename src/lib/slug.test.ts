import { describe, expect, it } from "vitest";
import { SLUG_PATTERN, validateSlug, normalizeSlug, RESERVED_SLUGS } from "./slug";

describe("validateSlug", () => {
  it("accepts simple lowercase slugs", () => {
    expect(validateSlug("aster-studio")).toEqual({ ok: true });
    expect(validateSlug("ab1")).toEqual({ ok: true });
  });

  it("rejects short, long, and malformed slugs", () => {
    expect(validateSlug("ab").ok).toBe(false);
    expect(validateSlug("a".repeat(31)).ok).toBe(false);
    expect(validateSlug("-studio").ok).toBe(false);
    expect(validateSlug("studio-").ok).toBe(false);
    expect(validateSlug("studio--one").ok).toBe(false);
    expect(validateSlug("Studio One").ok).toBe(false);
    expect(validateSlug("stüdiö").ok).toBe(false);
  });

  it("rejects every reserved slug", () => {
    for (const slug of RESERVED_SLUGS) {
      const result = validateSlug(slug);
      expect(result.ok, slug).toBe(false);
      if (!result.ok && SLUG_PATTERN.test(slug)) expect(result.reason).toMatch(/reserved/i);
    }
  });
});

describe("normalizeSlug", () => {
  it("lowercases and hyphenates free text", () => {
    expect(normalizeSlug("  Aster Studio!! ")).toBe("aster-studio");
    expect(normalizeSlug("A---B")).toBe("a-b");
  });

  it("trims edge hyphens after truncating to 30 chars", () => {
    expect(normalizeSlug("a".repeat(29) + " bbb")).toBe("a".repeat(29));
    expect(normalizeSlug("a".repeat(29) + "-bbb")).toBe("a".repeat(29));
  });

  it("produces a slug that validates for a typical name", () => {
    const slug = normalizeSlug("The Daily Grind — Barbershop & Co.");
    expect(slug.length).toBeLessThanOrEqual(30);
    expect(validateSlug(slug).ok).toBe(true);
  });
});
