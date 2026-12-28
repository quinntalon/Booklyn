# Multi-Tenant Appointment Booking Platform — Full Product & Technical Plan

## 1. Product summary

A multi-tenant SaaS where appointment-based businesses (barbers, salons, spas, dental clinics, etc.) create their own booking page, share it by link or QR code, and manage everything from an admin workspace.

- **Customer experience:** mobile-first, native-app-feeling website. Opens from a link or QR code, shows the business, service menu, work/gallery, staff, and booking flow.
- **Admin experience:** onboarding wizard, storefront setup, services, team, availability, bookings calendar, and settings.
- **Business model:** pay later at launch. The database and UI configuration support **none / deposit / full payment** from day one, but checkout stays disabled.
- **Tenancy:** shared database, shared schema, strict tenant isolation through `tenant_id` + Postgres Row Level Security (RLS). Public pages use path-based slugs (`/{slug}`).

### Locked design direction

| Area | Source |
|---|---|
| Mobile app shell and screen flow | Dental Appointment App UI |
| Booking page | Mebius "Book an Appointment Form" |
| Light/dark visual system | Freya "Statistics / Consistency" |
| Supporting layout ideas | Nalin Barber Shop for service cards and add-ons; pocket cal. for calendar density |

The customer side should feel like an app, not a responsive website: full-screen pages, fixed bottom tabs, bottom sheets, sticky actions, large touch targets, and safe-area handling. On desktop, the public page stays in a centered app-width column (about 460px).

---

## 2. Locked visual system

### Theme tokens

| Token | Light | Dark |
|---|---|---|
| Canvas | `#F6F5F2` | `#09090A` |
| Card / surface | `#FFFFFF` | `#141416` |
| Grouped panel | `#F0EFEB` | `#1B1B1E` |
| Primary text | `#0B0B0C` | `#FAFAF8` |
| Muted text | `#6F6F73` | `#A1A1A6` |
| Hairline border | `#E5E4DF` | `rgba(255,255,255,0.09)` |
| Active tile | bg `#0B0B0C`, text `#FFFFFF` | bg `#FAFAF8`, text `#09090A` |
| Primary CTA | bg `#0B0B0C`, text `#FFFFFF` | bg `#FAFAF8`, text `#09090A` |
| Default accent | `#E5483F` | `#E5483F` |

- **Accent usage:** active dot, small badge, link emphasis, focus ring. Never paint whole sections or CTAs with it. Every tenant can override one accent color, with a contrast check on save.
- **Typography:** Geist Sans via `next/font`; overline 11px uppercase, body 14–16px, section title 18–20px, display 32–40px at 700–800 weight with tight tracking. Use `font-variant-numeric: tabular-nums` for times, dates, and prices. Geist Mono for small booking references if needed.
- **Radii:** 22–24px cards, 14px inputs, 999px pills and chips. Use hairline borders and minimal shadow.
- **Spacing:** 4px base, 20px page gutters, 12–16px card gaps, 44–48px minimum touch targets.
- **Icons:** Lucide, 1.75px stroke.
- **Semantic colors:** success/destructive exist for statuses and validation only, never for decoration.
- **Motion:** 180–240ms ease for sheets, tab changes, and selected states; respect `prefers-reduced-motion`.
- **Imagery:** tenant photos are the main source of color. Service images use a consistent 4:3 crop; covers use 16:10.

### Theme behavior

- Public page defaults to system theme unless the tenant has chosen a default in admin; the customer can override with the in-page toggle.
- Admin has the same toggle. Both themes share identical layout structure.
- Implement as CSS variables in `globals.css`, mapped into Tailwind; use `next-themes` with `class` strategy.
- The tenant accent is injected as `--accent` in the tenant layout. Neutral active states stay monochrome; accent remains supporting.

### App-like rules

- Use `100dvh`, `viewport-fit=cover`, and `env(safe-area-inset-*)` for fixed bars and CTAs.
- Bottom tab bar: **Home, Services, Bookings, Profile**. Hidden during the booking flow and on confirmation.
- Booking is a pushed full-screen page with a back arrow, not a modal.
- Service details and pickers use bottom sheets. Primary actions use in-flow Mebius-style buttons; on short viewports the booking CTA can stick above the safe area.
- No hover-dependent interactions. Remove tap highlight; use pressed states.
- Toasts and errors appear above bottom bars.
- PWA: dynamic manifest per tenant (`start_url: /{slug}`), standalone display, maskable icons, theme-color per mode. In a normal mobile browser tab, browser chrome remains; after "Add to Home Screen", it opens full-screen.
- A minimal service worker may cache the static shell and images. Never cache availability, booking, or manage-booking responses.

---

## 3. Information architecture

### Customer routes

| Route | Screen | Contents |
|---|---|---|
| `/{slug}` | Home | Header with logo, name, theme toggle; cover photo; open/closed status; address; primary Book appointment CTA; category chips; popular services; team; gallery; hours/contact |
| `/{slug}/services` | Services | Search, category chips, service cards with image, duration, price; service detail bottom sheet with description and add-ons |
| `/{slug}/book` | Booking | Mebius-style form, prefilled when coming from a service |
| `/booking/{token}` | Confirmation / Manage | Success state, summary, add to calendar, cancel/reschedule when allowed |
| `/{slug}/bookings` | Bookings | Bookings created on this device via stored opaque manage tokens; empty state explains bookings are also accessible from the confirmation link |
| `/{slug}/profile` | Profile | Saved name/phone/email for prefilling, theme choice, business hours/contact/social links |

All customer times are shown in the business's timezone. The booking record, confirmation, and admin calendar always use the same timezone.

### Admin routes

| Route | Screen | Contents |
|---|---|---|
| `/login` | Auth | Email magic link or email + password via Supabase Auth |
| `/app` | Business switcher | Lists businesses the user belongs to; redirects if only one |
| `/app/new` | Onboarding wizard | Save-as-draft, step validation, live theme preview |
| `/app/{tenant}/dashboard` | Dashboard | Today's bookings, next appointment, upcoming week, setup checklist |
| `/app/{tenant}/calendar` | Calendar | Day view (staff columns) / week agenda, staff filter, click booking to open detail drawer |
| `/app/{tenant}/bookings` | Bookings | Searchable/filterable list, manual "New booking" |
| `/app/{tenant}/services` | Services | Categories, services, add-ons, pricing, duration, buffers, images, active state, ordering |
| `/app/{tenant}/team` | Team | Staff records, service assignments, weekly working hours, time off |
| `/app/{tenant}/storefront` | Storefront | Logo, cover, gallery, accent, default theme, phone-frame preview in light/dark |
| `/app/{tenant}/settings` | Settings | Business info, slug, booking rules, closures/holidays, notifications, payment placeholder, QR/share, publish/unpublish |

Route slugs are validated (`a-z`, `0-9`, hyphens, 3–30 chars) against a reserved list: `app`, `api`, `auth`, `login`, `booking`, `ops`, `admin`, `assets`, `manifest`, `favicon`, `robots`, `sitemap`.

### Onboarding wizard

1. **Business:** name, type, slug, timezone, currency, address, contact email/phone, short description.
2. **Services:** start from an editable template for barber, salon, spa, or dental, or blank; add at least one service.
3. **Team:** create the first staff/provider (often the owner), assign services, set weekly hours.
4. **Storefront:** upload logo/cover/gallery, choose accent and default theme, preview both modes.
5. **Review & publish:** checklist of missing requirements; publish only when the page has at least one active bookable service, one active staff member assigned to it, and one availability block.

A tenant can be saved as `draft`, previewed inside admin, and published later. Public `/{slug}` returns 404 for non-published tenants.

---

## 4. Scope

### MVP — included

- Multi-tenant accounts; a user can belong to more than one business with a business switcher.
- One location per business. Address, hours, and timezone live on the tenant.
- Storefront: cover, logo, gallery, description, contact, theme settings, QR code and share link.
- Service catalog: categories, services with duration/price/buffer/image, optional add-ons (extra duration + price).
- Team: staff records, services they perform, weekly availability (including split shifts), time off, business closures.
- Customer booking: one primary service + optional add-ons, optional staff choice or "Any available", guest booking with Name + Phone required and Email optional, Notes. Instant confirmation, pay later.
- Admin: calendar, booking list/detail, manual booking creation, reschedule, cancel, mark completed/no-show.
- Customer manage link (opaque token): view, reschedule, cancel within configured cutoffs.
- Confirmation page with add-to-calendar (`.ics` + Google Calendar link). Email confirmation when email is provided.
- Mobile app-like public experience, light/dark, installable PWA shell.
- Payment-ready database fields and booking totals; no payment UI or checkout code.

### Post-MVP — schema or plan prepares for it

- Deposit/full payment checkout (Stripe or local provider), refunds, hold expiry.
- Customer accounts with email magic link and cross-device booking sync.
- SMS/WhatsApp confirmations and automated reminders.
- Staff logins with own-calendar view.
- Multi-location businesses, rooms/resources/chairs as bookable capacity, group classes.
- Waitlist, recurring appointments, deposits for no-show protection, calendar sync (Google/Outlook OAuth).
- Custom domains/subdomains, native app wrappers, tenant subscription billing.
- Reviews, promotions/promo codes, gift cards, marketing.

### Deliberate non-goals for MVP

- No shopping cart, quantities, or multi-service checkout. A combined appointment is modeled as a service such as "Haircut and beard"; add-ons cover simple extras.
- No POS or inventory.
- No platform-wide customer account.
- No multi-location UI.

---

## 5. Core flows

### Customer booking

1. Customer opens `/{slug}` from link or QR; sees business and services in light/dark.
2. Taps **Book appointment** or a specific service.
3. Mebius-style booking page loads with service preselected or selectable.
4. Selects service, optional add-ons, and staff (if enabled), then day and time. Day strip shows the next 5–7 days; a calendar button opens a month picker for later dates.
5. Enters Name, Phone, optional Email, optional Notes. Returning device data prefills.
6. Taps the dynamic CTA: `Book Fri 31, 14:00 →`.
7. `create_booking` RPC revalidates the slot inside a transaction and inserts the confirmed booking.
8. Customer lands on `/booking/{token}` with success state, summary, manage actions, and add-to-calendar. If email was provided, the same link is emailed.

**Failure states**

- Slot taken while filling the form: return `SLOT_UNAVAILABLE`, show "That time was just taken", refresh availability, keep entered details intact.
- No availability: show next available dates or invite the customer to try a different staff member/service.
- Invalid/inactive service, unpublished business, closed day, past date: clear message, no silent failure.
- Double submit: disable button while pending; RPC is idempotent per request key if we add a client request id (recommended).
- Reschedule/cancel after cutoff: explanation plus business contact.

### Mebius booking page layout

- **Top:** back arrow, "Book an appointment", business name/location.
- **Services panel:** grouped grey panel with radio rows. Left: radio + service name. Right: `45 min · $40`. Selected radio uses the active monochrome style. If the service was preselected, keep it expanded; for menus longer than ~5 services, collapse to a selected-service row with a Change action that opens a picker sheet.
- **Schedule panel:** day pills (`Thu 30`, `Fri 31`, `Sat 1`, `Sun 2`), selected day as inverted tile; optional calendar icon for the month picker. Time pills below with the selected time inverted. Add-ons, if any, sit in the services panel under the selected service.
- **Optional staff row:** shown only when the tenant allows staff selection; choices are "Any available" plus active staff who perform the selected service.
- **Details:** Name + Phone side-by-side on standard phones, stacked below 360px; optional Email; Notes full-width. Returning-customer details prefill from local storage or account later.
- **CTA:** full-width, in-flow, dynamic label `Book Fri 31, 14:00 →`; disabled until service, date, time, name, and valid phone are present.
- **After submit:** navigate to the confirmation route; hide bottom tabs for the whole booking flow.

### Admin daily flow

- Login → dashboard shows today's schedule and next booking.
- Calendar defaults to day view with staff columns; switch to week agenda and filter by staff.
- Clicking a booking opens a drawer: customer/contact (tap-to-call), service + add-ons, notes, total (display only in MVP), status actions, reschedule (same validation as customer), cancel with reason, internal note.
- **New booking** opens the same service/staff/date/time selection as a drawer, creates with `source = 'admin'`, optionally links an existing tenant customer by phone/email.

### Booking status machine

```text
(create, pay later) ──► confirmed ──► completed
                            │  ├────► no_show
                            │  └────► cancelled (customer | business)
                            └── reschedule updates time in place + logs event

Future payment flow:
(create, payment required) ──► pending_payment ──► confirmed
                                     ├───────────► expired (hold timeout)
                                     └───────────► cancelled
```

- Online pay-later bookings are confirmed instantly. No manual approval step.
- Only `confirmed` and `pending_payment` block a slot.
- Reschedule updates the same row under the booking lock and records old/new times in `booking_events`. Cancellation preserves the row; rows are never hard-deleted.
- Staff and services referenced by bookings are deactivated, never deleted.

---

## 6. Data model

All IDs are UUIDs. All timestamps are `timestamptz` in UTC. Every tenant-owned table carries `tenant_id`. Money is integer minor units (`price_cents`), currency from tenant settings.

### Identity and tenancy

| Table | Key fields | Notes |
|---|---|---|
| `profiles` | `id` (= auth user), `full_name`, `avatar_url`, `platform_role` nullable (`ops`) | Auto-created by trigger on auth user creation |
| `tenants` | `id`, `name`, `slug` unique, `business_type`, `description`, `phone`, `email`, `address_line`, `city`, `country`, `timezone` (IANA), `currency`, `logo_url`, `cover_url`, `accent_color`, `default_theme` (`system/light/dark`), `status` (`draft/published/suspended`), booking settings, payment settings, timestamps | See settings fields below |
| `tenant_members` | `tenant_id`, `user_id`, `role` (`owner/admin`), `created_at` | Composite PK; drives RLS helper |
| `tenant_media` | `id`, `tenant_id`, `url`, `caption`, `sort_order`, `created_at` | Storefront gallery images |
| `customers` | `id`, `tenant_id`, `name`, `phone`, `email` nullable, timestamps | Tenant-scoped, no global customer identity in MVP; upsert by normalised phone/email on booking |

**Tenant booking/payment settings:** `slot_interval_min` (default 15), `min_notice_min` (default 60), `max_advance_days` (default 60), `cancel_cutoff_hours` (default 24), `reschedule_cutoff_hours` (default 24), `allow_staff_selection` (default true), `require_email` (default false), `payment_mode` (`none/deposit/full`, default `none`), `deposit_type` (`fixed/percent`), `deposit_value` integer, `tax_rate_bps` (default 0; display only in MVP).

### Catalog

| Table | Key fields | Notes |
|---|---|---|
| `service_categories` | `id`, `tenant_id`, `name`, `sort_order`, `is_active` | Optional grouping used for Home chips and Services tabs |
| `services` | `id`, `tenant_id`, `category_id` nullable, `name`, `description`, `duration_min`, `buffer_before_min`, `buffer_after_min`, `price_cents`, `image_url`, `is_active`, `sort_order`, timestamps | Check `duration_min > 0`, `price_cents >= 0`, buffers `>= 0` |
| `service_addons` | `id`, `tenant_id`, `service_id`, `name`, `duration_min`, `price_cents`, `is_active`, `sort_order` | Add-on duration extends total service duration |

### Team and availability

| Table | Key fields | Notes |
|---|---|---|
| `staff` | `id`, `tenant_id`, `user_id` nullable, `display_name`, `title`, `bio`, `avatar_url`, `is_active`, `sort_order` | Schedulable provider; no staff login UI in MVP |
| `staff_services` | `staff_id`, `service_id`, `tenant_id` | Composite PK (`staff_id`, `service_id`); a service is bookable only if an active staff member is assigned |
| `staff_availability` | `id`, `tenant_id`, `staff_id`, `day_of_week` 0–6, `start_time` local `time`, `end_time` local `time` | Multiple rows per day allow split shifts; validated non-overlapping; interpreted in tenant timezone |
| `staff_time_off` | `id`, `tenant_id`, `staff_id`, `start_at`, `end_at`, `reason` nullable | Entered in local time, stored UTC; partial days supported |
| `tenant_closures` | `id`, `tenant_id`, `start_at`, `end_at`, `reason` nullable | Holidays/emergency closure for all staff |

### Bookings and payments

| Table | Key fields | Notes |
|---|---|---|
| `bookings` | `id`, `tenant_id`, `customer_id`, `staff_id`, `service_id`, `status`, `payment_mode`, `payment_status`, `currency`, `start_at`, `end_at`, `block_start_at`, `block_end_at`, `hold_expires_at` nullable, pricing snapshots, customer snapshots, notes, `manage_token` unique, `source`, `created_by`, `cancelled_at`, `cancelled_by`, `cancellation_reason`, timestamps | See below |
| `booking_addons` | `id`, `booking_id`, `tenant_id`, `addon_id` nullable, `name`, `duration_min`, `price_cents` | Snapshot rows |
| `booking_events` | `id`, `booking_id`, `tenant_id`, `event_type` (`created/rescheduled/cancelled/status_changed/...`), `actor`, `metadata` jsonb, `created_at` | Audit trail; metadata holds old/new values |
| `payments` | `id`, `tenant_id`, `booking_id`, `provider`, `provider_payment_id`, `kind` (`deposit/full/refund`), `amount_cents`, `currency`, `status`, `created_at` | Created only when payments are enabled post-MVP |
| `notification_log` | `id`, `tenant_id`, `booking_id`, `channel`, `template`, `recipient`, `status`, `provider_id`, `error`, `created_at` | Email send tracking and retry visibility |

**Booking fields in detail**

- **Time:** `start_at` / `end_at` are the customer-facing service time including add-ons and excluding buffers. `block_start_at` / `block_end_at` include before/after buffers and are used for overlap prevention.
- **Statuses:** `booking_status` enum = `pending_payment`, `confirmed`, `cancelled`, `completed`, `no_show`, `expired`.
- **Payment:** `payment_status` enum = `not_required`, `pending`, `paid`, `partially_refunded`, `refunded`, `failed`; default `not_required`. `payment_mode` is snapshotted at booking time.
- **Pricing snapshots:** `service_name`, `service_duration_min`, `addons_duration_min`, `service_price_cents`, `addons_price_cents`, `subtotal_cents`, `discount_cents` (default 0), `tax_cents` (default 0), `total_cents`, `amount_paid_cents` (default 0). Editing a service later never changes existing bookings.
- **Contact snapshots:** `customer_name`, `customer_phone`, `customer_email` copied at booking time, alongside the `customers` link.
- **Other:** `customer_notes`, `internal_notes`, `source` (`storefront/admin`), `created_by` (auth user or null), `cancelled_at`, `cancelled_by` (`customer/business/system`), `cancellation_reason`, `hold_expires_at` (payments only), `manage_token` (32 random bytes, URL-safe; treated as a secret).
- **Constraints:** `block_end_at > block_start_at`; `block_start_at <= start_at`; `block_end_at >= end_at`; non-negative money; staff must be assigned to service (enforced in RPC).
- **Indexes:** `(tenant_id, start_at)`, `(tenant_id, staff_id, start_at)`, unique `(manage_token)`, and the GiST exclusion constraint below.

```sql
create extension if not exists btree_gist;

alter table bookings
  add constraint bookings_no_staff_overlap
  exclude using gist (
    staff_id with =,
    tstzrange(block_start_at, block_end_at, '[)') with &&
  )
  where (status in ('confirmed', 'pending_payment'));
```

### Tenant isolation

- RLS enabled on every table; default deny.
- Helper: `is_tenant_member(tenant_id)` checks `tenant_members` for `auth.uid()`.
- Admin CRUD policies require membership and the appropriate role.
- Public read is limited to published tenants and active, public-facing catalog/storefront rows.
- Public writes happen only through security-definer RPCs; anonymous clients never insert bookings, customers, or payments directly.
- Storage bucket `tenant-assets` uses path prefix `{tenant_id}/...`; policies require membership for writes.
- Every RLS policy and RPC is covered by cross-tenant tests on staging.

---

## 7. Availability and booking engine

### Slot calculation

`get_available_slots(tenant_slug, service_id, staff_id nullable, from_date, to_date)` — read-only, callable by anonymous clients after validating that the tenant is published and the service is active.

1. Resolve the tenant timezone and convert the requested local date range to UTC boundaries.
2. Load the service, active add-ons, buffers, and eligible active staff (the selected staff member, or all staff assigned to the service).
3. Load candidate staff's weekly availability for each weekday, time off, tenant closures, and existing active bookings in the range.
4. For each eligible staff member and local day, expand weekly shift rows, subtract time-off and closure intervals, and iterate candidate starts at `slot_interval_min`.
5. A candidate start is valid when the service block (`start` through `start + service duration + add-on durations`) fits inside a working interval, and its full buffer-inclusive block does not overlap a closure, time off, or existing active booking.
6. Return available starts. For "Any available", union starts across staff and mark `staffId: null`; for a specific staff member, return that staff member's starts only.
7. Each slot includes ISO UTC `startAt` and a local label for display. The UI always formats using the tenant timezone.

Time off and closures stored in UTC are converted to local days correctly across DST. Use `date-fns-tz` (or Luxon) consistently; no manual offset arithmetic.

### Booking creation

`create_booking(payload)` — security-definer RPC; validates everything again server-side rather than trusting UI state.

1. Validate payload shape and constraints (`zod` in app + checks in SQL).
2. Confirm tenant is published, service and add-ons are active, staff is active and assigned (if specified).
3. Resolve customer by normalized phone/email within the tenant, or insert a new customer.
4. Resolve staff: specified staff, or the first eligible active staff member (by `sort_order`, then `id`) who is free for the block.
5. Acquire a transaction-level advisory lock keyed on `(staff_id, local_day)` and re-check overlaps; the exclusion constraint is the final guard.
6. Insert booking (with snapshots, totals, manage token), booking add-ons, and a `created` booking event. For "Any available" with multiple candidates, try eligible staff in deterministic order inside the same call; if none are free return `SLOT_UNAVAILABLE`.
7. Return the booking's manage token and summary to the calling server action/route handler, which sends the confirmation email when an email exists.
8. `payment_mode = none` creates status `confirmed` with `payment_status = not_required`. No payment code runs.

**RPC surface**

- `get_available_slots(...)`
- `create_booking(...)` — callable anonymously; rate-limited
- `get_booking_by_token(token)`
- `reschedule_booking_by_token(token, new_start, new_staff_id nullable)` — cutoff + availability checks, same lock/constraint
- `cancel_booking_by_token(token, reason)`
- `create_booking_as_admin(...)`, `reschedule_booking_as_admin(...)`, `set_booking_outcome(booking_id, status, reason)` — authenticated tenant members only
- Error codes returned consistently: `TENANT_UNAVAILABLE`, `SERVICE_UNAVAILABLE`, `STAFF_UNAVAILABLE`, `SLOT_UNAVAILABLE`, `CUTOFF_PASSED`, `INVALID_INPUT`, `RATE_LIMITED`.

Availability reads are never cached. Submit always revalidates. Rescheduling and cancellation by customers are denied after the tenant's cutoff (admin can always override with a recorded reason).

---

## 8. Payments — ready, not enabled

Payments are configuration and schema only in MVP:

- `tenants.payment_mode = 'none'` hides all payment UI. Booking totals are calculated and snapshotted but labelled as booking total; no checkout, gateway keys, or payment network calls exist in the MVP code path.
- `pending_payment`, `hold_expires_at`, `payments`, `payment_status`, and deposit settings are already defined.
- Booking pricing logic is isolated in one shared money module (service price + add-ons − discount + tax, with deposit = fixed or percent), used by UI and tests now, and reusable by checkout later.

**Upgrade steps when payments are needed**

1. Add provider adapter (Stripe or local gateway) behind a small server-only interface and payment webhook route.
2. When `payment_mode` is `deposit` or `full`, `create_booking` creates the booking as `pending_payment` with `hold_expires_at` (e.g., 15 minutes) and returns a payment session; the slot is blocked by the same exclusion constraint.
3. Payment webhook marks `payments.status = paid`, updates `amount_paid_cents`, and moves booking to `confirmed`; failed/expired sessions move to `expired`, releasing the slot.
4. A scheduled job expires stale holds every minute.
5. Add refund handling in cancellation/reschedule flows according to tenant policy.

---

## 9. Technical architecture

### Stack

| Layer | Choice | Reason |
|---|---|---|
| App | Next.js (App Router) + TypeScript strict | Server-rendered public pages, route handlers/server actions, one codebase for storefront and admin |
| Styling/UI | Tailwind CSS + shadcn/ui + Radix + Lucide + Vaul drawer | Fast custom theming with accessible primitives; matches the Mebius React/Tailwind reference |
| Backend | Supabase Postgres, Auth, Storage, Edge Functions/pg_cron | RLS multi-tenancy, image storage, scheduled reminders, SQL transactions/exclusion constraints |
| Email | Resend + React Email | Confirmation and manage-link delivery; `.ics` attachment |
| Tooling | `zod`, `react-hook-form`, `date-fns` + `date-fns-tz`, `qrcode`, `ics` | Validation, timezone-safe scheduling, QR generation, calendar files |
| Hosting | Vercel (app) + Supabase (data/storage) | Preview deployments, cron, straightforward env separation |
| Quality | Vitest, Playwright, pgTAP/SQL RLS tests, axe, Sentry | Availability/timezone unit tests, E2E booking, tenant-isolation and accessibility checks |

Next.js server components load storefront and admin data through tenant-scoped Supabase clients. Interactive pieces (booking page, calendar, forms) are client components. Admin mutations use server actions + RLS-checked server client; booking creation/reschedule/cancel use the security-definer RPCs. Public storefront pages may be cached/revalidated with tags on content changes; availability and manage pages are always dynamic.

### Suggested project structure

```text
app/
  (marketing)/page.tsx              # optional platform landing page
  login/page.tsx
  [slug]/
    layout.tsx                      # tenant theme, manifest, safe areas
    page.tsx                        # Home
    services/page.tsx
    book/page.tsx
    bookings/page.tsx
    profile/page.tsx
  booking/[token]/page.tsx          # confirmation + manage
  app/
    page.tsx                        # business switcher
    new/page.tsx                    # onboarding wizard
    [tenant]/
      layout.tsx                    # admin shell
      dashboard/page.tsx
      calendar/page.tsx
      bookings/page.tsx
      services/page.tsx
      team/page.tsx
      storefront/page.tsx
      settings/page.tsx
  api/                              # webhooks/cron later; .ics and related handlers
components/
  ui/                               # shadcn primitives styled with tokens
  customer/                         # BottomTabBar, StorefrontHeader, ServiceCard, BookingForm, SchedulePicker, ConfirmationCard
  admin/                            # CalendarView, BookingDrawer, ServiceForm, AvailabilityEditor, PhonePreview
lib/
  supabase/                         # browser/server/admin clients
  availability/                     # pure slot-generation logic shared with tests
  booking/                          # pricing, status rules, validation schemas
  theme/                            # tokens, contrast helper
  notifications/                    # email adapters/templates
  format/                           # currency, dates, timezone display
supabase/
  migrations/                       # schema, RLS policies, RPCs, seed
  functions/                        # reminder/cleanup jobs (post-MVP)
tests/
  unit/ e2e/ sql/
```

### Images and uploads

- Supabase Storage bucket `tenant-assets`, path `{tenant_id}/cover|logo|gallery|services/...`.
- Accept JPG/PNG/WebP only, 5MB max, no SVG uploads. Re-encode/resize where supported; serve through Next image optimization or Supabase transformations.
- Store storage paths or public URLs in DB; replace and cleanup old objects on update.

### SEO and sharing

- Generate tenant-specific metadata and Open Graph image from name/cover; `noindex` drafts, booking/manage pages, and admin.
- QR code generated in admin for `https://{host}/{slug}` and shown as downloadable PNG/printable card. Regenerate/notify if slug changes.
- Manage-booking route uses `Referrer-Policy: no-referrer` and isn't indexed.

---

## 10. Security, privacy, and operations

- **RLS everywhere:** default deny; automated tests prove tenant A cannot read or mutate tenant B's rows, storage, or RPC results.
- **RPC validation:** never trust client prices, durations, tenant IDs, or staff assignments. All values recomputed server-side.
- **Abuse protection:** rate-limit `create_booking` and token lookups by IP + phone/email hash (Upstash/Redis or Postgres counter). Add Cloudflare Turnstile only if spam appears. Basic honeypot is optional; don't block legitimate guests.
- **Manage tokens:** 32 random bytes, unguessable, single-purpose; only returned to creator and emailed; no enumeration via sequential IDs. Admin uses authenticated routes.
- **PII:** customer contact data only visible to tenant members via RLS and returned through token/manage RPCs. Don't log phone/email in analytics or errors. Add privacy policy and tenant terms pages at launch.
- **Headers:** CSP, `Referrer-Policy`, `X-Content-Type-Options`, frame-ancestors restrictions. Supabase service-role key stays server-only.
- **Email:** configure SPF/DKIM/DMARC for the sending domain; from address platform-managed, Reply-To tenant contact email, tenant name in subject.
- **Backups/monitoring:** Supabase daily backups/PITR on paid plan, Sentry for client/server errors, uptime check for `/{demo-slug}` and booking RPC, structured logs for RPC error codes.
- **Analytics:** privacy-friendly events: `storefront_viewed`, `service_viewed`, `booking_started`, `slot_selected`, `booking_confirmed`, `booking_failed` (error code only). No PII.

---

## 11. Testing and quality gates

### Unit tests (Vitest)

- Availability: closed days, split shifts, buffers on both sides, add-ons extending duration, specific staff vs any staff, time off, tenant closures, fully booked days, DST spring-forward/fall-back, cross-midnight boundaries, slot interval alignment.
- Pricing: service + add-ons, discount/tax rounding in integer cents, deposit fixed/percent math.
- Status transitions and cutoff checks.
- Theme contrast helper for tenant accent colors.

### Database/RLS tests (SQL/pgTAP)

- Tenant isolation for every table and storage path.
- Anonymous cannot read drafts, staff time off, customers, or bookings directly.
- RPC rejects tampered prices, inactive services, unassigned staff, past dates, and invalid tokens.
- Concurrency: two parallel `create_booking` calls for the same staff/time produce exactly one success and one `SLOT_UNAVAILABLE`.
- Exclusion constraint allows cancelled bookings to release their slot and blocks overlapping confirmed bookings.

### E2E tests (Playwright, 390×844 mobile viewport + desktop admin)

1. Owner signs up, completes onboarding, previews light/dark, publishes, gets QR/share link.
2. Customer opens storefront, books in light mode and dark mode, sees confirmation and `.ics`.
3. Slot disappears immediately for another visitor; stale slot submit shows a recoverable error.
4. Customer reschedules and cancels via manage link within cutoffs.
5. Admin creates manual booking, reschedules, cancels, marks completed/no-show, sees calendar updates.
6. Cross-tenant access attempts fail.
7. Keyboard and screen-reader pass on booking pills/sheets; axe reports no critical issues.

### Quality gates

- CI on every PR: typecheck, lint, unit tests, SQL/RLS tests, Playwright smoke on preview.
- Lighthouse mobile ≥ 90 performance/accessibility/best practices/SEO for storefront; booking page interactive quickly with no layout shift when selecting day/time.
- Manual device pass on iOS Safari and Android Chrome (safe areas, sticky CTA, bottom sheets, PWA install, phone keypad types for phone field).

---

## 12. Delivery phases

Indicative for one experienced full-stack developer: about **5–6 weeks** to a production-ready MVP. Design and setup overlap can shorten it.

### Phase 0 — Design prototype & foundations (2–3 days)

- Implement design tokens, theme switch, and core primitives.
- Build a clickable high-fidelity prototype of Home, Mebius Booking, and Confirmation at 390px in light and dark.
- Initialize Next.js, Tailwind/shadcn, Supabase local, migrations, lint/typecheck/test CI, env templates.
- **Done when:** both themes and the booking flow are approved on a phone viewport.

### Phase 1 — Tenant and admin foundation (~1.5 weeks)

- Auth, `profiles`, `tenant_members`, RLS helpers, tenant creation, slug validation, business switcher.
- Onboarding wizard with draft/publish rules and image uploads.
- CRUD for categories, services, add-ons, staff, service assignments, weekly availability, time off, closures.
- Storefront branding: logo/cover/gallery, accent, default theme, phone-frame preview.
- QR/share generation, booking-rule settings, payment fields stored but hidden.
- **Done when:** a new owner can configure and publish a business; draft pages are private; cross-tenant access fails tests.

### Phase 2 — Customer storefront and booking UI (~1.5 weeks)

- Public Home, Services + bottom sheet, Bookings/Profile entry points, bottom tab bar, centered desktop column.
- Mebius booking page wired to service data and live availability; day strip + month picker; time pills; details; dynamic CTA.
- Tenant theming, PWA manifest/icons, safe-area and app-shell polish.
- **Done when:** the public page feels like a native app in both themes and works end-to-end against seeded slots.

### Phase 3 — Booking engine, admin bookings, notifications (~1.5–2 weeks)

- Availability RPC, create/cancel/reschedule RPCs, advisory locks + exclusion constraint, manage tokens, customer upsert.
- `/booking/{token}` confirmation/manage screen, `.ics` + Google Calendar, resend/copy link.
- Admin dashboard, calendar (day staff columns + week agenda), booking drawer, manual booking, outcomes.
- Email confirmation via Resend/React Email; local-device Bookings list; rate limiting.
- **Done when:** the MVP definition below passes unit, SQL, concurrency, and E2E tests.

### Phase 4 — Hardening and launch (~1 week)

- Empty/error/loading states, 404 handling for bad slugs/tokens, accessibility pass, motion polish, image optimization.
- Rate limiting/Turnstile if needed, Sentry, analytics, backups, security headers, staging/production environments.
- Seed 2–3 demo tenants (barber, salon/spa, dental) for sales/demos.
- Production checklist: custom domain, email DNS records, PWA icons, RLS audit on staging, privacy/terms pages, QR test, smoke tests, rollback plan, ops runbook.
- **Done when:** staging E2E suite is green, production smoke booking succeeds on iOS Safari and Android Chrome, and alerting is active.

### Post-MVP sequence (recommended order)

1. Customer accounts + cross-device booking sync.
2. SMS/WhatsApp reminders + 24h reminder job.
3. Deposits/full payment with provider webhook and hold expiry.
4. Staff logins/own calendar; multi-location; rooms/resources; waitlist; recurring; custom domains; subscription billing.

---

## 13. MVP definition of done

- A business owner can sign up, set up services/team/hours, brand and preview the storefront in light and dark, publish, and get a working link and QR code.
- A customer on a phone can open the link, browse the business/menu/gallery, and book an available time in the Mebius-style page without creating an account or paying.
- The confirmed slot blocks the staff member immediately for every other customer; concurrent attempts cannot double-book.
- The customer gets a confirmation screen with booking summary, manage link, and calendar download; receives email when email was provided.
- The customer can reschedule or cancel via the manage link within configured cutoffs; the admin can do the same from the calendar.
- The admin can create a manual booking and manage all booking statuses.
- Light/dark themes, tenant accent, safe areas, bottom tabs, sheets, and PWA install work on real iOS and Android devices.
- Payment mode remains `none`; no checkout UI appears, while totals and payment configuration fields are stored and tested for future activation.
- Cross-tenant isolation, availability edge cases, and concurrency tests pass in CI.

---

## 14. Defaults and decisions to confirm before build

These are sensible defaults in this plan; change them now if needed:

- **Location model:** one location per business in MVP; address and timezone on the tenant.
- **Booking unit:** one primary service + optional add-ons. Combined services are modeled as one service (e.g., "Haircut and beard").
- **Customer identity:** guest-only in MVP; manage link + device-local Bookings tab. Email magic-link accounts come after launch.
- **Notification channel:** email confirmation in MVP; SMS/WhatsApp reminders post-MVP.
- **Cancellation/reschedule cutoff:** 24 hours, configurable per tenant; minimum notice 60 minutes; bookings up to 60 days ahead.
- **Staff selection:** enabled by default ("Any available" or choose a staff member); tenant can disable and always auto-assign.
- **PWA:** installable shell in MVP; native App Store/Play Store apps are not planned.
- **Payments:** provider-agnostic schema now; choose Stripe or a local gateway when region and business needs are known.
- **Admin on phone:** fully responsive but designed around calendar/list use; the customer side is the primary app-like experience.
