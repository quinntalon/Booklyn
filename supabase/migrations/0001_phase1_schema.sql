-- Phase 1: tenancy, storefront media, catalog, team and availability.
-- Written for Supabase Postgres (references auth.users, auth.uid(), anon/authenticated roles).

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profiles (one per auth user, created by trigger)
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  avatar_url text,
  platform_role text check (platform_role in ('ops')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Tenants
-- ---------------------------------------------------------------------------

create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  slug text not null unique,
  business_type text not null default 'other' check (business_type in (
    'barber', 'salon', 'spa', 'dental', 'nails', 'massage', 'tattoo', 'clinic', 'other'
  )),
  description text not null default '',
  phone text not null default '',
  email text not null default '',
  address_line text not null default '',
  city text not null default '',
  country text not null default '',
  timezone text not null default 'America/New_York',
  currency text not null default 'USD' check (char_length(currency) = 3),
  logo_url text,
  cover_url text,
  accent_color text not null default '#E5483F' check (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  default_theme text not null default 'system' check (default_theme in ('system', 'light', 'dark')),
  status text not null default 'draft' check (status in ('draft', 'published', 'suspended')),

  -- Booking rules (enforced by the Phase 3 booking engine)
  slot_interval_min int not null default 15 check (slot_interval_min between 5 and 120),
  min_notice_min int not null default 60 check (min_notice_min between 0 and 10080),
  max_advance_days int not null default 60 check (max_advance_days between 1 and 365),
  cancel_cutoff_hours int not null default 24 check (cancel_cutoff_hours between 0 and 720),
  reschedule_cutoff_hours int not null default 24 check (reschedule_cutoff_hours between 0 and 720),
  allow_staff_selection boolean not null default true,
  require_email boolean not null default false,

  -- Payment configuration (stored now, hidden while payment_mode = 'none')
  payment_mode text not null default 'none' check (payment_mode in ('none', 'deposit', 'full')),
  deposit_type text not null default 'fixed' check (deposit_type in ('fixed', 'percent')),
  deposit_value int not null default 0 check (deposit_value >= 0),
  tax_rate_bps int not null default 0 check (tax_rate_bps between 0 and 10000),

  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,

  constraint tenants_slug_format check (
    slug ~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$' and slug not like '%--%'
  ),
  constraint tenants_slug_reserved check (slug not in (
    'app', 'api', 'auth', 'login', 'booking', 'ops', 'admin', 'assets',
    'manifest', 'favicon', 'robots', 'sitemap', 'new', 'images', 'media', '_next'
  ))
);

create trigger tenants_set_updated_at
before update on public.tenants
for each row execute function public.set_updated_at();

create table public.tenant_members (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'owner' check (role in ('owner', 'admin')),
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);

create index tenant_members_user_idx on public.tenant_members (user_id);

create table public.tenant_media (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  url text not null,
  caption text not null default '',
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create index tenant_media_tenant_idx on public.tenant_media (tenant_id, sort_order);

-- ---------------------------------------------------------------------------
-- Catalog
-- ---------------------------------------------------------------------------

create table public.service_categories (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, tenant_id)
);

create index service_categories_tenant_idx on public.service_categories (tenant_id, sort_order);

create trigger service_categories_set_updated_at
before update on public.service_categories
for each row execute function public.set_updated_at();

create table public.services (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  category_id uuid,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  description text not null default '',
  duration_min int not null check (duration_min between 1 and 1440),
  buffer_before_min int not null default 0 check (buffer_before_min between 0 and 240),
  buffer_after_min int not null default 0 check (buffer_after_min between 0 and 240),
  price_cents int not null default 0 check (price_cents between 0 and 100000000),
  image_url text,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, tenant_id),
  constraint services_category_fk foreign key (category_id, tenant_id)
    references public.service_categories (id, tenant_id) on delete set null (category_id)
);

create index services_tenant_idx on public.services (tenant_id, sort_order);

create trigger services_set_updated_at
before update on public.services
for each row execute function public.set_updated_at();

create table public.service_addons (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  service_id uuid not null,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  duration_min int not null default 0 check (duration_min between 0 and 480),
  price_cents int not null default 0 check (price_cents between 0 and 100000000),
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint service_addons_service_fk foreign key (service_id, tenant_id)
    references public.services (id, tenant_id) on delete cascade
);

create index service_addons_service_idx on public.service_addons (service_id, sort_order);

create trigger service_addons_set_updated_at
before update on public.service_addons
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Team and availability
-- ---------------------------------------------------------------------------

create table public.staff (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  title text not null default '',
  bio text not null default '',
  avatar_url text,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, tenant_id)
);

create index staff_tenant_idx on public.staff (tenant_id, sort_order);

create trigger staff_set_updated_at
before update on public.staff
for each row execute function public.set_updated_at();

create table public.staff_services (
  staff_id uuid not null,
  service_id uuid not null,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (staff_id, service_id),
  constraint staff_services_staff_fk foreign key (staff_id, tenant_id)
    references public.staff (id, tenant_id) on delete cascade,
  constraint staff_services_service_fk foreign key (service_id, tenant_id)
    references public.services (id, tenant_id) on delete cascade
);

create index staff_services_service_idx on public.staff_services (service_id);

create table public.staff_availability (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  staff_id uuid not null,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  start_time time not null,
  end_time time not null,
  created_at timestamptz not null default now(),
  check (end_time > start_time),
  constraint staff_availability_staff_fk foreign key (staff_id, tenant_id)
    references public.staff (id, tenant_id) on delete cascade
);

create index staff_availability_staff_idx on public.staff_availability (staff_id, day_of_week);

create table public.staff_time_off (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  staff_id uuid not null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  reason text,
  created_at timestamptz not null default now(),
  check (end_at > start_at),
  constraint staff_time_off_staff_fk foreign key (staff_id, tenant_id)
    references public.staff (id, tenant_id) on delete cascade
);

create index staff_time_off_staff_idx on public.staff_time_off (staff_id, start_at);

create table public.tenant_closures (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  start_at timestamptz not null,
  end_at timestamptz not null,
  reason text,
  created_at timestamptz not null default now(),
  check (end_at > start_at)
);

create index tenant_closures_tenant_idx on public.tenant_closures (tenant_id, start_at);
