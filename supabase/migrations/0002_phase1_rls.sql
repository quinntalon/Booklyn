-- Phase 1: RLS helpers, tenant RPCs, grants and row level security policies.
-- Default deny: every table has RLS enabled; public reads are limited to
-- published tenants and their active public-facing rows.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.is_tenant_member(target_tenant uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.tenant_members m
    where m.tenant_id = target_tenant
      and m.user_id = auth.uid()
  );
$$;

create or replace function public.is_tenant_published(target_tenant uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.tenants t
    where t.id = target_tenant
      and t.status = 'published'
  );
$$;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

-- Creates a draft tenant and makes the caller its owner in one transaction.
create or replace function public.create_tenant(
  p_name text,
  p_slug text,
  p_business_type text default 'other'
) returns public.tenants
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_slug text := lower(btrim(coalesce(p_slug, '')));
  v_tenant public.tenants;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED: sign in to create a business';
  end if;

  if char_length(v_name) < 2 or char_length(v_name) > 80 then
    raise exception 'INVALID_INPUT: business name must be 2 to 80 characters';
  end if;

  if v_slug !~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$' or v_slug like '%--%' then
    raise exception 'SLUG_INVALID: use 3 to 30 lowercase letters, numbers, or single hyphens';
  end if;

  if v_slug in (
    'app', 'api', 'auth', 'login', 'booking', 'ops', 'admin', 'assets',
    'manifest', 'favicon', 'robots', 'sitemap', 'new', 'images', 'media', '_next'
  ) then
    raise exception 'SLUG_RESERVED: that address is reserved';
  end if;

  if exists (select 1 from public.tenants t where t.slug = v_slug) then
    raise exception 'SLUG_TAKEN: that address is already taken';
  end if;

  insert into public.tenants (name, slug, business_type, created_by)
  values (v_name, v_slug, coalesce(nullif(btrim(p_business_type), ''), 'other'), v_uid)
  returning * into v_tenant;

  insert into public.tenant_members (tenant_id, user_id, role)
  values (v_tenant.id, v_uid, 'owner');

  return v_tenant;
end;
$$;

-- Public slug availability check (used by the onboarding wizard).
create or replace function public.slug_available(p_slug text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when lower(btrim(coalesce(p_slug, ''))) !~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$' then false
    when position('--' in p_slug) > 0 then false
    when lower(btrim(p_slug)) in (
      'app', 'api', 'auth', 'login', 'booking', 'ops', 'admin', 'assets',
      'manifest', 'favicon', 'robots', 'sitemap', 'new', 'images', 'media', '_next'
    ) then false
    else not exists (
      select 1 from public.tenants t where t.slug = lower(btrim(p_slug))
    )
  end;
$$;

revoke execute on function public.slug_available(text) from public;
grant execute on function public.slug_available(text) to anon, authenticated;

-- Returns the publish checklist for members; empty for everyone else.
create or replace function public.tenant_publish_checklist(p_tenant_id uuid)
returns table (item text, ok boolean, hint text)
language sql
stable
security definer
set search_path = public
as $$
  select c.item, c.ok, c.hint
  from (
    select 1 as ord, 'storefront'::text as item,
      exists (
        select 1 from public.tenants t
        where t.id = p_tenant_id
          and char_length(btrim(t.name)) >= 2
          and char_length(btrim(t.description)) > 0
      ) as ok,
      'Add a business name and a short description'::text as hint
    union all
    select 2, 'service',
      exists (
        select 1 from public.services s
        where s.tenant_id = p_tenant_id and s.is_active
      ),
      'Add at least one active service'
    union all
    select 3, 'staff',
      exists (
        select 1
        from public.staff st
        join public.staff_services ss on ss.staff_id = st.id and ss.tenant_id = st.tenant_id
        join public.services s on s.id = ss.service_id and s.tenant_id = st.tenant_id and s.is_active
        where st.tenant_id = p_tenant_id and st.is_active
      ),
      'Assign an active team member to an active service'
    union all
    select 4, 'availability',
      exists (
        select 1
        from public.staff_availability a
        join public.staff st on st.id = a.staff_id and st.tenant_id = a.tenant_id
        where a.tenant_id = p_tenant_id and st.is_active
      ),
      'Set weekly working hours for at least one team member'
  ) c
  where public.is_tenant_member(p_tenant_id)
  order by c.ord;
$$;

create or replace function public.publish_tenant(p_tenant_id uuid)
returns public.tenants
language plpgsql
security definer
set search_path = public
as $$
declare
  v_missing text;
  v_tenant public.tenants;
begin
  if auth.uid() is null or not public.is_tenant_member(p_tenant_id) then
    raise exception 'NOT_AUTHORIZED: you do not manage this business';
  end if;

  select string_agg(hint, '; ' order by item)
  into v_missing
  from public.tenant_publish_checklist(p_tenant_id)
  where not ok;

  if v_missing is not null then
    raise exception 'PUBLISH_BLOCKED: %', v_missing;
  end if;

  update public.tenants
  set status = 'published', published_at = coalesce(published_at, now())
  where id = p_tenant_id
  returning * into v_tenant;

  return v_tenant;
end;
$$;

create or replace function public.unpublish_tenant(p_tenant_id uuid)
returns public.tenants
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant public.tenants;
begin
  if auth.uid() is null or not public.is_tenant_member(p_tenant_id) then
    raise exception 'NOT_AUTHORIZED: you do not manage this business';
  end if;

  update public.tenants
  set status = 'draft', published_at = null
  where id = p_tenant_id
  returning * into v_tenant;

  return v_tenant;
end;
$$;

revoke execute on function public.create_tenant(text, text, text) from public, anon;
revoke execute on function public.tenant_publish_checklist(uuid) from public, anon;
revoke execute on function public.publish_tenant(uuid) from public, anon;
revoke execute on function public.unpublish_tenant(uuid) from public, anon;
grant execute on function public.create_tenant(text, text, text) to authenticated;
grant execute on function public.tenant_publish_checklist(uuid) to authenticated;
grant execute on function public.publish_tenant(uuid) to authenticated;
grant execute on function public.unpublish_tenant(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Grants (RLS still applies; column grants keep status/publish RPC-only)
-- ---------------------------------------------------------------------------

grant usage on schema public to anon, authenticated;

grant select on public.profiles to authenticated;
grant update (full_name, avatar_url) on public.profiles to authenticated;

grant select on public.tenants to anon, authenticated;
grant update (
  slug, name, business_type, description, phone, email, address_line, city,
  country, timezone, currency, logo_url, cover_url, accent_color, default_theme,
  slot_interval_min, min_notice_min, max_advance_days, cancel_cutoff_hours,
  reschedule_cutoff_hours, allow_staff_selection, require_email,
  payment_mode, deposit_type, deposit_value, tax_rate_bps
) on public.tenants to authenticated;

grant select on public.tenant_members to authenticated;

grant select on
  public.tenant_media,
  public.service_categories,
  public.services,
  public.service_addons,
  public.staff,
  public.staff_services,
  public.staff_availability,
  public.staff_time_off,
  public.tenant_closures
to anon, authenticated;

grant insert, update, delete on
  public.tenant_media,
  public.service_categories,
  public.services,
  public.service_addons,
  public.staff,
  public.staff_services,
  public.staff_availability,
  public.staff_time_off,
  public.tenant_closures
to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.tenants enable row level security;
alter table public.tenant_members enable row level security;
alter table public.tenant_media enable row level security;
alter table public.service_categories enable row level security;
alter table public.services enable row level security;
alter table public.service_addons enable row level security;
alter table public.staff enable row level security;
alter table public.staff_services enable row level security;
alter table public.staff_availability enable row level security;
alter table public.staff_time_off enable row level security;
alter table public.tenant_closures enable row level security;

-- profiles: own row only
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = auth.uid());

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- tenants: published pages are public; members see and edit their own
create policy tenants_select_public on public.tenants
  for select to anon, authenticated
  using (status = 'published');

create policy tenants_select_member on public.tenants
  for select to authenticated
  using (public.is_tenant_member(id));

create policy tenants_update_member on public.tenants
  for update to authenticated
  using (public.is_tenant_member(id))
  with check (public.is_tenant_member(id));

-- tenant_members: users see their own memberships and their teammates
create policy tenant_members_select on public.tenant_members
  for select to authenticated
  using (user_id = auth.uid() or public.is_tenant_member(tenant_id));

-- tenant_media
create policy tenant_media_select_public on public.tenant_media
  for select to anon, authenticated
  using (public.is_tenant_published(tenant_id));

create policy tenant_media_member_all on public.tenant_media
  for all to authenticated
  using (public.is_tenant_member(tenant_id))
  with check (public.is_tenant_member(tenant_id));

-- service_categories
create policy service_categories_select_public on public.service_categories
  for select to anon, authenticated
  using (is_active and public.is_tenant_published(tenant_id));

create policy service_categories_member_all on public.service_categories
  for all to authenticated
  using (public.is_tenant_member(tenant_id))
  with check (public.is_tenant_member(tenant_id));

-- services
create policy services_select_public on public.services
  for select to anon, authenticated
  using (is_active and public.is_tenant_published(tenant_id));

create policy services_member_all on public.services
  for all to authenticated
  using (public.is_tenant_member(tenant_id))
  with check (public.is_tenant_member(tenant_id));

-- service_addons
create policy service_addons_select_public on public.service_addons
  for select to anon, authenticated
  using (is_active and public.is_tenant_published(tenant_id));

create policy service_addons_member_all on public.service_addons
  for all to authenticated
  using (public.is_tenant_member(tenant_id))
  with check (public.is_tenant_member(tenant_id));

-- staff
create policy staff_select_public on public.staff
  for select to anon, authenticated
  using (is_active and public.is_tenant_published(tenant_id));

create policy staff_member_all on public.staff
  for all to authenticated
  using (public.is_tenant_member(tenant_id))
  with check (public.is_tenant_member(tenant_id));

-- staff_services
create policy staff_services_select_public on public.staff_services
  for select to anon, authenticated
  using (public.is_tenant_published(tenant_id));

create policy staff_services_member_all on public.staff_services
  for all to authenticated
  using (public.is_tenant_member(tenant_id))
  with check (public.is_tenant_member(tenant_id));

-- staff_availability: weekly hours of active staff are public for published
-- tenants (needed to show opening hours); edits are member-only.
create policy staff_availability_select_public on public.staff_availability
  for select to anon, authenticated
  using (public.is_tenant_published(tenant_id));

create policy staff_availability_member_all on public.staff_availability
  for all to authenticated
  using (public.is_tenant_member(tenant_id))
  with check (public.is_tenant_member(tenant_id));

-- staff_time_off: never public
create policy staff_time_off_member_all on public.staff_time_off
  for all to authenticated
  using (public.is_tenant_member(tenant_id))
  with check (public.is_tenant_member(tenant_id));

-- tenant_closures: never public (slot engine exposes results, not raw rows)
create policy tenant_closures_member_all on public.tenant_closures
  for all to authenticated
  using (public.is_tenant_member(tenant_id))
  with check (public.is_tenant_member(tenant_id));
