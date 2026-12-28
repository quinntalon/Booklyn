-- Default currency for new tenants and existing tenants moves to Ghana Cedis.

alter table public.tenants alter column currency set default 'GHS';

update public.tenants
set currency = 'GHS'
where currency <> 'GHS';
