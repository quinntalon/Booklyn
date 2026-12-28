-- Phase 3: customers, bookings, audit events, payments (schema-only) and the
-- public create_booking RPC. Also teaches get_available_slots to respect
-- existing confirmed / pending_payment bookings.

create extension if not exists btree_gist;
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

create type public.booking_status as enum (
  'pending_payment', 'confirmed', 'cancelled', 'completed', 'no_show', 'expired'
);

create type public.payment_status as enum (
  'not_required', 'pending', 'paid', 'partially_refunded', 'refunded', 'failed'
);

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  phone text not null check (phone ~ '^[0-9]{7,15}$'),
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, tenant_id),
  unique (tenant_id, phone),
  constraint customers_email_format check (
    email is null or (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
  )
);

create index customers_tenant_email_idx on public.customers (tenant_id, lower(email));

create trigger customers_set_updated_at
before update on public.customers
for each row execute function public.set_updated_at();

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  customer_id uuid not null,
  staff_id uuid not null,
  service_id uuid not null,
  status public.booking_status not null default 'confirmed',
  payment_mode text not null default 'none' check (payment_mode in ('none', 'deposit', 'full')),
  payment_status public.payment_status not null default 'not_required',
  currency text not null check (char_length(currency) = 3),

  start_at timestamptz not null,
  end_at timestamptz not null,
  block_start_at timestamptz not null,
  block_end_at timestamptz not null,
  hold_expires_at timestamptz,

  service_name text not null,
  service_duration_min int not null check (service_duration_min > 0),
  addons_duration_min int not null default 0 check (addons_duration_min >= 0),
  service_price_cents int not null check (service_price_cents >= 0),
  addons_price_cents int not null default 0 check (addons_price_cents >= 0),
  subtotal_cents int not null check (subtotal_cents >= 0),
  discount_cents int not null default 0 check (discount_cents >= 0),
  tax_cents int not null default 0 check (tax_cents >= 0),
  total_cents int not null check (total_cents >= 0),
  amount_paid_cents int not null default 0 check (amount_paid_cents >= 0),

  customer_name text not null,
  customer_phone text not null,
  customer_email text,
  customer_notes text not null default '',
  internal_notes text not null default '',

  manage_token text not null unique,
  source text not null default 'storefront' check (source in ('storefront', 'admin')),
  request_key text,
  created_by uuid references auth.users (id) on delete set null,
  cancelled_at timestamptz,
  cancelled_by text check (cancelled_by in ('customer', 'business', 'system')),
  cancellation_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (id, tenant_id),
  constraint bookings_customer_fk foreign key (customer_id, tenant_id)
    references public.customers (id, tenant_id) on delete cascade,
  constraint bookings_staff_fk foreign key (staff_id, tenant_id)
    references public.staff (id, tenant_id) on delete cascade,
  constraint bookings_service_fk foreign key (service_id, tenant_id)
    references public.services (id, tenant_id) on delete cascade,
  constraint bookings_time_order check (end_at > start_at),
  constraint bookings_block_order check (
    block_end_at > block_start_at
    and block_start_at <= start_at
    and block_end_at >= end_at
  )
);

create index bookings_tenant_start_idx on public.bookings (tenant_id, start_at);
create index bookings_tenant_staff_start_idx on public.bookings (tenant_id, staff_id, start_at);
create unique index bookings_tenant_request_key_idx
  on public.bookings (tenant_id, request_key)
  where request_key is not null;

alter table public.bookings
  add constraint bookings_no_staff_overlap
  exclude using gist (
    staff_id with =,
    tstzrange(block_start_at, block_end_at, '[)') with &&
  )
  where (status in ('confirmed', 'pending_payment'));

create trigger bookings_set_updated_at
before update on public.bookings
for each row execute function public.set_updated_at();

create table public.booking_addons (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  addon_id uuid references public.service_addons (id) on delete set null,
  name text not null,
  duration_min int not null default 0 check (duration_min >= 0),
  price_cents int not null check (price_cents >= 0),
  created_at timestamptz not null default now()
);

create index booking_addons_booking_idx on public.booking_addons (booking_id);
create index booking_addons_tenant_idx on public.booking_addons (tenant_id);

create table public.booking_events (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  event_type text not null,
  actor text not null default 'system' check (actor in ('customer', 'business', 'system')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index booking_events_booking_idx on public.booking_events (booking_id, created_at);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  booking_id uuid not null references public.bookings (id) on delete cascade,
  provider text not null,
  provider_payment_id text,
  kind text not null check (kind in ('deposit', 'full', 'refund')),
  amount_cents int not null check (amount_cents >= 0),
  currency text not null check (char_length(currency) = 3),
  status text not null check (status in ('pending', 'paid', 'failed', 'refunded', 'partially_refunded')),
  created_at timestamptz not null default now()
);

create index payments_booking_idx on public.payments (booking_id);
create index payments_tenant_idx on public.payments (tenant_id);

create table public.notification_log (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  booking_id uuid references public.bookings (id) on delete set null,
  channel text not null check (channel in ('email', 'sms', 'whatsapp')),
  template text not null,
  recipient text not null,
  status text not null check (status in ('queued', 'sent', 'failed')),
  provider_id text,
  error text,
  created_at timestamptz not null default now()
);

create index notification_log_booking_idx on public.notification_log (booking_id);
create index notification_log_tenant_idx on public.notification_log (tenant_id, created_at);

-- ---------------------------------------------------------------------------
-- Row level security: bookings and customer PII are member-only.
-- Anonymous writes happen exclusively through security-definer RPCs.
-- ---------------------------------------------------------------------------

alter table public.customers enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_addons enable row level security;
alter table public.booking_events enable row level security;
alter table public.payments enable row level security;
alter table public.notification_log enable row level security;

grant select on
  public.customers,
  public.bookings,
  public.booking_addons,
  public.booking_events,
  public.payments,
  public.notification_log
to authenticated;

create policy customers_member_select on public.customers
  for select to authenticated
  using (public.is_tenant_member(tenant_id));

create policy bookings_member_select on public.bookings
  for select to authenticated
  using (public.is_tenant_member(tenant_id));

create policy booking_addons_member_select on public.booking_addons
  for select to authenticated
  using (public.is_tenant_member(tenant_id));

create policy booking_events_member_select on public.booking_events
  for select to authenticated
  using (public.is_tenant_member(tenant_id));

create policy payments_member_select on public.payments
  for select to authenticated
  using (public.is_tenant_member(tenant_id));

create policy notification_log_member_select on public.notification_log
  for select to authenticated
  using (public.is_tenant_member(tenant_id));

-- ---------------------------------------------------------------------------
-- Availability engine now subtracts existing active bookings.
-- ---------------------------------------------------------------------------

create or replace function public.get_available_slots(
  p_tenant_slug text,
  p_service_id uuid,
  p_addon_ids uuid[] default '{}',
  p_staff_id uuid default null,
  p_from_date date default null,
  p_to_date date default null
) returns table (start_at timestamptz, slot_staff_id uuid, slot_staff_name text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tenant public.tenants;
  v_service public.services;
  v_requested_addons int;
  v_matched_addons int;
  v_addon_duration int;
  v_duration int;
  v_today date;
  v_max_date date;
  v_min_start timestamptz;
  v_from date;
  v_to date;
begin
  select t.* into v_tenant
  from public.tenants t
  where t.slug = lower(btrim(coalesce(p_tenant_slug, '')))
    and t.status = 'published';

  if not found then
    raise exception 'TENANT_UNAVAILABLE: this business is not accepting bookings';
  end if;

  if p_service_id is null then
    raise exception 'INVALID_INPUT: a service is required';
  end if;

  select s.* into v_service
  from public.services s
  where s.id = p_service_id
    and s.tenant_id = v_tenant.id
    and s.is_active;

  if not found then
    raise exception 'SERVICE_UNAVAILABLE: this service is not available';
  end if;

  select count(distinct x)
  into v_requested_addons
  from unnest(coalesce(p_addon_ids, '{}'::uuid[])) as x
  where x is not null;

  select count(*), coalesce(sum(a.duration_min), 0)
  into v_matched_addons, v_addon_duration
  from public.service_addons a
  where a.tenant_id = v_tenant.id
    and a.service_id = v_service.id
    and a.is_active
    and a.id = any(coalesce(p_addon_ids, '{}'::uuid[]));

  if v_matched_addons <> v_requested_addons then
    raise exception 'INVALID_INPUT: one or more add-ons are not available for this service';
  end if;

  if p_staff_id is not null and not exists (
    select 1
    from public.staff st
    join public.staff_services ss
      on ss.staff_id = st.id
     and ss.tenant_id = st.tenant_id
     and ss.service_id = v_service.id
    where st.id = p_staff_id
      and st.tenant_id = v_tenant.id
      and st.is_active
  ) then
    raise exception 'STAFF_UNAVAILABLE: this team member is not available for the selected service';
  end if;

  v_duration := v_service.duration_min + v_addon_duration;
  if v_duration > 1440 then
    raise exception 'INVALID_INPUT: the appointment is too long';
  end if;

  v_today := (now() at time zone v_tenant.timezone)::date;
  v_max_date := v_today + v_tenant.max_advance_days;
  v_min_start := now() + make_interval(mins => v_tenant.min_notice_min);

  v_from := greatest(coalesce(p_from_date, v_today), v_today);
  v_to := least(coalesce(p_to_date, coalesce(p_from_date, v_today)), v_max_date);

  if v_to - v_from > 62 then
    raise exception 'INVALID_INPUT: the date range is too large';
  end if;

  if v_to < v_from then
    return;
  end if;

  return query
  with eligible_staff as (
    select st.id, st.display_name
    from public.staff st
    join public.staff_services ss
      on ss.staff_id = st.id
     and ss.tenant_id = st.tenant_id
     and ss.service_id = v_service.id
    where st.tenant_id = v_tenant.id
      and st.is_active
      and (p_staff_id is null or st.id = p_staff_id)
  ),
  days as (
    select g::date as d
    from generate_series(v_from::timestamp, v_to::timestamp, interval '1 day') as g
  ),
  shifts as (
    select
      es.id as staff_id,
      es.display_name,
      d.d,
      (extract(epoch from sa.start_time) / 60)::int as shift_start,
      (extract(epoch from sa.end_time) / 60)::int as shift_end
    from days d
    join eligible_staff es on true
    join public.staff_availability sa
      on sa.staff_id = es.id
     and sa.tenant_id = v_tenant.id
     and sa.day_of_week = extract(dow from d.d)::int
  ),
  minutes as (
    select g::int as m
    from generate_series(0, 1440, v_tenant.slot_interval_min) as g
  ),
  candidates as (
    select
      sh.staff_id,
      sh.display_name,
      (sh.d + make_interval(mins => mm.m)) at time zone v_tenant.timezone as svc_start,
      (sh.d + make_interval(mins => mm.m + v_duration)) at time zone v_tenant.timezone as svc_end
    from shifts sh
    cross join minutes mm
    where mm.m >= sh.shift_start
      and mm.m + v_duration <= sh.shift_end
  ),
  blocks as (
    select
      c.staff_id,
      c.display_name,
      c.svc_start,
      c.svc_end,
      c.svc_start - make_interval(mins => v_service.buffer_before_min) as block_start,
      c.svc_end + make_interval(mins => v_service.buffer_after_min) as block_end
    from candidates c
    where c.svc_start >= v_min_start
  )
  select distinct
    blk.svc_start as start_at,
    blk.staff_id as slot_staff_id,
    blk.display_name as slot_staff_name
  from blocks blk
  where not exists (
      select 1
      from public.tenant_closures tc
      where tc.tenant_id = v_tenant.id
        and tstzrange(tc.start_at, tc.end_at, '[)')
            && tstzrange(blk.block_start, blk.block_end, '[)')
    )
    and not exists (
      select 1
      from public.staff_time_off o
      where o.tenant_id = v_tenant.id
        and o.staff_id = blk.staff_id
        and tstzrange(o.start_at, o.end_at, '[)')
            && tstzrange(blk.block_start, blk.block_end, '[)')
    )
    and not exists (
      select 1
      from public.bookings bk
      where bk.tenant_id = v_tenant.id
        and bk.staff_id = blk.staff_id
        and bk.status in ('confirmed', 'pending_payment')
        and tstzrange(bk.block_start_at, bk.block_end_at, '[)')
            && tstzrange(blk.block_start, blk.block_end, '[)')
    )
  order by start_at, slot_staff_name, slot_staff_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Internal snapshot helper (not callable by clients).
-- ---------------------------------------------------------------------------

create or replace function public._booking_public_json(p_booking_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', b.id,
    'manageToken', b.manage_token,
    'status', b.status,
    'startAt', b.start_at,
    'endAt', b.end_at,
    'staffId', b.staff_id,
    'staffName', st.display_name,
    'serviceId', b.service_id,
    'serviceName', b.service_name,
    'serviceDurationMin', b.service_duration_min,
    'addonsDurationMin', b.addons_duration_min,
    'durationMin', b.service_duration_min + b.addons_duration_min,
    'servicePriceCents', b.service_price_cents,
    'addonsPriceCents', b.addons_price_cents,
    'subtotalCents', b.subtotal_cents,
    'taxCents', b.tax_cents,
    'totalCents', b.total_cents,
    'currency', b.currency,
    'dateISO', to_char(b.start_at at time zone t.timezone, 'YYYY-MM-DD'),
    'time24', to_char(b.start_at at time zone t.timezone, 'HH24:MI'),
    'customerName', b.customer_name,
    'customerPhone', b.customer_phone,
    'customerEmail', coalesce(b.customer_email, ''),
    'notes', b.customer_notes,
    'tenantSlug', t.slug,
    'tenantName', t.name,
    'tenantAddress', t.address_line,
    'tenantCity', t.city,
    'tenantPhone', t.phone,
    'createdAt', b.created_at,
    'addons', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', ba.addon_id,
          'name', ba.name,
          'durationMin', ba.duration_min,
          'priceCents', ba.price_cents
        ) order by ba.name, ba.id
      )
      from public.booking_addons ba
      where ba.booking_id = b.id
    ), '[]'::jsonb)
  )
  from public.bookings b
  join public.tenants t on t.id = b.tenant_id
  left join public.staff st on st.id = b.staff_id
  where b.id = p_booking_id;
$$;

revoke execute on function public._booking_public_json(uuid) from public;

-- ---------------------------------------------------------------------------
-- create_booking: public, transactional booking creation.
-- Callable by anon/authenticated. Revalidates everything server-side.
-- Error contract: '<CODE>: <message>' with CODE in
-- TENANT_UNAVAILABLE, SERVICE_UNAVAILABLE, STAFF_UNAVAILABLE,
-- SLOT_UNAVAILABLE, INVALID_INPUT.
-- ---------------------------------------------------------------------------

create or replace function public.create_booking(
  p_tenant_slug text,
  p_service_id uuid,
  p_addon_ids uuid[],
  p_staff_id uuid,
  p_start_at timestamptz,
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text default null,
  p_customer_notes text default '',
  p_request_key text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant public.tenants;
  v_service public.services;
  v_existing public.bookings;
  v_existing_id uuid;
  v_requested_addons int;
  v_matched_addons int;
  v_addon_duration int;
  v_addon_price int;
  v_duration int;
  v_name text := btrim(coalesce(p_customer_name, ''));
  v_phone_raw text := btrim(coalesce(p_customer_phone, ''));
  v_phone text;
  v_email text := nullif(lower(btrim(coalesce(p_customer_email, ''))), '');
  v_notes text := btrim(coalesce(p_customer_notes, ''));
  v_request_key text := nullif(btrim(coalesce(p_request_key, '')), '');
  v_today date;
  v_max_date date;
  v_min_start timestamptz;
  v_local_day date;
  v_local_minute int;
  v_subtotal int;
  v_tax int;
  v_total int;
  v_service_end timestamptz;
  v_block_start timestamptz;
  v_block_end timestamptz;
  v_customer_id uuid;
  v_booking_id uuid;
  v_token text;
  v_candidate record;
begin
  -- 1. Tenant must exist and be published.
  select t.* into v_tenant
  from public.tenants t
  where t.slug = lower(btrim(coalesce(p_tenant_slug, '')))
    and t.status = 'published';

  if not found then
    raise exception 'TENANT_UNAVAILABLE: this business is not accepting bookings';
  end if;

  -- Idempotent replay for retried requests with the same request key.
  if v_request_key is not null then
    select b.* into v_existing
    from public.bookings b
    where b.tenant_id = v_tenant.id
      and b.request_key = v_request_key;

    if found then
      return public._booking_public_json(v_existing.id);
    end if;
  end if;

  -- 2. Input validation.
  if v_name = '' or char_length(v_name) > 80 then
    raise exception 'INVALID_INPUT: enter the name for this booking';
  end if;

  if char_length(v_phone_raw) > 30 then
    raise exception 'INVALID_INPUT: enter a valid phone number';
  end if;

  v_phone := regexp_replace(v_phone_raw, '[^0-9]', '', 'g');
  if char_length(v_phone) < 7 or char_length(v_phone) > 15 then
    raise exception 'INVALID_INPUT: enter a valid phone number';
  end if;

  if v_email is not null and (
    char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  ) then
    raise exception 'INVALID_INPUT: enter a valid email address';
  end if;

  if v_tenant.require_email and v_email is null then
    raise exception 'INVALID_INPUT: an email address is required';
  end if;

  if char_length(v_notes) > 1000 then
    raise exception 'INVALID_INPUT: notes are too long';
  end if;

  if v_request_key is not null and char_length(v_request_key) > 100 then
    raise exception 'INVALID_INPUT: invalid request key';
  end if;

  if p_start_at is null then
    raise exception 'INVALID_INPUT: choose a time for this booking';
  end if;

  if date_trunc('minute', p_start_at) <> p_start_at then
    raise exception 'INVALID_INPUT: choose a valid start time';
  end if;

  -- 3. Service and add-ons (prices and durations are never trusted from clients).
  if p_service_id is null then
    raise exception 'SERVICE_UNAVAILABLE: this service is not available';
  end if;

  select s.* into v_service
  from public.services s
  where s.id = p_service_id
    and s.tenant_id = v_tenant.id
    and s.is_active;

  if not found then
    raise exception 'SERVICE_UNAVAILABLE: this service is not available';
  end if;

  select count(distinct x)
  into v_requested_addons
  from unnest(coalesce(p_addon_ids, '{}'::uuid[])) as x
  where x is not null;

  select count(*), coalesce(sum(a.duration_min), 0), coalesce(sum(a.price_cents), 0)
  into v_matched_addons, v_addon_duration, v_addon_price
  from public.service_addons a
  where a.tenant_id = v_tenant.id
    and a.service_id = v_service.id
    and a.is_active
    and a.id = any(coalesce(p_addon_ids, '{}'::uuid[]));

  if v_matched_addons <> v_requested_addons then
    raise exception 'INVALID_INPUT: one or more add-ons are not available for this service';
  end if;

  v_duration := v_service.duration_min + v_addon_duration;
  if v_duration > 1440 then
    raise exception 'INVALID_INPUT: the appointment is too long';
  end if;

  -- 4. Payment mode: pay-later MVP only.
  if v_tenant.payment_mode <> 'none' then
    raise exception 'INVALID_INPUT: online payment is not available yet';
  end if;

  -- 5. Time window (mirrors get_available_slots).
  v_today := (now() at time zone v_tenant.timezone)::date;
  v_max_date := v_today + v_tenant.max_advance_days;
  v_min_start := now() + make_interval(mins => v_tenant.min_notice_min);
  v_local_day := (p_start_at at time zone v_tenant.timezone)::date;
  v_local_minute := (
    extract(hour from (p_start_at at time zone v_tenant.timezone)) * 60
    + extract(minute from (p_start_at at time zone v_tenant.timezone))
  )::int;

  if v_local_day < v_today or v_local_day > v_max_date then
    raise exception 'INVALID_INPUT: that date is outside the booking window';
  end if;

  if p_start_at < v_min_start then
    raise exception 'SLOT_UNAVAILABLE: that time is no longer available. Pick another time.';
  end if;

  -- 6. Staff selection rules.
  if p_staff_id is not null then
    if not v_tenant.allow_staff_selection then
      raise exception 'STAFF_UNAVAILABLE: team member selection is not available';
    end if;

    if not exists (
      select 1
      from public.staff st
      join public.staff_services ss
        on ss.staff_id = st.id
       and ss.tenant_id = st.tenant_id
       and ss.service_id = v_service.id
      where st.id = p_staff_id
        and st.tenant_id = v_tenant.id
        and st.is_active
    ) then
      raise exception 'STAFF_UNAVAILABLE: this team member is not available for the selected service';
    end if;
  end if;

  -- 7. Block window (service + add-ons + buffers).
  v_service_end := p_start_at + make_interval(mins => v_duration);
  v_block_start := p_start_at - make_interval(mins => v_service.buffer_before_min);
  v_block_end := v_service_end + make_interval(mins => v_service.buffer_after_min);

  if exists (
    select 1
    from public.tenant_closures tc
    where tc.tenant_id = v_tenant.id
      and tstzrange(tc.start_at, tc.end_at, '[)')
          && tstzrange(v_block_start, v_block_end, '[)')
  ) then
    raise exception 'SLOT_UNAVAILABLE: that time is no longer available. Pick another time.';
  end if;

  -- 8. Totals snapshot.
  v_subtotal := v_service.price_cents + v_addon_price;
  v_tax := round(v_subtotal * v_tenant.tax_rate_bps / 10000.0)::int;
  v_total := v_subtotal + v_tax;

  -- 9. Upsert tenant-scoped customer by normalized phone.
  insert into public.customers (tenant_id, name, phone, email)
  values (v_tenant.id, v_name, v_phone, v_email)
  on conflict (tenant_id, phone) do update
    set name = excluded.name,
        email = coalesce(excluded.email, public.customers.email),
        updated_at = now()
  returning id into v_customer_id;

  -- 10. Pick a free staff member in deterministic order, under an advisory
  --     lock keyed on (staff, local day); the exclusion constraint is the
  --     final guard against concurrent double-booking.
  for v_candidate in
    select st.id, st.display_name
    from public.staff st
    join public.staff_services ss
      on ss.staff_id = st.id
     and ss.tenant_id = st.tenant_id
     and ss.service_id = v_service.id
    where st.tenant_id = v_tenant.id
      and st.is_active
      and (p_staff_id is null or st.id = p_staff_id)
    order by st.sort_order asc, st.id asc
  loop
    -- Weekly shift must contain the whole service and the start must align
    -- with the slot grid (same rules as get_available_slots).
    if not exists (
      select 1
      from public.staff_availability sa
      where sa.tenant_id = v_tenant.id
        and sa.staff_id = v_candidate.id
        and sa.day_of_week = extract(dow from v_local_day)::int
        and (extract(epoch from sa.start_time) / 60)::int <= v_local_minute
        and v_local_minute + v_duration <= (extract(epoch from sa.end_time) / 60)::int
        and v_local_minute % v_tenant.slot_interval_min = 0
    ) then
      continue;
    end if;

    if exists (
      select 1
      from public.staff_time_off o
      where o.tenant_id = v_tenant.id
        and o.staff_id = v_candidate.id
        and tstzrange(o.start_at, o.end_at, '[)')
            && tstzrange(v_block_start, v_block_end, '[)')
    ) then
      continue;
    end if;

    perform pg_advisory_xact_lock(
      hashtextextended(v_candidate.id::text || ':' || v_local_day::text, 0)
    );

    if exists (
      select 1
      from public.bookings bk
      where bk.tenant_id = v_tenant.id
        and bk.staff_id = v_candidate.id
        and bk.status in ('confirmed', 'pending_payment')
        and tstzrange(bk.block_start_at, bk.block_end_at, '[)')
            && tstzrange(v_block_start, v_block_end, '[)')
    ) then
      continue;
    end if;

    v_booking_id := null;
    v_token := rtrim(
      translate(encode(gen_random_bytes(32), 'base64'), '+/', '-_'),
      '='
    );

    begin
      insert into public.bookings (
        tenant_id, customer_id, staff_id, service_id,
        status, payment_mode, payment_status, currency,
        start_at, end_at, block_start_at, block_end_at,
        service_name, service_duration_min, addons_duration_min,
        service_price_cents, addons_price_cents, subtotal_cents,
        discount_cents, tax_cents, total_cents, amount_paid_cents,
        customer_name, customer_phone, customer_email, customer_notes,
        manage_token, source, request_key, created_by
      ) values (
        v_tenant.id, v_customer_id, v_candidate.id, v_service.id,
        'confirmed', v_tenant.payment_mode, 'not_required', v_tenant.currency,
        p_start_at, v_service_end, v_block_start, v_block_end,
        v_service.name, v_service.duration_min, v_addon_duration,
        v_service.price_cents, v_addon_price, v_subtotal,
        0, v_tax, v_total, 0,
        v_name, v_phone_raw, v_email, v_notes,
        v_token, 'storefront', v_request_key, auth.uid()
      )
      returning id into v_booking_id;

      insert into public.booking_addons (
        booking_id, tenant_id, addon_id, name, duration_min, price_cents
      )
      select v_booking_id, v_tenant.id, a.id, a.name, a.duration_min, a.price_cents
      from public.service_addons a
      where a.tenant_id = v_tenant.id
        and a.service_id = v_service.id
        and a.is_active
        and a.id = any(coalesce(p_addon_ids, '{}'::uuid[]))
      order by a.sort_order, a.id;

      insert into public.booking_events (booking_id, tenant_id, event_type, actor, metadata)
      values (
        v_booking_id,
        v_tenant.id,
        'created',
        case when auth.uid() is null then 'system' else 'customer' end,
        jsonb_build_object('source', 'storefront', 'status', 'confirmed')
      );
    exception
      when exclusion_violation then
        v_booking_id := null;
        continue;
      when unique_violation then
        -- Concurrent retry with the same request key: return the winner.
        if v_request_key is not null then
          select b.id into v_existing_id
          from public.bookings b
          where b.tenant_id = v_tenant.id
            and b.request_key = v_request_key;
          if found then
            return public._booking_public_json(v_existing_id);
          end if;
        end if;
        v_booking_id := null;
        continue;
    end;

    exit;
  end loop;

  if v_booking_id is null then
    raise exception 'SLOT_UNAVAILABLE: that time is no longer available. Pick another time.';
  end if;

  return public._booking_public_json(v_booking_id);
end;
$$;

revoke execute on function public.create_booking(text, uuid, uuid[], uuid, timestamptz, text, text, text, text, text) from public;
grant execute on function public.create_booking(text, uuid, uuid[], uuid, timestamptz, text, text, text, text, text)
  to anon, authenticated;
