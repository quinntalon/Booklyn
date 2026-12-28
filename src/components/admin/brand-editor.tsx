"use client";

import { useActionState, useState, type CSSProperties } from "react";
import { Check } from "lucide-react";
import { saveBrandAction } from "@/app/app/[tenant]/storefront/actions";
import type { FormState } from "@/lib/action-utils";
import {
  ACCENT_PRESETS,
  accentContrastReport,
  accentForTheme,
  isHexColor,
  normalizeHex,
  relativeLuminance,
} from "@/lib/color";
import { cn } from "@/lib/cn";

type ThemeChoice = "system" | "light" | "dark";

export function BrandEditor({
  slug,
  name,
  initialAccent,
  initialTheme,
  initialAdaptiveNav,
  currency,
}: {
  slug: string;
  name: string;
  initialAccent: string;
  initialTheme: ThemeChoice;
  initialAdaptiveNav: boolean;
  currency: string;
}) {
  const [accent, setAccent] = useState(initialAccent);
  const [theme, setTheme] = useState<ThemeChoice>(initialTheme);
  const [adaptiveNav, setAdaptiveNav] = useState(initialAdaptiveNav);
  const [state, formAction, pending] = useActionState<FormState, FormData>(saveBrandAction, null);

  const accentValid = isHexColor(accent);
  const normalizedAccent = accentValid ? normalizeHex(accent) : initialAccent;
  const contrast = accentValid ? accentContrastReport(accent) : null;
  const themeOptions: { id: ThemeChoice; label: string }[] = [
    { id: "system", label: "System" },
    { id: "light", label: "Light" },
    { id: "dark", label: "Dark" },
  ];

  return (
    <div className="flex flex-col gap-4">
      <form action={formAction} className="surface-card p-4">
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="accentColor" value={accent} />
        <input type="hidden" name="defaultTheme" value={theme} />

        <h2 className="text-[15px] font-semibold tracking-[-0.02em]">Accent color</h2>
        <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
          Used for highlights, badges and the primary call-to-action.
        </p>

        <div className="mt-3.5 grid grid-cols-6 gap-2">
          {ACCENT_PRESETS.map((preset) => {
            const selected = normalizeHex(accent) === preset.hex;
            const lightSwatch = relativeLuminance(preset.hex) > 0.55;
            return (
              <button
                key={preset.hex}
                type="button"
                aria-label={preset.name}
                title={preset.name}
                onClick={() => setAccent(preset.hex)}
                className={cn(
                  "grid aspect-square place-items-center rounded-full border border-line transition-transform active:scale-95",
                  selected && "ring-2 ring-ink ring-offset-2 ring-offset-surface",
                )}
                style={{ background: preset.hex }}
              >
                {selected ? (
                  <Check
                    className={cn("size-4", lightSwatch ? "text-[#16171a]" : "text-[#f6f4ef]")}
                    strokeWidth={2.6}
                  />
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="mt-3 grid grid-cols-[1fr_72px] items-stretch gap-2">
          <label className="field-shell">
            <span className="field-label">Custom hex</span>
            <input
              value={accent}
              onChange={(event) => setAccent(event.target.value.toUpperCase())}
              placeholder="#E5483F"
              maxLength={7}
              autoCapitalize="none"
              spellCheck={false}
              className="font-mono"
            />
          </label>
          <label className="field-shell cursor-pointer">
            <span className="field-label">Picker</span>
            <input
              type="color"
              value={accentValid ? normalizedAccent : initialAccent}
              onChange={(event) => setAccent(event.target.value.toUpperCase())}
              aria-label="Pick accent color"
              className="mt-1 h-5 w-full cursor-pointer appearance-none rounded-md border-0 bg-transparent p-0 [&::-moz-color-swatch]:rounded-md [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-md [&::-webkit-color-swatch]:border-0"
            />
          </label>
        </div>
        <p className="mt-2 px-1.5 text-[12.5px] leading-snug">
          {contrast ? (
            contrast.ok ? (
              <span className="text-success">
                Good contrast on light ({contrast.light}:1) and dark ({contrast.dark}:1).
              </span>
            ) : (
              <span className="text-danger">
                Low contrast ({contrast.light}:1 light, {contrast.dark}:1 dark). Pick a deeper or
                richer shade so labels stay readable.
              </span>
            )
          ) : (
            <span className="text-muted">Pick a preset or enter a 6-digit hex color.</span>
          )}
        </p>
        <p className="mt-1 px-1.5 text-[12px] leading-snug text-muted">
          Charcoal switches to off-white in dark mode, and off-white switches to charcoal in light mode.
        </p>

        <h2 className="mt-6 text-[15px] font-semibold tracking-[-0.02em]">Default theme</h2>
        <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
          The starting look for first-time visitors. They can still switch light or dark.
        </p>
        <div className="mt-3 flex rounded-full bg-panel p-1">
          {themeOptions.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => setTheme(option.id)}
              className={cn(
                "h-10 flex-1 rounded-full text-[13.5px] font-semibold tracking-[-0.01em] transition-colors",
                theme === option.id ? "bg-surface text-ink shadow-[var(--shadow-chip)]" : "text-muted",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>

        <h2 className="mt-6 text-[15px] font-semibold tracking-[-0.02em]">Navigation bar</h2>
        <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
          The floating bar at the bottom of your pages.
        </p>
        <button
          type="button"
          role="switch"
          aria-checked={adaptiveNav}
          onClick={() => setAdaptiveNav((value) => !value)}
          className="mt-3 flex w-full items-center justify-between gap-3 rounded-[16px] bg-panel px-3.5 py-3 text-left"
        >
          <span className="min-w-0">
            <span className="block text-[13.5px] font-semibold tracking-[-0.01em]">
              Match the theme
            </span>
            <span className="mt-0.5 block text-[12px] leading-snug text-muted">
              Charcoal in light mode and off-white in dark mode. Turn off to keep it charcoal in both.
            </span>
          </span>
          <span
            aria-hidden="true"
            className={cn(
              "relative h-[26px] w-11 flex-none rounded-full transition-colors duration-200",
              adaptiveNav ? "bg-accent" : "bg-line-strong",
            )}
          >
            <span
              className={cn(
                "absolute top-[3px] left-[3px] size-5 rounded-full bg-[var(--photo-chip)] shadow-[var(--shadow-chip)] transition-transform duration-200",
                adaptiveNav && "translate-x-[18px]",
              )}
            />
          </span>
        </button>
        <input type="hidden" name="adaptiveNav" value={adaptiveNav ? "true" : "false"} />

        {state?.error ? (
          <p
            role="alert"
            className="mt-4 rounded-[14px] border border-danger/25 bg-danger/8 px-3.5 py-2.5 text-[13px] leading-snug text-danger"
          >
            {state.error}
          </p>
        ) : null}
        {state?.success ? (
          <p
            role="status"
            className="mt-4 rounded-[14px] border border-success/25 bg-success/8 px-3.5 py-2.5 text-[13px] leading-snug text-success"
          >
            {state.success}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={pending || !accentValid}
          className="btn btn-primary mt-4 w-full"
        >
          {pending ? <span className="spinner" /> : null}
          {pending ? "Saving…" : "Save brand"}
        </button>
      </form>

      <section>
        <div className="flex items-center justify-between px-1 pb-2">
          <h2 className="text-[15px] font-semibold tracking-[-0.02em]">Live preview</h2>
          <span className="text-[11.5px] text-muted">
            {theme === "system" ? "Light preview" : `${theme === "dark" ? "Dark" : "Light"} preview`}
          </span>
        </div>
        <div
          className={cn(
            "tenant-scope overflow-hidden rounded-[28px] border border-line shadow-[var(--shadow-pop)]",
            theme === "dark" ? "theme-scope-dark" : "theme-scope-light",
          )}
          style={
            {
              "--tenant-accent": normalizedAccent,
              "--tenant-accent-light": accentForTheme(normalizedAccent, "light"),
              "--tenant-accent-dark": accentForTheme(normalizedAccent, "dark"),
            } as CSSProperties
          }
        >
          <div className="relative h-[132px] overflow-hidden bg-panel">
            <div
              aria-hidden="true"
              className="absolute inset-0"
              style={{
                backgroundImage:
                  "radial-gradient(110% 100% at 15% 0%, color-mix(in srgb, var(--accent) 52%, transparent), transparent 62%), linear-gradient(150deg, var(--panel-strong), var(--panel))",
              }}
            />
          </div>
          <div className="px-4 pb-4">
            <div className="-mt-7 flex items-end justify-between">
              <span
                className="grid size-14 place-items-center rounded-[18px] border text-[20px] font-semibold text-[#f6f4ef] shadow-[var(--shadow-chip)]"
                style={{ background: "var(--accent)", borderColor: "var(--line)" }}
              >
                {name.trim().charAt(0).toUpperCase() || "A"}
              </span>
              <span
                className="rounded-full px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em]"
                style={{
                  background: "color-mix(in srgb, var(--accent) 16%, transparent)",
                  color: "var(--accent)",
                }}
              >
                Open today
              </span>
            </div>
            <p className="mt-3 text-[21px] font-semibold leading-[1.08] tracking-[-0.03em]">
              {name}
            </p>
            <p className="mt-1.5 text-[12.5px] leading-relaxed" style={{ color: "var(--muted)" }}>
              Book your next visit in under a minute.
            </p>

            <div
              className="mt-4 rounded-[18px] p-3.5"
              style={{ background: "var(--surface)", border: "1px solid var(--line)" }}
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[13.5px] font-semibold">Signature service</p>
                  <p className="mt-0.5 text-[11.5px]" style={{ color: "var(--muted)" }}>
                    45 min · Pay at the studio
                  </p>
                </div>
                <span className="text-[13.5px] font-semibold tabular">
                  {currency === "USD" ? (
                    "$"
                  ) : currency === "GHS" ? (
                    <>
                      GH<span className="text-[0.85em]">₵</span>
                    </>
                  ) : null}
                  45
                </span>
              </div>
            </div>

            <div
              className="mt-3 flex h-11 items-center justify-center rounded-full text-[13.5px] font-semibold text-[#f6f4ef]"
              style={{ background: "var(--accent)" }}
            >
              Choose a time
            </div>

            <div
              className="mt-4 flex items-center justify-between rounded-full px-2 py-2"
              style={{ background: "var(--panel)" }}
            >
              {["Home", "Services", "Bookings", "Profile"].map((label, index) => (
                <span
                  key={label}
                  className="flex-1 text-center text-[10px] font-medium"
                  style={{ color: index === 0 ? "var(--ink)" : "var(--muted)" }}
                >
                  {label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
