-- Navigation bars can match the active theme (black in light mode, white in dark mode).

alter table public.tenants
add column if not exists adaptive_nav boolean not null default true;

grant update (adaptive_nav) on public.tenants to authenticated;
