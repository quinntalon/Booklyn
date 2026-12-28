export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export function normalizeHex(value: string): string {
  return value.trim().toUpperCase();
}

export function isHexColor(value: string): boolean {
  return HEX_COLOR.test(value.trim());
}

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

export const MIN_ACCENT_CONTRAST = 3;

const SURFACES = {
  lightCanvas: "#F6F5F2",
  lightSurface: "#FFFFFF",
  darkCanvas: "#17181B",
  darkSurface: "#1E2024",
} as const;

/** Black flips to white on dark surfaces and white flips to black on light ones. */
export function accentForTheme(hex: string, theme: "light" | "dark"): string {
  const color = normalizeHex(hex);
  if (theme === "light" && color === "#FFFFFF") return "#000000";
  if (theme === "dark" && color === "#000000") return "#FFFFFF";
  return color;
}

export function isMonochromeAccent(hex: string): boolean {
  const color = normalizeHex(hex);
  return color === "#000000" || color === "#FFFFFF";
}

export interface AccentReport {
  light: number;
  dark: number;
  ok: boolean;
}

/** Worst-case contrast of the accent against the light and dark surfaces. */
export function accentContrastReport(hex: string): AccentReport {
  const color = normalizeHex(hex);
  if (!HEX_COLOR.test(color)) return { light: 0, dark: 0, ok: false };
  const lightColor = accentForTheme(color, "light");
  const darkColor = accentForTheme(color, "dark");
  const light = Math.min(
    contrastRatio(lightColor, SURFACES.lightCanvas),
    contrastRatio(lightColor, SURFACES.lightSurface),
  );
  const dark = Math.min(
    contrastRatio(darkColor, SURFACES.darkCanvas),
    contrastRatio(darkColor, SURFACES.darkSurface),
  );
  return {
    light: Math.round(light * 100) / 100,
    dark: Math.round(dark * 100) / 100,
    ok: light >= MIN_ACCENT_CONTRAST && dark >= MIN_ACCENT_CONTRAST,
  };
}

export const ACCENT_PRESETS = [
  { name: "Ember", hex: "#E5483F" },
  { name: "Orange", hex: "#EA580C" },
  { name: "Ochre", hex: "#A16207" },
  { name: "Lime", hex: "#4D7C0F" },
  { name: "Green", hex: "#16A34A" },
  { name: "Emerald", hex: "#059669" },
  { name: "Pine", hex: "#0F8A5F" },
  { name: "Teal", hex: "#0D9488" },
  { name: "Cyan", hex: "#0891B2" },
  { name: "Sky", hex: "#0284C7" },
  { name: "Ocean", hex: "#0369A1" },
  { name: "Cobalt", hex: "#2F6FEB" },
  { name: "Indigo", hex: "#4F46E5" },
  { name: "Violet", hex: "#6D4AE6" },
  { name: "Purple", hex: "#9333EA" },
  { name: "Plum", hex: "#7E22CE" },
  { name: "Fuchsia", hex: "#C026D3" },
  { name: "Berry", hex: "#BE185D" },
  { name: "Rose", hex: "#E11D48" },
  { name: "Red", hex: "#DC2626" },
  { name: "Bronze", hex: "#B45309" },
  { name: "Slate", hex: "#475569" },
  { name: "Black", hex: "#000000" },
  { name: "White", hex: "#FFFFFF" },
] as const;
