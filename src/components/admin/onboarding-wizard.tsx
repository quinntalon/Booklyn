"use client";

import { useActionState, useEffect, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  LoaderCircle,
  TriangleAlert,
  X,
} from "lucide-react";
import {
  checkSlugAction,
  createTenantFromWizardAction,
  type WizardState,
} from "@/app/app/new/actions";
import { normalizeSlug, validateSlug } from "@/lib/slug";
import {
  ACCENT_PRESETS,
  accentContrastReport,
  accentForTheme,
  isHexColor,
  normalizeHex,
  relativeLuminance,
} from "@/lib/color";
import { cn } from "@/lib/cn";
import { BUSINESS_TYPES, CURRENCIES, TIMEZONES } from "@/lib/data/types";
import { formatDuration } from "@/lib/booking";
import { countCatalogServices, getBusinessCatalog } from "@/lib/business-presets";

type ThemeChoice = "system" | "light" | "dark";

interface WizardData {
  name: string;
  businessType: string;
  slug: string;
  description: string;
  addressLine: string;
  city: string;
  country: string;
  phone: string;
  email: string;
  timezone: string;
  currency: string;
  accentColor: string;
  defaultTheme: ThemeChoice;
  categoryName: string;
  serviceName: string;
  serviceDescription: string;
  durationMin: string;
  price: string;
}

const INITIAL: WizardData = {
  name: "",
  businessType: "barber",
  slug: "",
  description: "",
  addressLine: "",
  city: "",
  country: "",
  phone: "",
  email: "",
  timezone: "America/New_York",
  currency: "GHS",
  accentColor: "#E5483F",
  defaultTheme: "system",
  categoryName: "Services",
  serviceName: "",
  serviceDescription: "",
  durationMin: "45",
  price: "",
};

const STEP_TITLES = [
  { eyebrow: "Step 1 of 5", title: "Name your business", hint: "This is what customers see first." },
  {
    eyebrow: "Step 2 of 5",
    title: "Where can people find you?",
    hint: "Contact details and timezone for bookings.",
  },
  { eyebrow: "Step 3 of 5", title: "Pick your look", hint: "Accent color and the default storefront theme." },
  { eyebrow: "Step 4 of 5", title: "Add your first service", hint: "You can add more services, add-ons and staff after." },
  { eyebrow: "Step 5 of 5", title: "Review & create", hint: "Your business starts as a private draft until you publish." },
];

type SlugStatus =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "ok"; slug: string }
  | { state: "bad"; message: string };

export function OnboardingWizard() {
  const [step, setStep] = useState(0);
  const [data, setData] = useState<WizardData>(INITIAL);
  const [slugTouched, setSlugTouched] = useState(false);
  const [slugCheck, setSlugCheck] = useState<{ slug: string; ok: boolean; reason?: string } | null>(
    null,
  );
  const [stepError, setStepError] = useState<string | null>(null);
  const [serverState, formAction, pending] = useActionState<WizardState, FormData>(
    createTenantFromWizardAction,
    null,
  );
  const slugCheckId = useRef(0);

  const slugFormat = validateSlug(data.slug);
  const slugStatus: SlugStatus = !data.slug
    ? { state: "idle" }
    : !slugFormat.ok
      ? { state: "bad", message: slugFormat.reason }
      : slugCheck && slugCheck.slug === data.slug
        ? slugCheck.ok
          ? { state: "ok", slug: slugCheck.slug }
          : { state: "bad", message: slugCheck.reason ?? "That address isn't available." }
        : { state: "checking" };

  function set<K extends keyof WizardData>(key: K, value: WizardData[K]) {
    setData((current) => ({ ...current, [key]: value }));
    setStepError(null);
  }

  function handleName(value: string) {
    setData((current) => ({
      ...current,
      name: value,
      slug: slugTouched ? current.slug : normalizeSlug(value),
    }));
    setStepError(null);
  }

  // Debounced availability check whenever the slug changes.
  useEffect(() => {
    const slug = data.slug;
    if (!slug || !validateSlug(slug).ok) return;
    const checkId = ++slugCheckId.current;
    const timer = setTimeout(async () => {
      try {
        const result = await checkSlugAction(slug);
        if (checkId !== slugCheckId.current) return;
        setSlugCheck({ slug, ok: result.ok, reason: result.reason });
      } catch {
        if (checkId !== slugCheckId.current) return;
        setSlugCheck({ slug, ok: false, reason: "Couldn't check that address. Try again." });
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [data.slug]);

  const accentValid = isHexColor(data.accentColor);
  const previewAccent = accentValid ? normalizeHex(data.accentColor) : "#E5483F";
  const contrast = accentValid ? accentContrastReport(data.accentColor) : null;
  const presetCatalog = getBusinessCatalog(data.businessType);
  const presetServiceCount = countCatalogServices(presetCatalog);

  async function next() {
    setStepError(null);
    if (step === 0) {
      if (data.name.trim().length < 2) {
        setStepError("Enter a business name (at least 2 characters).");
        return;
      }
      if (slugStatus.state === "checking") return;
      if (slugStatus.state !== "ok") {
        if (!slugFormat.ok) {
          setStepError(slugFormat.reason);
          return;
        }
        const result = await checkSlugAction(data.slug);
        setSlugCheck({ slug: data.slug, ok: result.ok, reason: result.reason });
        if (!result.ok) {
          setStepError(result.reason ?? "That address isn't available.");
          return;
        }
      }
    }
    if (step === 2 && !accentValid) {
      setStepError("Enter an accent color like #E5483F.");
      return;
    }
    if (step === 3 && presetCatalog.length === 0 && data.serviceName.trim()) {
      const duration = Number.parseInt(data.durationMin, 10);
      if (!Number.isFinite(duration) || duration < 5 || duration > 1440) {
        setStepError("Duration must be between 5 and 1440 minutes.");
        return;
      }
      if (!/^\d+(\.\d{1,2})?$/.test(data.price.trim())) {
        setStepError("Enter a price like 45 or 45.00.");
        return;
      }
    }
    setStep((current) => Math.min(current + 1, STEP_TITLES.length - 1));
  }

  function back() {
    setStepError(null);
    if (step === 0) return;
    setStep((current) => current - 1);
  }

  const current =
    step === 3 && presetCatalog.length > 0
      ? {
          ...STEP_TITLES[step],
          title: "Your starter services",
          hint: `${presetServiceCount} starter services are included — edit them anytime from the Services tab.`,
        }
      : STEP_TITLES[step];
  const themeOptions: { id: ThemeChoice; label: string }[] = [
    { id: "system", label: "System" },
    { id: "light", label: "Light" },
    { id: "dark", label: "Dark" },
  ];

  return (
    <main className="flex min-h-dvh flex-col pb-8">
      <header className="flex items-center gap-3 px-5 pb-3 pt-[calc(16px+env(safe-area-inset-top))]">
        {step === 0 ? (
          <Link href="/app" aria-label="Back to businesses" className="icon-btn size-10">
            <X className="size-[18px]" strokeWidth={1.9} />
          </Link>
        ) : (
          <button type="button" onClick={back} aria-label="Previous step" className="icon-btn size-10">
            <ArrowLeft className="size-[18px]" strokeWidth={1.9} />
          </button>
        )}
        <div className="flex flex-1 gap-1.5" aria-hidden="true">
          {STEP_TITLES.map((item, index) => (
            <span
              key={item.eyebrow}
              className={cn(
                "h-1.5 flex-1 rounded-full transition-colors duration-300",
                index <= step ? "bg-active" : "bg-panel-strong",
              )}
            />
          ))}
        </div>
        <span className="w-10" />
      </header>

      <div className="px-5">
        <p className="eyebrow">{current.eyebrow}</p>
        <h1 className="mt-1.5 text-[28px] font-semibold leading-[1.06] tracking-[-0.042em]">
          {current.title}
        </h1>
        <p className="mt-2 text-[14.5px] leading-relaxed text-muted">{current.hint}</p>
      </div>

      {stepError ? (
        <div
          role="alert"
          className="mx-5 mt-4 flex items-start gap-2.5 rounded-[16px] border border-danger/25 bg-danger/8 px-4 py-3 text-[13.5px] leading-snug text-danger"
        >
          <TriangleAlert className="mt-0.5 size-4 flex-none" strokeWidth={2} />
          <span>{stepError}</span>
        </div>
      ) : null}
      {serverState?.error && step === STEP_TITLES.length - 1 ? (
        <div
          role="alert"
          className="mx-5 mt-4 flex items-start gap-2.5 rounded-[16px] border border-danger/25 bg-danger/8 px-4 py-3 text-[13.5px] leading-snug text-danger"
        >
          <TriangleAlert className="mt-0.5 size-4 flex-none" strokeWidth={2} />
          <span>{serverState.error}</span>
        </div>
      ) : null}

      <div key={step} className="animate-soft flex-1 px-5 pt-6">
        {step === 0 ? (
          <div className="flex flex-col gap-3">
            <label className="field-shell">
              <span className="field-label">Business name</span>
              <input
                value={data.name}
                onChange={(event) => handleName(event.target.value)}
                placeholder="e.g. Northside Barber Co."
                maxLength={80}
                autoFocus
              />
            </label>

            <div>
              <p className="field-label px-1 pb-2 pt-2">Business type</p>
              <div className="flex flex-wrap gap-2">
                {BUSINESS_TYPES.map((type) => (
                  <button
                    key={type.id}
                    type="button"
                    className="chip"
                    data-active={data.businessType === type.id}
                    onClick={() => set("businessType", type.id)}
                  >
                    {type.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="field-shell">
                <span className="field-label">Public address</span>
                <div className="mt-1 flex items-center gap-0.5">
                  <span className="text-[15px] text-faint">/</span>
                  <input
                    value={data.slug}
                    onChange={(event) => {
                      setSlugTouched(true);
                      set("slug", normalizeSlug(event.target.value));
                    }}
                    placeholder="northside-barber"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className="!mt-0"
                  />
                </div>
              </label>
              <div className="mt-2 min-h-[18px] px-1.5 text-[12.5px] leading-snug">
                {slugStatus.state === "idle" && !data.slug ? (
                  <span className="text-muted">Your booking page will live at this link.</span>
                ) : slugStatus.state === "checking" ? (
                  <span className="flex items-center gap-1.5 text-muted">
                    <LoaderCircle className="size-3.5 animate-spin" /> Checking availability…
                  </span>
                ) : slugStatus.state === "ok" ? (
                  <span className="flex items-center gap-1.5 text-success">
                    <Check className="size-3.5" strokeWidth={2.4} /> /{slugStatus.slug} is available
                  </span>
                ) : slugStatus.state === "bad" ? (
                  <span className="text-danger">{slugStatus.message}</span>
                ) : null}
              </div>
            </div>

            <label className="field-shell">
              <span className="field-label">Short description</span>
              <textarea
                value={data.description}
                onChange={(event) => set("description", event.target.value)}
                placeholder="What makes your studio worth a visit?"
                rows={3}
                maxLength={600}
              />
            </label>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="flex flex-col gap-3">
            <label className="field-shell">
              <span className="field-label">Street address</span>
              <input
                value={data.addressLine}
                onChange={(event) => set("addressLine", event.target.value)}
                placeholder="214 Mercer Street"
                autoComplete="street-address"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="field-shell">
                <span className="field-label">City</span>
                <input
                  value={data.city}
                  onChange={(event) => set("city", event.target.value)}
                  placeholder="New York"
                />
              </label>
              <label className="field-shell">
                <span className="field-label">Country</span>
                <input
                  value={data.country}
                  onChange={(event) => set("country", event.target.value)}
                  placeholder="United States"
                />
              </label>
            </div>
            <label className="field-shell">
              <span className="field-label">Phone</span>
              <input
                value={data.phone}
                onChange={(event) => set("phone", event.target.value)}
                placeholder="(212) 555-0148"
                inputMode="tel"
                autoComplete="tel"
              />
            </label>
            <label className="field-shell">
              <span className="field-label">Email</span>
              <input
                value={data.email}
                onChange={(event) => set("email", event.target.value)}
                placeholder="hello@yourstudio.com"
                inputMode="email"
                autoComplete="email"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="field-shell">
                <span className="field-label">Timezone</span>
                <select value={data.timezone} onChange={(event) => set("timezone", event.target.value)}>
                  {TIMEZONES.map((zone) => (
                    <option key={zone.id} value={zone.id}>
                      {zone.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-shell">
                <span className="field-label">Currency</span>
                <select value={data.currency} onChange={(event) => set("currency", event.target.value)}>
                  {CURRENCIES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="flex flex-col gap-5">
            <div>
              <p className="field-label px-1 pb-2">Accent color</p>
              <div className="grid grid-cols-6 gap-2">
                {ACCENT_PRESETS.map((preset) => {
                  const selected = normalizeHex(data.accentColor) === preset.hex;
                  const lightSwatch = relativeLuminance(preset.hex) > 0.55;
                  return (
                    <button
                      key={preset.hex}
                      type="button"
                      aria-label={preset.name}
                      title={preset.name}
                      onClick={() => set("accentColor", preset.hex)}
                      className={cn(
                        "grid aspect-square place-items-center rounded-full border border-line transition-transform active:scale-95",
                        selected && "ring-2 ring-ink ring-offset-2 ring-offset-canvas",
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
                    value={data.accentColor}
                    onChange={(event) => set("accentColor", event.target.value.toUpperCase())}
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
                    value={previewAccent}
                    onChange={(event) => set("accentColor", event.target.value.toUpperCase())}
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
                      Low contrast ({contrast.light}:1 light, {contrast.dark}:1 dark). Pick a deeper
                      or richer shade so buttons and labels stay readable.
                    </span>
                  )
                ) : (
                  <span className="text-muted">Pick a preset or enter a 6-digit hex color.</span>
                )}
              </p>
              <p className="mt-1 px-1.5 text-[12px] leading-snug text-muted">
                Charcoal switches to off-white in dark mode, and off-white switches to charcoal in light mode.
              </p>
            </div>

            <div>
              <p className="field-label px-1 pb-2">Default storefront theme</p>
              <div className="flex rounded-full bg-panel p-1">
                {themeOptions.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => set("defaultTheme", option.id)}
                    className={cn(
                      "h-10 flex-1 rounded-full text-[13.5px] font-semibold tracking-[-0.01em] transition-colors",
                      data.defaultTheme === option.id
                        ? "bg-surface text-ink shadow-[var(--shadow-chip)]"
                        : "text-muted",
                    )}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="field-label px-1 pb-2">Preview</p>
              <div
                className={cn(
                  "tenant-scope overflow-hidden rounded-[24px] border border-line shadow-[var(--shadow-pop)]",
                  data.defaultTheme === "dark" ? "theme-scope-dark" : "theme-scope-light",
                )}
                style={
                  {
                    "--tenant-accent": previewAccent,
                    "--tenant-accent-light": accentForTheme(previewAccent, "light"),
                    "--tenant-accent-dark": accentForTheme(previewAccent, "dark"),
                  } as CSSProperties
                }
              >
                <div className="flex items-center justify-between px-4 pb-3 pt-4">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.12em]" style={{ color: "var(--accent)" }}>
                    {data.name.trim() || "Your business"}
                  </span>
                  <span className="size-7 rounded-full bg-panel" />
                </div>
                <div className="px-4">
                  <p className="text-[20px] font-semibold leading-[1.08] tracking-[-0.03em]">
                    Book your next visit.
                  </p>
                  <div className="mt-3 rounded-[18px] bg-surface p-3 shadow-[var(--shadow-chip)]" style={{ border: "1px solid var(--line)" }}>
                    <div className="flex items-center justify-between">
                      <span className="text-[13.5px] font-semibold">
                        {data.serviceName.trim() || "Signature service"}
                      </span>
                      <span className="text-[13px] font-semibold tabular">
                        {data.currency === "USD" ? (
                          "$"
                        ) : data.currency === "GHS" ? (
                          <>
                            GH<span className="text-[0.85em]">₵</span>
                          </>
                        ) : null}
                        {data.price.trim() || "45"}
                      </span>
                    </div>
                    <p className="mt-1 text-[11.5px]" style={{ color: "var(--muted)" }}>
                      {data.durationMin || "45"} min · Pay at the studio
                    </p>
                  </div>
                  <div
                    className="mt-3 mb-4 flex h-11 items-center justify-center rounded-full text-[13.5px] font-semibold text-[#f6f4ef]"
                    style={{ background: "var(--accent)" }}
                  >
                    Continue
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          presetCatalog.length > 0 ? (
            <div className="flex flex-col gap-3">
              <div className="surface-card divide-y divide-line overflow-hidden">
                {presetCatalog.map((category) => (
                  <div key={category.name} className="px-4 py-3">
                    <p className="field-label">{category.name}</p>
                    <ul className="mt-2 flex flex-col gap-1.5">
                      {category.services.map((service) => (
                        <li
                          key={service.name}
                          className="flex items-center justify-between gap-3 text-[13.5px]"
                        >
                          <span className="font-medium">{service.name}</span>
                          <span className="flex-none tabular text-muted">
                            {formatDuration(service.durationMin)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              <p className="px-1.5 text-[12.5px] leading-relaxed text-muted">
                Starter services are added in your selected currency. You can change prices,
                durations or remove any of them later from the Services tab.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <label className="field-shell">
                <span className="field-label">Category</span>
                <input
                  value={data.categoryName}
                  onChange={(event) => set("categoryName", event.target.value)}
                  placeholder="Haircuts"
                />
              </label>
              <label className="field-shell">
                <span className="field-label">Service name</span>
                <input
                  value={data.serviceName}
                  onChange={(event) => set("serviceName", event.target.value)}
                  placeholder="Signature haircut"
                />
              </label>
              <label className="field-shell">
                <span className="field-label">Description</span>
                <textarea
                  value={data.serviceDescription}
                  onChange={(event) => set("serviceDescription", event.target.value)}
                  placeholder="Consultation, wash, cut and style."
                  rows={2}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="field-shell">
                  <span className="field-label">Duration (min)</span>
                  <input
                    value={data.durationMin}
                    onChange={(event) => set("durationMin", event.target.value.replace(/[^\d]/g, ""))}
                    inputMode="numeric"
                    placeholder="45"
                  />
                </label>
                <label className="field-shell">
                  <span className="field-label">Price ({data.currency})</span>
                  <input
                    value={data.price}
                    onChange={(event) => set("price", event.target.value.replace(/[^\d.]/g, ""))}
                    inputMode="decimal"
                    placeholder="45"
                  />
                </label>
              </div>
              <p className="px-1.5 text-[12.5px] leading-relaxed text-muted">
                Optional — leave blank to add services later from the Services tab.
              </p>
            </div>
          )
        ) : null}

        {step === 4 ? (
          <div className="flex flex-col gap-3">
            <div className="surface-card divide-y divide-line overflow-hidden">
              {[
                { label: "Business", value: data.name.trim() || "—" },
                {
                  label: "Type",
                  value:
                    BUSINESS_TYPES.find((type) => type.id === data.businessType)?.label ?? "—",
                },
                { label: "Public address", value: `/${data.slug}` },
                {
                  label: "Location",
                  value: [data.addressLine, data.city, data.country].filter(Boolean).join(", ") || "—",
                },
                { label: "Contact", value: [data.phone, data.email].filter(Boolean).join(" · ") || "—" },
                { label: "Timezone", value: `${data.timezone} · ${data.currency}` },
                {
                  label: presetCatalog.length > 0 ? "Services" : "First service",
                  value:
                    presetCatalog.length > 0
                      ? `${presetServiceCount} starter services pre-filled`
                      : data.serviceName.trim()
                        ? `${data.serviceName.trim()} · ${data.durationMin} min · ${data.currency} ${data.price || "0"}`
                        : "Add later",
                },
              ].map((row) => (
                <div key={row.label} className="flex items-start justify-between gap-4 px-4 py-3">
                  <span className="text-[13px] text-muted">{row.label}</span>
                  <span className="max-w-[62%] text-right text-[13.5px] font-medium leading-snug">
                    {row.value}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-3 rounded-[18px] bg-panel px-4 py-3.5">
              <span
                className="size-8 flex-none rounded-full"
                style={{
                  background: accentForTheme(
                    previewAccent,
                    data.defaultTheme === "dark" ? "dark" : "light",
                  ),
                }}
              />
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-medium">Brand & theme</p>
                <p className="text-[12.5px] text-muted">
                  Accent {accentValid ? normalizeHex(data.accentColor) : "—"} ·{" "}
                  {data.defaultTheme} theme
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="text-[13px] font-semibold underline underline-offset-2"
              >
                Edit
              </button>
            </div>

            <p className="px-1.5 text-[12.5px] leading-relaxed text-muted">
              Created as a private draft. Your page returns 404 to visitors until you finish the
              setup checklist (service, staff and hours) and hit publish. You can upload a logo and
              cover right after.
            </p>
          </div>
        ) : null}
      </div>

      <div className="mt-8 px-5">
        {step < STEP_TITLES.length - 1 ? (
          <button
            type="button"
            onClick={next}
            disabled={step === 0 && (slugStatus.state === "checking" || !data.slug)}
            className="btn btn-primary w-full"
          >
            Continue
            <ArrowRight className="size-[18px]" />
          </button>
        ) : (
          <form action={formAction}>
            {(
              [
                "name",
                "businessType",
                "slug",
                "description",
                "addressLine",
                "city",
                "country",
                "phone",
                "email",
                "timezone",
                "currency",
                "accentColor",
                "defaultTheme",
                "categoryName",
                "serviceName",
                "serviceDescription",
                "durationMin",
                "price",
              ] as const
            ).map((field) => (
              <input key={field} type="hidden" name={field} value={data[field]} />
            ))}
            <button type="submit" disabled={pending} className="btn btn-primary w-full">
              {pending ? <span className="spinner" /> : null}
              {pending ? "Creating business…" : "Create draft business"}
              {!pending ? <ArrowRight className="size-[18px]" /> : null}
            </button>
          </form>
        )}
        {step > 0 ? (
          <button type="button" onClick={back} className="btn btn-quiet mt-2 w-full text-muted">
            Back
          </button>
        ) : null}
      </div>
    </main>
  );
}
