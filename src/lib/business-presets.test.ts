import { describe, expect, it } from "vitest";
import { countCatalogServices, getBusinessCatalog } from "./business-presets";

describe("business preset catalogs", () => {
  it("returns a dental starter catalog with valid services", () => {
    const catalog = getBusinessCatalog("dental");
    expect(catalog.length).toBeGreaterThan(0);
    const names = new Set<string>();
    for (const category of catalog) {
      expect(category.name.trim().length).toBeGreaterThan(0);
      expect(category.services.length).toBeGreaterThan(0);
      for (const service of category.services) {
        expect(service.name.trim().length).toBeGreaterThan(0);
        expect(service.description.trim().length).toBeGreaterThan(0);
        expect(service.durationMin).toBeGreaterThanOrEqual(5);
        expect(service.durationMin).toBeLessThanOrEqual(1440);
        expect(Number.isInteger(service.priceCents)).toBe(true);
        expect(service.priceCents).toBeGreaterThanOrEqual(0);
        expect(names.has(service.name)).toBe(false);
        names.add(service.name);
        for (const addon of service.addons) {
          expect(addon.name.trim().length).toBeGreaterThan(0);
          expect(addon.durationMin).toBeGreaterThanOrEqual(0);
          expect(addon.priceCents).toBeGreaterThanOrEqual(0);
        }
      }
    }
    expect(countCatalogServices(catalog)).toBe(names.size);
  });

  it("returns an empty catalog for types without presets", () => {
    expect(getBusinessCatalog("barber")).toEqual([]);
    expect(getBusinessCatalog("unknown")).toEqual([]);
    expect(countCatalogServices([])).toBe(0);
  });
});
