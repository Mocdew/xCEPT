-- xCEPT phase 3: merchants, payments, row-level security, sign-up trigger,
-- the public merchant lookup and realtime for payments.
--
-- Paste the whole file into Supabase → SQL Editor → New query, then Run.
-- It is safe to run again: every statement checks for what already exists.
--
-- Who can do what (the "authenticated" role is a signed-in merchant; "anon" is
-- anyone with the publishable key; the server's secret key bypasses RLS):
--   merchants  select own row; update only name, area, wallet_address on it.
--   payments   select own payments; no client inserts, updates or deletes.
--   public     get_public_merchant(id) returns only id and name.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.merchants (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null unique references auth.users (id) on delete cascade,
  name text not null
    constraint merchants_name_length check (char_length(btrim(name)) between 1 and 80),
  area text
    constraint merchants_area_length check (area is null or char_length(area) <= 80),
  -- Set by the merchant's MetaMask connect in phase 4. Null until then.
  wallet_address text
    constraint merchants_wallet_address_format
      check (wallet_address is null or wallet_address ~ '^0x[0-9a-fA-F]{40}$'),
  created_at timestamptz not null default now()
);

comment on table public.merchants is
  'One row per merchant (auth user). Created by the on_auth_user_created trigger.';

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  -- Human-facing payment number, shown as "No. 0459".
  number bigint generated always as identity unique,
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  -- Naira × 100. Integers only: no floats anywhere near money.
  amount_kobo bigint not null
    constraint payments_amount_positive check (amount_kobo > 0),
  status text not null default 'pending'
    constraint payments_status_valid check (status in ('pending', 'confirmed', 'failed')),
  tx_hash text unique
    constraint payments_tx_hash_format check (tx_hash is null or tx_hash ~ '^0x[0-9a-fA-F]{64}$'),
  block_number bigint
    constraint payments_block_number_positive check (block_number is null or block_number >= 0),
  idempotency_key text not null unique
    constraint payments_idempotency_key_length check (char_length(idempotency_key) between 8 and 200),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  -- A confirmed payment always carries its proof.
  constraint payments_confirmed_has_proof check (
    status <> 'confirmed'
    or (tx_hash is not null and block_number is not null and confirmed_at is not null)
  )
);

comment on table public.payments is
  'Test cNGN payments. Written only by the server (secret key); merchants read their own.';

create index if not exists payments_merchant_created_idx
  on public.payments (merchant_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Privileges. RLS decides which rows; these grants decide which actions and
-- columns. Start from nothing for the client roles, then grant back only what
-- the policies below are written for.
-- ---------------------------------------------------------------------------

revoke all on table public.merchants from anon, authenticated;
revoke all on table public.payments from anon, authenticated;

grant select on table public.merchants to authenticated;
grant update (name, area, wallet_address) on table public.merchants to authenticated;
grant select on table public.payments to authenticated;

grant all on table public.merchants to service_role;
grant all on table public.payments to service_role;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.merchants enable row level security;
alter table public.payments enable row level security;

drop policy if exists "Merchants read their own row" on public.merchants;
create policy "Merchants read their own row"
  on public.merchants for select
  to authenticated
  using (owner = (select auth.uid()));

drop policy if exists "Merchants update their own row" on public.merchants;
create policy "Merchants update their own row"
  on public.merchants for update
  to authenticated
  using (owner = (select auth.uid()))
  with check (owner = (select auth.uid()));

drop policy if exists "Merchants read their own payments" on public.payments;
create policy "Merchants read their own payments"
  on public.payments for select
  to authenticated
  using (
    merchant_id in (
      select m.id from public.merchants m where m.owner = (select auth.uid())
    )
  );

-- No insert, update or delete policies on payments, and no such grants: only
-- the server, with the secret key (service_role, which bypasses RLS), writes them.

-- ---------------------------------------------------------------------------
-- Public read for the pay page: one merchant at a time, safe fields only.
-- Phase 5 widened it to (id, name, area, has_wallet). It is defined the same
-- way in 20261211150000_customer_flow.sql, so the two files can be re-run in
-- either order: a return type can't change in place, hence drop then create.
-- ---------------------------------------------------------------------------

drop function if exists public.get_public_merchant(uuid);

create function public.get_public_merchant(merchant_id uuid)
returns table (id uuid, name text, area text, has_wallet boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id, m.name, m.area, m.wallet_address is not null
  from public.merchants m
  where m.id = merchant_id;
$$;

comment on function public.get_public_merchant(uuid) is
  'Pay page lookup: id, name, area and whether a wallet is saved. Never exposes owner or the wallet address.';

revoke all on function public.get_public_merchant(uuid) from public;
grant execute on function public.get_public_merchant(uuid) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Create a merchant row for every new auth user.
-- The shop name comes from user metadata ("name", or "shop_name"); without
-- one, the part of the email before the @ stands in until the merchant edits it.
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  shop_name text := left(btrim(coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(btrim(new.raw_user_meta_data ->> 'shop_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'My shop'
  )), 80);
  shop_area text := left(nullif(btrim(new.raw_user_meta_data ->> 'area'), ''), 80);
begin
  insert into public.merchants (owner, name, area)
  values (new.id, shop_name, shop_area)
  on conflict (owner) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users created before this migration ran get their merchant row now.
insert into public.merchants (owner, name, area)
select
  u.id,
  left(btrim(coalesce(
    nullif(btrim(u.raw_user_meta_data ->> 'name'), ''),
    nullif(btrim(u.raw_user_meta_data ->> 'shop_name'), ''),
    nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
    'My shop'
  )), 80),
  left(nullif(btrim(u.raw_user_meta_data ->> 'area'), ''), 80)
from auth.users u
on conflict (owner) do nothing;

-- ---------------------------------------------------------------------------
-- Realtime (phase 6): stream payment inserts and updates to the dashboard.
-- Realtime applies the select policy above, so each merchant only receives
-- their own payments.
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'payments'
  ) then
    alter publication supabase_realtime add table public.payments;
  end if;
end;
$$;
