import { describe, expect, it } from "vitest";
import {
  ACCENT_PRESETS,
  accentContrastReport,
  accentForTheme,
  contrastRatio,
  isHexColor,
  isMonochromeAccent,
  normalizeHex,
  relativeLuminance,
} from "./color";

describe("hex helpers", () => {
  it("validates 6-digit hex colors", () => {
    expect(isHexColor("#E5483F")).toBe(true);
    expect(isHexColor(" #0f8a5f ")).toBe(true);
    expect(isHexColor("#fff")).toBe(false);
    expect(isHexColor("E5483F")).toBe(false);
    expect(isHexColor("#GGGGGG")).toBe(false);
  });

  it("normalizes to uppercase and trims", () => {
    expect(normalizeHex(" #e5483f ")).toBe("#E5483F");
  });
});

describe("contrast", () => {
  it("computes known WCAG ratios", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrastRatio("#FFFFFF", "#FFFFFF")).toBeCloseTo(1, 5);
    expect(relativeLuminance("#FFFFFF")).toBeCloseTo(1, 5);
    expect(relativeLuminance("#000000")).toBeCloseTo(0, 5);
  });

  it("reports preset accents and flags low contrast", () => {
    const report = accentContrastReport("#E5483F");
    expect(report.ok).toBe(true);
    expect(report.light).toBeGreaterThanOrEqual(3);
    expect(typeof report.dark).toBe("number");
    expect(report.dark).toBeGreaterThan(0);
  });

  it("rejects pale accents on light surfaces", () => {
    const pale = accentContrastReport("#FFFFCC");
    expect(pale.light).toBeLessThan(3);
    expect(pale.ok).toBe(false);
  });

  it("returns a failing report for invalid input", () => {
    expect(accentContrastReport("nope")).toEqual({ light: 0, dark: 0, ok: false });
  });

  it("every preset is a valid 6-digit hex", () => {
    for (const preset of ACCENT_PRESETS) {
      expect(isHexColor(preset.hex), preset.name).toBe(true);
    }
  });

  it("detects monochrome accents", () => {
    expect(isMonochromeAccent("#000000")).toBe(true);
    expect(isMonochromeAccent(" #ffffff ")).toBe(true);
    expect(isMonochromeAccent("#E5483F")).toBe(false);
  });

  it("flips black and white accents to stay visible on each theme", () => {
    expect(accentForTheme("#000000", "light")).toBe("#000000");
    expect(accentForTheme("#000000", "dark")).toBe("#FFFFFF");
    expect(accentForTheme("#FFFFFF", "light")).toBe("#000000");
    expect(accentForTheme("#FFFFFF", "dark")).toBe("#FFFFFF");
    expect(accentForTheme("#E5483F", "dark")).toBe("#E5483F");
    expect(accentContrastReport("#000000").ok).toBe(true);
    expect(accentContrastReport("#FFFFFF").ok).toBe(true);
  });
});
