-- Phase 3: customer self-service cancellation by manage token.
-- Extends the booking JSON with cancellation metadata and adds an RPC that
-- enforces status, cutoff-window and idempotency rules server-side.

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
    'cancelledAt', b.cancelled_at,
    'cancellationReason', b.cancellation_reason,
    'cancelledBy', b.cancelled_by,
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
-- cancel_booking_by_token: public cancellation using the manage token.
-- Error contract: '<CODE>: <message>' with CODE in
-- INVALID_INPUT, BOOKING_NOT_FOUND, BOOKING_NOT_CANCELLABLE, CANCELLATION_CLOSED.
-- Repeating a cancellation returns the already-cancelled booking.
-- ---------------------------------------------------------------------------

create or replace function public.cancel_booking_by_token(
  p_token text,
  p_reason text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := btrim(coalesce(p_token, ''));
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_booking public.bookings;
  v_tenant public.tenants;
  v_cutoff timestamptz;
begin
  if v_token = '' or char_length(v_token) > 200 then
    raise exception 'INVALID_INPUT: this booking link is not valid';
  end if;

  if v_reason is not null and char_length(v_reason) > 500 then
    raise exception 'INVALID_INPUT: the cancellation reason is too long';
  end if;

  select b.* into v_booking
  from public.bookings b
  where b.manage_token = v_token
  for update;

  if not found then
    raise exception 'BOOKING_NOT_FOUND: we could not find that booking';
  end if;

  if v_booking.status = 'cancelled' then
    return public._booking_public_json(v_booking.id);
  end if;

  if v_booking.status not in ('confirmed', 'pending_payment') then
    raise exception 'BOOKING_NOT_CANCELLABLE: this booking can no longer be cancelled';
  end if;

  if now() >= v_booking.start_at then
    raise exception 'CANCELLATION_CLOSED: this appointment has already started';
  end if;

  select t.* into v_tenant
  from public.tenants t
  where t.id = v_booking.tenant_id;

  v_cutoff := v_booking.start_at - make_interval(hours => v_tenant.cancel_cutoff_hours);
  if now() > v_cutoff then
    raise exception 'CANCELLATION_CLOSED: this appointment is within the cancellation window. Call the business directly.';
  end if;

  update public.bookings
  set status = 'cancelled',
      cancelled_at = now(),
      cancelled_by = 'customer',
      cancellation_reason = v_reason
  where id = v_booking.id;

  insert into public.booking_events (booking_id, tenant_id, event_type, actor, metadata)
  values (
    v_booking.id,
    v_booking.tenant_id,
    'cancelled',
    'customer',
    jsonb_build_object(
      'fromStatus', v_booking.status,
      'toStatus', 'cancelled',
      'reason', v_reason
    )
  );

  return public._booking_public_json(v_booking.id);
end;
$$;

revoke execute on function public.cancel_booking_by_token(text, text) from public;
grant execute on function public.cancel_booking_by_token(text, text) to anon, authenticated;
