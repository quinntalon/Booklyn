-- WhatsApp booking reminders: per-booking consent, a durable outbound
-- reminder queue (24h + 2h before start), and triggers so reschedules and
-- cancellations keep pending reminders in sync everywhere.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.booking_reminder_consents (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  booking_id uuid not null references public.bookings (id) on delete cascade,
  whatsapp_number text not null check (whatsapp_number ~ '^[+][1-9][0-9]{7,14}$'),
  status text not null default 'granted' check (status in ('granted', 'revoked')),
  source text not null default 'confirmation_page',
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (booking_id)
);

create index booking_reminder_consents_tenant_idx
  on public.booking_reminder_consents (tenant_id);

create trigger booking_reminder_consents_set_updated_at
before update on public.booking_reminder_consents
for each row execute function public.set_updated_at();

create table public.booking_reminders (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  booking_id uuid not null references public.bookings (id) on delete cascade,
  hours_before int not null check (hours_before in (24, 2)),
  scheduled_for timestamptz not null,
  status text not null default 'pending' check (
    status in ('pending', 'processing', 'sent', 'failed', 'skipped', 'cancelled')
  ),
  attempts int not null default 0 check (attempts >= 0),
  max_attempts int not null default 3 check (max_attempts between 1 and 10),
  next_attempt_at timestamptz,
  locked_at timestamptz,
  provider_message_id text,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (booking_id, hours_before)
);

create index booking_reminders_due_idx
  on public.booking_reminders (status, scheduled_for);
create index booking_reminders_booking_idx
  on public.booking_reminders (booking_id);
create index booking_reminders_tenant_idx
  on public.booking_reminders (tenant_id);

create trigger booking_reminders_set_updated_at
before update on public.booking_reminders
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- RLS: tenant members can inspect consent + reminder history, writes go
-- through security-definer RPCs and the server-side worker only.
-- ---------------------------------------------------------------------------

alter table public.booking_reminder_consents enable row level security;
alter table public.booking_reminders enable row level security;

revoke all on public.booking_reminder_consents from anon, authenticated;
revoke all on public.booking_reminders from anon, authenticated;

grant select on public.booking_reminder_consents to authenticated;
grant select on public.booking_reminders to authenticated;

create policy booking_reminder_consents_member_select
  on public.booking_reminder_consents
  for select to authenticated
  using (public.is_tenant_member(tenant_id));

create policy booking_reminders_member_select
  on public.booking_reminders
  for select to authenticated
  using (public.is_tenant_member(tenant_id));

-- ---------------------------------------------------------------------------
-- Keep the queue in sync with booking lifecycle changes.
-- ---------------------------------------------------------------------------

create or replace function public.bookings_sync_reminders()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status is distinct from old.status
     and new.status in ('cancelled', 'completed', 'no_show', 'expired') then
    update public.booking_reminders
    set status = 'cancelled',
        next_attempt_at = null,
        locked_at = null,
        updated_at = now()
    where booking_id = new.id
      and status in ('pending', 'processing', 'failed', 'skipped');
  end if;

  if new.start_at is distinct from old.start_at
     and new.status in ('confirmed', 'pending_payment') then
    update public.booking_reminders r
    set scheduled_for = new.start_at - make_interval(hours => r.hours_before),
        status = case
          when new.start_at - make_interval(hours => r.hours_before) <= now()
            then 'skipped'
          else 'pending'
        end,
        attempts = 0,
        next_attempt_at = null,
        locked_at = null,
        provider_message_id = null,
        last_error = null,
        sent_at = null,
        updated_at = now()
    where r.booking_id = new.id
      and r.status in ('pending', 'failed', 'skipped')
      and exists (
        select 1
        from public.booking_reminder_consents c
        where c.booking_id = new.id
          and c.status = 'granted'
      );
  end if;

  return new;
end;
$$;

revoke execute on function public.bookings_sync_reminders() from public;

create trigger bookings_sync_reminders
after update of start_at, status on public.bookings
for each row execute function public.bookings_sync_reminders();

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public._normalize_whatsapp_number(p_raw text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v text := regexp_replace(btrim(coalesce(p_raw, '')), '[[:space:]().-]', '', 'g');
begin
  if left(v, 2) = '00' then
    v := '+' || substr(v, 3);
  end if;
  if v ~ '^[+][1-9][0-9]{7,14}$' then
    return v;
  end if;
  return null;
end;
$$;

revoke execute on function public._normalize_whatsapp_number(text) from public;

create or replace function public._booking_reminder_state_json(p_booking_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'granted', coalesce(c.status = 'granted', false),
    'whatsappNumber',
      case when c.status = 'granted' then c.whatsapp_number else null end,
    'grantedAt', c.granted_at,
    'reminders', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'hoursBefore', r.hours_before,
          'scheduledFor', r.scheduled_for,
          'status', r.status,
          'sentAt', r.sent_at
        ) order by r.hours_before desc
      )
      from public.booking_reminders r
      where r.booking_id = b.id
    ), '[]'::jsonb)
  )
  from public.bookings b
  left join public.booking_reminder_consents c on c.booking_id = b.id
  where b.id = p_booking_id;
$$;

revoke execute on function public._booking_reminder_state_json(uuid) from public;

-- ---------------------------------------------------------------------------
-- get_booking_reminder_state: public read using the manage token, so the
-- confirmation screen can restore consent state after a reload.
-- ---------------------------------------------------------------------------

create or replace function public.get_booking_reminder_state(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_token text := btrim(coalesce(p_token, ''));
  v_booking_id uuid;
begin
  if v_token = '' or char_length(v_token) > 200 then
    raise exception 'INVALID_INPUT: this booking link is not valid';
  end if;

  select b.id into v_booking_id
  from public.bookings b
  where b.manage_token = v_token;

  if not found then
    raise exception 'BOOKING_NOT_FOUND: we could not find that booking';
  end if;

  return public._booking_reminder_state_json(v_booking_id);
end;
$$;

revoke execute on function public.get_booking_reminder_state(text) from public;
grant execute on function public.get_booking_reminder_state(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- set_booking_reminder_consent: records explicit opt-in against the booking,
-- schedules the 24h and 2h reminders, skips windows already in the past and
-- never duplicates a reminder row or a sent reminder.
-- Error contract: '<CODE>: <message>' with CODE in INVALID_INPUT,
-- BOOKING_NOT_FOUND, BOOKING_NOT_ACTIVE, TENANT_UNAVAILABLE.
-- ---------------------------------------------------------------------------

create or replace function public.set_booking_reminder_consent(
  p_token text,
  p_phone text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := btrim(coalesce(p_token, ''));
  v_phone text;
  v_booking public.bookings;
  v_tenant public.tenants;
  v_hours int;
  v_scheduled timestamptz;
begin
  if v_token = '' or char_length(v_token) > 200 then
    raise exception 'INVALID_INPUT: this booking link is not valid';
  end if;

  select b.* into v_booking
  from public.bookings b
  where b.manage_token = v_token
  for update;

  if not found then
    raise exception 'BOOKING_NOT_FOUND: we could not find that booking';
  end if;

  select t.* into v_tenant
  from public.tenants t
  where t.id = v_booking.tenant_id;

  if v_tenant.status = 'suspended' then
    raise exception 'TENANT_UNAVAILABLE: this business is currently unavailable';
  end if;

  if v_booking.status not in ('confirmed', 'pending_payment') then
    raise exception 'BOOKING_NOT_ACTIVE: this booking is no longer active';
  end if;

  if v_booking.start_at <= now() then
    raise exception 'BOOKING_NOT_ACTIVE: this appointment has already started';
  end if;

  v_phone := public._normalize_whatsapp_number(p_phone);
  if v_phone is null then
    raise exception 'INVALID_INPUT: enter a WhatsApp number with a country code, like +233241234567';
  end if;

  insert into public.booking_reminder_consents (
    tenant_id, booking_id, whatsapp_number, status, source, granted_at, revoked_at
  ) values (
    v_booking.tenant_id, v_booking.id, v_phone, 'granted', 'confirmation_page', now(), null
  )
  on conflict (booking_id) do update
    set whatsapp_number = excluded.whatsapp_number,
        status = 'granted',
        source = 'confirmation_page',
        granted_at = case
          when public.booking_reminder_consents.status = 'granted'
            then public.booking_reminder_consents.granted_at
          else now()
        end,
        revoked_at = null;

  foreach v_hours in array array[24, 2] loop
    v_scheduled := v_booking.start_at - make_interval(hours => v_hours);

    insert into public.booking_reminders (
      tenant_id, booking_id, hours_before, scheduled_for, status
    ) values (
      v_booking.tenant_id,
      v_booking.id,
      v_hours,
      v_scheduled,
      case when v_scheduled <= now() then 'skipped' else 'pending' end
    )
    on conflict (booking_id, hours_before) do update
      set scheduled_for = excluded.scheduled_for,
          status = excluded.status,
          attempts = 0,
          next_attempt_at = null,
          locked_at = null,
          provider_message_id = null,
          last_error = null,
          sent_at = null,
          updated_at = now()
      where public.booking_reminders.status not in ('sent', 'processing');
  end loop;

  insert into public.booking_events (booking_id, tenant_id, event_type, actor, metadata)
  values (
    v_booking.id,
    v_booking.tenant_id,
    'reminder_consent_granted',
    'customer',
    jsonb_build_object('channel', 'whatsapp', 'whatsappNumber', v_phone)
  );

  return public._booking_reminder_state_json(v_booking.id);
end;
$$;

revoke execute on function public.set_booking_reminder_consent(text, text) from public;
grant execute on function public.set_booking_reminder_consent(text, text) to anon, authenticated;
