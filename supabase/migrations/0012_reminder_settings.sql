-- Per-business reminder delivery settings. The platform env vars remain the
-- fallback; a row here overrides the provider (and Arkesel credentials) for
-- one tenant. Reads/writes are limited to tenant members; the dispatch worker
-- reads through the service connection.

create table public.tenant_reminder_settings (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  provider text not null default 'meta' check (provider in ('meta', 'twilio', 'arkesel')),
  arkesel_api_key text check (arkesel_api_key is null or char_length(arkesel_api_key) <= 200),
  arkesel_sender_id text check (arkesel_sender_id is null or char_length(arkesel_sender_id) <= 11),
  arkesel_sandbox boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger tenant_reminder_settings_set_updated_at
before update on public.tenant_reminder_settings
for each row execute function public.set_updated_at();

alter table public.tenant_reminder_settings enable row level security;

revoke all on public.tenant_reminder_settings from anon, authenticated;

grant select, insert, update on public.tenant_reminder_settings to authenticated;

create policy tenant_reminder_settings_member_select
  on public.tenant_reminder_settings
  for select to authenticated
  using (public.is_tenant_member(tenant_id));

create policy tenant_reminder_settings_member_insert
  on public.tenant_reminder_settings
  for insert to authenticated
  with check (public.is_tenant_member(tenant_id));

create policy tenant_reminder_settings_member_update
  on public.tenant_reminder_settings
  for update to authenticated
  using (public.is_tenant_member(tenant_id))
  with check (public.is_tenant_member(tenant_id));