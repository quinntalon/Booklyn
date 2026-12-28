-- Phase 3 (admin): manual booking creation, reschedule and status outcomes.
-- All functions are security-definer and restricted to authenticated tenant
-- members. Error contract: '<CODE>: <message>' with CODE in
-- NOT_AUTHENTICATED, FORBIDDEN, NOT_FOUND, TENANT_UNAVAILABLE,
-- SERVICE_UNAVAILABLE, STAFF_UNAVAILABLE, SLOT_UNAVAILABLE, INVALID_INPUT.

-- ---------------------------------------------------------------------------
-- Membership guard shared by the admin RPCs (not callable by clients).
-- ---------------------------------------------------------------------------

create or replace function public._require_tenant_member(p_tenant_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED: sign in to manage bookings';
  end if;

  if p_tenant_id is null or not public.is_tenant_member(p_tenant_id) then
    raise exception 'FORBIDDEN: you do not have access to this business';
  end if;
end;
$$;

revoke execute on function public._require_tenant_member(uuid) from public;

-- ---------------------------------------------------------------------------
-- create_booking_as_admin: manual booking from the admin calendar.
-- Admins bypass the public booking window / min-notice / staff-selection
-- / email-required rules, but the slot itself still has to exist in the
-- team member's schedule and must not overlap closures, time off or other
-- active bookings.
-- ---------------------------------------------------------------------------

create or replace function public.create_booking_as_admin(
  p_tenant_slug text,
  p_service_id uuid,
  p_addon_ids uuid[],
  p_staff_id uuid,
  p_start_at timestamptz,
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text default null,
  p_customer_notes text default '',
  p_internal_notes text default '',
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
  v_internal_notes text := btrim(coalesce(p_internal_notes, ''));
  v_request_key text := nullif(btrim(coalesce(p_request_key, '')), '');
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
  -- 1. Tenant lookup and membership.
  select t.* into v_tenant
  from public.tenants t
  where t.slug = lower(btrim(coalesce(p_tenant_slug, '')));

  if not found then
    raise exception 'TENANT_UNAVAILABLE: this business was not found';
  end if;

  perform public._require_tenant_member(v_tenant.id);

  if v_tenant.status = 'suspended' then
    raise exception 'TENANT_UNAVAILABLE: this business is currently unavailable';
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
    raise exception 'INVALID_INPUT: enter the customer''s name';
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

  if char_length(v_notes) > 1000 then
    raise exception 'INVALID_INPUT: notes are too long';
  end if;

  if char_length(v_internal_notes) > 1000 then
    raise exception 'INVALID_INPUT: internal notes are too long';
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

  if p_start_at < date_trunc('minute', now()) then
    raise exception 'SLOT_UNAVAILABLE: that time has already passed. Pick another time.';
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

  -- 5. Explicit staff must be active and assigned to the service.
  if p_staff_id is not null then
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

  -- 6. Local start and slot grid alignment.
  v_local_day := (p_start_at at time zone v_tenant.timezone)::date;
  v_local_minute := (
    extract(hour from (p_start_at at time zone v_tenant.timezone)) * 60
    + extract(minute from (p_start_at at time zone v_tenant.timezone))
  )::int;

  if v_local_minute % v_tenant.slot_interval_min <> 0 then
    raise exception 'SLOT_UNAVAILABLE: that time is not on a bookable slot';
  end if;

  -- 7. Block window (service + add-ons + buffers) and tenant closures.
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

  -- 9. Resolve the tenant customer by phone, then email, then insert.
  select c.id into v_customer_id
  from public.customers c
  where c.tenant_id = v_tenant.id
    and c.phone = v_phone;

  if v_customer_id is null and v_email is not null then
    select c.id into v_customer_id
    from public.customers c
    where c.tenant_id = v_tenant.id
      and lower(c.email) = v_email
    order by c.created_at asc
    limit 1;
  end if;

  if v_customer_id is not null then
    update public.customers
    set name = v_name,
        phone = v_phone,
        email = coalesce(v_email, email),
        updated_at = now()
    where id = v_customer_id;
  else
    insert into public.customers (tenant_id, name, phone, email)
    values (v_tenant.id, v_name, v_phone, v_email)
    on conflict (tenant_id, phone) do update
      set name = excluded.name,
          email = coalesce(excluded.email, public.customers.email),
          updated_at = now()
    returning id into v_customer_id;
  end if;

  -- 10. Pick a free eligible staff member (deterministic order). The advisory
  --     lock is keyed on (staff, local day); the exclusion constraint is the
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
    if not exists (
      select 1
      from public.staff_availability sa
      where sa.tenant_id = v_tenant.id
        and sa.staff_id = v_candidate.id
        and sa.day_of_week = extract(dow from v_local_day)::int
        and (extract(epoch from sa.start_time) / 60)::int <= v_local_minute
        and v_local_minute + v_duration <= (extract(epoch from sa.end_time) / 60)::int
    ) then
      if p_staff_id is not null then
        raise exception 'SLOT_UNAVAILABLE: that time is outside working hours';
      end if;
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
      if p_staff_id is not null then
        raise exception 'SLOT_UNAVAILABLE: this team member is unavailable at that time. Pick another time.';
      end if;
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
      if p_staff_id is not null then
        raise exception 'SLOT_UNAVAILABLE: that time is no longer available. Pick another time.';
      end if;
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
        internal_notes, manage_token, source, request_key, created_by
      ) values (
        v_tenant.id, v_customer_id, v_candidate.id, v_service.id,
        'confirmed', v_tenant.payment_mode, 'not_required', v_tenant.currency,
        p_start_at, v_service_end, v_block_start, v_block_end,
        v_service.name, v_service.duration_min, v_addon_duration,
        v_service.price_cents, v_addon_price, v_subtotal,
        0, v_tax, v_total, 0,
        v_name, v_phone_raw, v_email, v_notes,
        v_internal_notes, v_token, 'admin', v_request_key, auth.uid()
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
        'business',
        jsonb_build_object('source', 'admin', 'status', 'confirmed')
      );
    exception
      when exclusion_violation then
        if p_staff_id is not null then
          raise exception 'SLOT_UNAVAILABLE: that time is no longer available. Pick another time.';
        end if;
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

revoke execute on function public.create_booking_as_admin(
  text, uuid, uuid[], uuid, timestamptz, text, text, text, text, text, text
) from public;
grant execute on function public.create_booking_as_admin(
  text, uuid, uuid[], uuid, timestamptz, text, text, text, text, text, text
) to authenticated;

-- ---------------------------------------------------------------------------
-- reschedule_booking_as_admin: moves an active booking in place. Keeps the
-- snapshotted duration/prices and logs a rescheduled event.
-- ---------------------------------------------------------------------------

create or replace function public.reschedule_booking_as_admin(
  p_booking_id uuid,
  p_start_at timestamptz,
  p_staff_id uuid default null,
  p_reason text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.bookings;
  v_tenant public.tenants;
  v_staff public.staff;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_staff_id uuid;
  v_duration int;
  v_buffer_before int := 0;
  v_buffer_after int := 0;
  v_service_end timestamptz;
  v_block_start timestamptz;
  v_block_end timestamptz;
  v_local_day date;
  v_local_minute int;
begin
  select b.* into v_booking
  from public.bookings b
  where b.id = p_booking_id;

  if not found then
    raise exception 'NOT_FOUND: that booking no longer exists';
  end if;

  perform public._require_tenant_member(v_booking.tenant_id);

  select t.* into v_tenant
  from public.tenants t
  where t.id = v_booking.tenant_id;

  if v_tenant.status = 'suspended' then
    raise exception 'TENANT_UNAVAILABLE: this business is currently unavailable';
  end if;

  if v_booking.status not in ('confirmed', 'pending_payment') then
    raise exception 'INVALID_INPUT: only active bookings can be rescheduled';
  end if;

  if v_reason is not null and char_length(v_reason) > 300 then
    raise exception 'INVALID_INPUT: the reason is too long';
  end if;

  if p_start_at is null then
    raise exception 'INVALID_INPUT: choose a time for this booking';
  end if;

  if date_trunc('minute', p_start_at) <> p_start_at then
    raise exception 'INVALID_INPUT: choose a valid start time';
  end if;

  if p_start_at < date_trunc('minute', now()) then
    raise exception 'SLOT_UNAVAILABLE: that time has already passed. Pick another time.';
  end if;

  v_staff_id := coalesce(p_staff_id, v_booking.staff_id);

  select st.* into v_staff
  from public.staff st
  join public.staff_services ss
    on ss.staff_id = st.id
   and ss.tenant_id = st.tenant_id
   and ss.service_id = v_booking.service_id
  where st.id = v_staff_id
    and st.tenant_id = v_booking.tenant_id
    and st.is_active;

  if not found then
    raise exception 'STAFF_UNAVAILABLE: this team member is not available for the selected service';
  end if;

  -- No-op when the booking already sits at the requested staff/time.
  if v_staff_id = v_booking.staff_id and p_start_at = v_booking.start_at then
    return jsonb_build_object(
      'id', v_booking.id,
      'status', v_booking.status,
      'startAt', v_booking.start_at,
      'endAt', v_booking.end_at,
      'staffId', v_booking.staff_id,
      'staffName', v_staff.display_name
    );
  end if;

  select s.buffer_before_min, s.buffer_after_min
  into v_buffer_before, v_buffer_after
  from public.services s
  where s.id = v_booking.service_id
    and s.tenant_id = v_booking.tenant_id;
  v_buffer_before := coalesce(v_buffer_before, 0);
  v_buffer_after := coalesce(v_buffer_after, 0);

  v_duration := v_booking.service_duration_min + v_booking.addons_duration_min;
  v_service_end := p_start_at + make_interval(mins => v_duration);
  v_block_start := p_start_at - make_interval(mins => v_buffer_before);
  v_block_end := v_service_end + make_interval(mins => v_buffer_after);

  v_local_day := (p_start_at at time zone v_tenant.timezone)::date;
  v_local_minute := (
    extract(hour from (p_start_at at time zone v_tenant.timezone)) * 60
    + extract(minute from (p_start_at at time zone v_tenant.timezone))
  )::int;

  if v_local_minute % v_tenant.slot_interval_min <> 0 then
    raise exception 'SLOT_UNAVAILABLE: that time is not on a bookable slot';
  end if;

  if not exists (
    select 1
    from public.staff_availability sa
    where sa.tenant_id = v_tenant.id
      and sa.staff_id = v_staff.id
      and sa.day_of_week = extract(dow from v_local_day)::int
      and (extract(epoch from sa.start_time) / 60)::int <= v_local_minute
      and v_local_minute + v_duration <= (extract(epoch from sa.end_time) / 60)::int
  ) then
    raise exception 'SLOT_UNAVAILABLE: that time is outside working hours';
  end if;

  if exists (
    select 1
    from public.tenant_closures tc
    where tc.tenant_id = v_tenant.id
      and tstzrange(tc.start_at, tc.end_at, '[)')
          && tstzrange(v_block_start, v_block_end, '[)')
  ) then
    raise exception 'SLOT_UNAVAILABLE: that time is no longer available. Pick another time.';
  end if;

  if exists (
    select 1
    from public.staff_time_off o
    where o.tenant_id = v_tenant.id
      and o.staff_id = v_staff.id
      and tstzrange(o.start_at, o.end_at, '[)')
          && tstzrange(v_block_start, v_block_end, '[)')
  ) then
    raise exception 'SLOT_UNAVAILABLE: this team member is unavailable at that time. Pick another time.';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(v_staff.id::text || ':' || v_local_day::text, 0)
  );

  if exists (
    select 1
    from public.bookings bk
    where bk.tenant_id = v_tenant.id
      and bk.staff_id = v_staff.id
      and bk.id <> v_booking.id
      and bk.status in ('confirmed', 'pending_payment')
      and tstzrange(bk.block_start_at, bk.block_end_at, '[)')
          && tstzrange(v_block_start, v_block_end, '[)')
  ) then
    raise exception 'SLOT_UNAVAILABLE: that time is no longer available. Pick another time.';
  end if;

  begin
    update public.bookings
    set staff_id = v_staff.id,
        start_at = p_start_at,
        end_at = v_service_end,
        block_start_at = v_block_start,
        block_end_at = v_block_end
    where id = v_booking.id;
  exception
    when exclusion_violation then
      raise exception 'SLOT_UNAVAILABLE: that time is no longer available. Pick another time.';
  end;

  insert into public.booking_events (booking_id, tenant_id, event_type, actor, metadata)
  values (
    v_booking.id,
    v_booking.tenant_id,
    'rescheduled',
    'business',
    jsonb_build_object(
      'fromStartAt', v_booking.start_at,
      'toStartAt', p_start_at,
      'fromStaffId', v_booking.staff_id,
      'toStaffId', v_staff.id,
      'reason', v_reason
    )
  );

  return jsonb_build_object(
    'id', v_booking.id,
    'status', v_booking.status,
    'startAt', p_start_at,
    'endAt', v_service_end,
    'staffId', v_staff.id,
    'staffName', v_staff.display_name
  );
end;
$$;

revoke execute on function public.reschedule_booking_as_admin(uuid, timestamptz, uuid, text) from public;
grant execute on function public.reschedule_booking_as_admin(uuid, timestamptz, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- set_booking_outcome: cancel, complete, mark no-show or confirm a pending
-- booking. Cancellation preserves the row and releases the slot.
-- ---------------------------------------------------------------------------

create or replace function public.set_booking_outcome(
  p_booking_id uuid,
  p_status text,
  p_reason text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.bookings;
  v_status text := lower(btrim(coalesce(p_status, '')));
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  select b.* into v_booking
  from public.bookings b
  where b.id = p_booking_id;

  if not found then
    raise exception 'NOT_FOUND: that booking no longer exists';
  end if;

  perform public._require_tenant_member(v_booking.tenant_id);

  if v_status not in ('confirmed', 'cancelled', 'completed', 'no_show') then
    raise exception 'INVALID_INPUT: invalid booking status';
  end if;

  if v_reason is not null and char_length(v_reason) > 300 then
    raise exception 'INVALID_INPUT: the reason is too long';
  end if;

  if v_status = v_booking.status::text then
    return jsonb_build_object(
      'id', v_booking.id,
      'status', v_booking.status,
      'startAt', v_booking.start_at,
      'endAt', v_booking.end_at,
      'staffId', v_booking.staff_id
    );
  end if;

  if v_status = 'cancelled' then
    if v_booking.status not in ('confirmed', 'pending_payment') then
      raise exception 'INVALID_INPUT: this booking can no longer be cancelled';
    end if;
    update public.bookings
    set status = 'cancelled',
        cancelled_at = now(),
        cancelled_by = 'business',
        cancellation_reason = v_reason
    where id = v_booking.id;
  elsif v_status = 'completed' then
    if v_booking.status <> 'confirmed' then
      raise exception 'INVALID_INPUT: only confirmed bookings can be completed';
    end if;
    update public.bookings
    set status = 'completed'
    where id = v_booking.id;
  elsif v_status = 'no_show' then
    if v_booking.status <> 'confirmed' then
      raise exception 'INVALID_INPUT: only confirmed bookings can be marked as no-show';
    end if;
    update public.bookings
    set status = 'no_show'
    where id = v_booking.id;
  else
    if v_booking.status <> 'pending_payment' then
      raise exception 'INVALID_INPUT: this booking cannot be set back to confirmed';
    end if;
    update public.bookings
    set status = 'confirmed'
    where id = v_booking.id;
  end if;

  insert into public.booking_events (booking_id, tenant_id, event_type, actor, metadata)
  values (
    v_booking.id,
    v_booking.tenant_id,
    v_status,
    'business',
    jsonb_build_object(
      'fromStatus', v_booking.status,
      'toStatus', v_status,
      'reason', v_reason
    )
  );

  return jsonb_build_object(
    'id', v_booking.id,
    'status', v_status,
    'startAt', v_booking.start_at,
    'endAt', v_booking.end_at,
    'staffId', v_booking.staff_id
  );
end;
$$;

revoke execute on function public.set_booking_outcome(uuid, text, text) from public;
grant execute on function public.set_booking_outcome(uuid, text, text) to authenticated;
