# Aster — multi-tenant appointment booking (Phase 0 + Phase 1)

A mobile-first, multi-tenant booking platform for appointment businesses (barbers, salons, spas, dental clinics…). Built with Next.js 16 (App Router, React 19, Tailwind 4), backed locally by a project-owned PostgreSQL 17 instance using the same schema/RLS design as Supabase. See [`PLAN.md`](./PLAN.md) for the full roadmap.

- **Customers** get a native-app-feeling public page at `/{slug}` (Phase 0 prototype for the demo tenant; a branded landing page for other published tenants until Phase 2 wires the full storefront).
- **Owners** sign in at `/login`, create a business with an onboarding wizard, configure services, team, availability, branding and booking rules, then publish.

## Run it

Requires Node 24+. The database is a portable Postgres bundled in `.runtime/` (no Docker, no global install).

```bash
npm install
cp .env.example .env.local   # set SESSION_SECRET (see comment in the file)
npm run db:setup             # start Postgres :5434, migrate, seed demo data
npm run dev                  # http://localhost:3000
```

Open `/login` and sign in with the seeded demo owner:

- Email: `owner@asterstudio.co`
- Password: `aster-demo`
- Demo public page: `/aster-studio`

`/` redirects to `/aster-studio`. Open DevTools device mode at ~390×844 for the phone view; the app column stays centered on wider screens.

```bash
npm run typecheck
npm run lint
npm test            # Vitest unit tests (slug, color/contrast, format/tz, password, WhatsApp)
npm run test:rls    # cross-tenant isolation + publish lifecycle against local Postgres
npm run test:bookings   # create_booking, availability, conflicts
npm run test:admin-bookings  # admin booking/calendar RPCs
npm run test:reminders  # WhatsApp reminder consent, scheduling, reschedule/cancel sync
npm run build
```

Useful database commands: `npm run db:start`, `db:stop`, `db:status`, `db:migrate`, `db:seed`, `db:reset`.

## What works

### Public storefront (`src/app/(site)`)

- **Demo tenant prototype** `/aster-studio` — Home (hero, open/closed status, service menu, team, gallery, hours), searchable Services, booking flow at `/aster-studio/book`, Confirmation `/booking/[token]`, Bookings and Profile. Phase 0 screens are still hard-wired to `src/lib/demo-data.ts` and local storage until Phase 2.
- **Published tenants** `/{slug}` — tenant layout checks the database on every request. Draft or unknown slugs return **404**. Published tenants render a branded landing page with accent color, default theme (light/dark/system), logo, cover, description and contact details.
- **Theme switch** — `next-themes` with system default; the tenant's `default_theme` scopes light/dark tokens on its public page.

### Owner admin (`src/app/app`)

- **Auth** — local email + password accounts (scrypt hashes, HMAC-signed session cookie, 30 days). Sign in / create account at `/login`; sign out from the business switcher.
- **Business switcher** `/app` — lists the owner's businesses with status chips; empty state links to onboarding.
- **Onboarding wizard** `/app/new` — 5 steps: basics (name, type, live slug availability check via `slug_available`), contact + timezone/currency, brand (accent presets/custom hex with contrast report, default theme, live preview), optional first service, review. Creates a private draft tenant plus category/service in one transaction.
- **Overview** `/app/[tenant]` — status card, publish checklist (business details, active service, staff assigned to a service, weekly hours), publish/unpublish, counts, links.
- **Services** `/app/[tenant]/services` — categories, services (duration, buffers, price, description, hide/show), add-ons, edit/delete with cascades.
- **Team** `/app/[tenant]/team` and `/team/[staffId]` — profiles, photo upload, service assignments, weekly hours with overlap detection, time off, delete.
- **Storefront** `/app/[tenant]/storefront` — accent color + default theme editor with contrast feedback and phone-frame preview; logo/cover/gallery uploads (JPG/PNG/WebP, ≤5 MB, magic-byte validated, stored under `.data/uploads/`, served at `/media/...`).
- **Settings** `/app/[tenant]/settings` — business details, booking rules (slot interval, minimum notice, max advance, cancel/reschedule cutoffs, staff selection, require email), payment config shown read-only (“Pay later” — no card fields), closures, share panel with QR code (SVG + PNG), copy link, and native share where available.
- **Bookings / Calendar** placeholders (`/app/[tenant]/bookings`, `/calendar`) — planned for Phase 3.
- **Unknown or foreign tenants** — `/app/{slug}` and `/{slug}` return 404 for non-members / unpublished tenants.

### Data, tenancy and isolation

- **Schema** — `supabase/local/0001_auth_shim.sql` provides Supabase-shaped `auth.users` / `auth.uid()` locally; `supabase/migrations/0001_phase1_schema.sql` defines `profiles`, `tenants`, `tenant_members`, media, categories, services, add-ons, staff, `staff_services`, `staff_availability`, `staff_time_off`, `tenant_closures`.
- **RLS** — `supabase/migrations/0002_phase1_rls.sql` enables RLS on every table. Public reads are limited to published tenants and active rows; time off, closures and members are never public. `status` / `published_at` are RPC-only (column-level grants exclude them) via `create_tenant`, `slug_available`, `tenant_publish_checklist`, `publish_tenant`, `unpublish_tenant`.
- **Request scoping** — `withRole(role, userId, fn)` in `src/lib/db.ts` runs each query batch in a transaction with `request.jwt.claims` and `set local role anon|authenticated`, exactly like PostgREST. `withService` is reserved for auth lookups/signup.

### Booking reminders (WhatsApp or SMS)

- On `/booking/[token]`, **Send Me a Reminder** sits directly under **Add to calendar** and opens a consent popup. Choosing **No thanks** makes no request and changes nothing. Choosing **Yes** confirms/edits the booking's phone number with a country code, saves explicit consent in `booking_reminder_consents`, and schedules rows in `booking_reminders` for **24 hours** and **2 hours** before `start_at` (windows already in the past are stored as `skipped`; `(booking_id, hours_before)` prevents duplicates).
- A trigger on `bookings` keeps reminders in sync: reschedules move pending/failed rows to the new time (reviving skipped ones when the new time is in the future), and cancelling/completing/no-showing/expiry cancels pending rows. Consent can only be granted for active, future bookings.
- `dispatchDueReminders()` (`src/lib/reminder-worker.ts`) claims due rows with `for update skip locked` (safe for concurrent crons), sends via the configured provider (`src/lib/reminder-provider.ts`), records every attempt in `notification_log` with the active channel (`whatsapp` or `sms`), and retries retryable failures (429, 5xx, network/timeouts) with backoff (5, 10, 20… minutes) up to 3 attempts before marking `failed`. Sent rows are never sent twice.
- **Delivery triggers**: `vercel.json` calls `GET/POST /api/cron/reminders` every 5 minutes on Vercel (send `Authorization: Bearer $CRON_SECRET` when `CRON_SECRET` is set; it is required in production). For local/self-hosted `next start`, `src/instrumentation.ts` starts an in-process poller (every 60 s by default; disable with `REMINDER_SCHEDULER_ENABLED=false`).
- **Provider setup**: choose the provider with `REMINDER_PROVIDER=meta` (default, WhatsApp), `twilio` (WhatsApp), or `arkesel` (SMS). The consent popup and confirmation button adapt their copy and accent color to the channel.
  - **Meta Cloud API**: create an approved template named `appointment_reminder` (or set `WHATSAPP_TEMPLATE_NAME`/`WHATSAPP_TEMPLATE_LANGUAGE`) with a body such as `Hello {{1}}, this is a friendly reminder for your {{2}} at {{3}} on {{4}}. Your appointment starts in about {{5}}. Reply to us if you need to reschedule.` (variables must not start or end the body). Body parameters are sent in order: first name, service, business name, local appointment time, and "24 hours"/"2 hours". Set `WHATSAPP_ACCESS_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` (optional `WHATSAPP_API_VERSION`, default `v23.0`).
  - **Twilio**: set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_WHATSAPP_FROM` (the WhatsApp sandbox number `whatsapp:+1…`, or an approved sender). For sandbox testing leave `TWILIO_CONTENT_SID` blank and have the recipient send the sandbox `join <code>` message first; sends go as free-form text inside that 24-hour session. In production set `TWILIO_CONTENT_SID` to the approved Content SID (`HX…`); the same five parameters are passed as numbered ContentVariables `1`–`5`.
  - **Arkesel SMS**: set `ARKESEL_API_KEY` (main API key from the Arkesel dashboard) and `ARKESEL_SENDER_ID` (an approved sender ID, max 11 characters). Reminders go out as a single-segment plain-text SMS — no template approval needed. Set `ARKESEL_SANDBOX=true` to exercise the API without billing or delivery. Insufficient balance (402) and validation (422) failures are permanent; gateway errors retry.
  - **Fallback**: without credentials, non-production environments simulate success (`simulated_…` provider id); set `REMINDER_SIMULATE=false` to disable simulation.

## Project map

```
scripts/
  db.mjs                         Local Postgres lifecycle: start/stop/status/migrate/reset
  seed.mjs                       Demo owner, tenant, catalog, team and hours
  test-rls.mjs                   Cross-tenant isolation + publish lifecycle checks
supabase/
  local/0001_auth_shim.sql       Local auth.users + auth.uid() shim
  migrations/0001_phase1_schema.sql
  migrations/0002_phase1_rls.sql
src/
  app/
    layout.tsx                   Root shell: fonts, theme provider
    globals.css                  Design tokens, light/dark scopes, component classes
    (site)/                      Public pages wrapped in the centered app column
      layout.tsx
      [slug]/                    Published tenant guard, accent + theme scope, demo prototype or landing
      booking/[token]/           Confirmation
    (auth)/login/                Sign in / create account
    app/                         Owner admin (requires session)
      layout.tsx, page.tsx       Business switcher
      new/                       Onboarding wizard + actions
      [tenant]/                  Overview, services, team, storefront, settings, bookings, calendar
    media/[...path]/             Serves uploaded files from .data/uploads
    not-found.tsx, page.tsx
  components/
    app-frame.tsx, theme-*, logo-mark.tsx, bottom-nav.tsx
    customer/                    Phase 0 screens + tenant-landing.tsx
    admin/                       Admin shell, onboarding wizard, brand editor, share card, forms
  lib/
    auth/                        password, session cookie, guards, server actions
    data/                        Tenant-scoped queries (tenants.ts, admin.ts, types.ts)
    db.ts, action-guard.ts, action-utils.ts
    slug.ts, color.ts, format.ts, tz.ts, storage.ts
    demo-data.ts, booking.ts, client-store.ts, cn.ts
    *.test.ts                    Unit tests
public/images/                   Local photography and generated service imagery
```

## Design foundations

- **Structure & flow** follow the Dental Appointment App reference; the booking page follows the Mebius “Book an Appointment Form”; the light/dark visual system follows the Freya statistics reference.
- **Tokens** live in `src/app/globals.css` as CSS variables exposed to Tailwind via `@theme inline`: canvas, surface, panel, ink, muted, line, active, accent, success, danger. `.theme-scope-light` / `.theme-scope-dark` re-declare the palette on a subtree; `.tenant-scope` maps `--tenant-accent` to `--accent` (lightened in dark mode).
- **Typography**: Geist Sans for UI, Geist Mono for booking references and URLs; tabular numerals for prices, times and dates.
- **Primitives**: `.surface-card`, `.group-panel`, `.btn` / `.btn-primary` / `.btn-secondary` / `.btn-quiet`, `.icon-btn`, `.chip`, `.field-shell` / `.field-label`, `.drawer-content`.

## Phase boundaries

- Phase 0 prototype screens remain hard-wired to demo data for `aster-studio`; Phase 2 replaces them with DB-driven storefronts for every published tenant.
- The booking engine, live availability and emails are Phase 3; customer accounts, payment checkout UI and SMS are later phases. Payment fields (`payment_mode`, `deposit_*`, `tax_rate_bps`) are stored and shown read-only so checkout can be enabled later without a schema change.
- Photos and the session secret are local files; a hosted deployment swaps the local Postgres for Supabase and `.data/uploads` for storage.

## Image credits

- Studio photography and team portraits: [Unsplash](https://unsplash.com) (`cover`, `service-haircut`, `service-fade`, `service-full-reset`, `gallery-1`, `gallery-3`, `team-1`…`team-3`), used under the Unsplash License.
- `service-beard.png` and `service-shave.png`: AI-generated editorial images created for this prototype.
