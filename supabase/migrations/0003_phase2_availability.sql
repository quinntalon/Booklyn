-- Phase 2: public read-only availability engine.
-- Exposes slot results only; raw closures and time off stay member-only.
-- Bookings are added in Phase 3; until then no existing-booking overlap exists.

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
      c.svc_start - make_interval(mins => v_service.buffer_before_min) as block_start,
      c.svc_end + make_interval(mins => v_service.buffer_after_min) as block_end
    from candidates c
    where c.svc_start >= v_min_start
  )
  select distinct
    b.svc_start as start_at,
    b.staff_id as slot_staff_id,
    b.display_name as slot_staff_name
  from blocks b
  where not exists (
      select 1
      from public.tenant_closures tc
      where tc.tenant_id = v_tenant.id
        and tstzrange(tc.start_at, tc.end_at, '[)')
            && tstzrange(b.block_start, b.block_end, '[)')
    )
    and not exists (
      select 1
      from public.staff_time_off o
      where o.tenant_id = v_tenant.id
        and o.staff_id = b.staff_id
        and tstzrange(o.start_at, o.end_at, '[)')
            && tstzrange(b.block_start, b.block_end, '[)')
    )
  order by start_at, slot_staff_name, slot_staff_id;
end;
$$;

revoke execute on function public.get_available_slots(text, uuid, uuid[], uuid, date, date) from public;
grant execute on function public.get_available_slots(text, uuid, uuid[], uuid, date, date)
  to anon, authenticated;
