-- xCEPT phase 5: the customer pay page, the receipt and the payer lock.
--
-- Run it after 20261211120000_merchants_and_payments.sql: paste the whole file
-- into Supabase → SQL Editor → New query, then Run. It is safe to run again.
--
-- What it adds:
--   get_public_merchant(id)  now also returns the shop's area and whether it
--                            can take payments yet (never the wallet itself).
--   get_public_receipt(id)   one CONFIRMED payment's safe fields, for /r/{id}.
--   payer_lock + acquire_payer_lock / release_payer_lock
--                            a single-flight lease so two payments never sign
--                            with the Demo payer wallet at once.

-- ---------------------------------------------------------------------------
-- Public merchant lookup for the pay page: id, name, area, has_wallet.
-- The return type changes, so the old function has to go first.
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
-- Public receipt: only confirmed payments, only the fields a receipt shows.
-- Payment ids are random UUIDs, so a receipt link is as private as it is shared.
-- ---------------------------------------------------------------------------

create or replace function public.get_public_receipt(payment_id uuid)
returns table (
  id uuid,
  number bigint,
  merchant_id uuid,
  merchant_name text,
  amount_kobo bigint,
  tx_hash text,
  block_number bigint,
  created_at timestamptz,
  confirmed_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.number, p.merchant_id, m.name, p.amount_kobo, p.tx_hash,
         p.block_number, p.created_at, p.confirmed_at
  from public.payments p
  join public.merchants m on m.id = p.merchant_id
  where p.id = payment_id
    and p.status = 'confirmed';
$$;

comment on function public.get_public_receipt(uuid) is
  'Receipt page: one confirmed payment with its proof and the merchant name. Pending and failed payments return nothing.';

revoke all on function public.get_public_receipt(uuid) from public;
grant execute on function public.get_public_receipt(uuid) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Payer lock: one row, held by at most one payment at a time, with a lease.
--
-- Why a lease row and not pg_advisory_lock: each RPC through the Data API is
-- its own transaction on a pooled connection. A transaction-level advisory lock
-- is released as soon as the RPC returns, and a session-level one may stay on
-- a connection the next RPC never sees. A row with an expiry survives between
-- calls, works across serverless instances, and frees itself if the holder
-- dies mid-payment.
-- ---------------------------------------------------------------------------

create table if not exists public.payer_lock (
  id boolean primary key default true constraint payer_lock_single_row check (id),
  holder text not null,
  expires_at timestamptz not null
);

comment on table public.payer_lock is
  'Single-flight lease for the Demo payer wallet. Only the server touches it, through the functions below.';

revoke all on table public.payer_lock from anon, authenticated;
grant all on table public.payer_lock to service_role;
alter table public.payer_lock enable row level security;
-- No policies: nobody but the secret key (which bypasses RLS) reads or writes it.

-- Take the lock for `holder` for `ttl_seconds`. True if it is now held by
-- `holder` (taken free, taken over from an expired lease, or renewed).
create or replace function public.acquire_payer_lock(holder text, ttl_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  taken text;
begin
  if holder is null or char_length(holder) not between 1 and 200 then
    raise exception 'holder must be 1 to 200 characters';
  end if;
  if ttl_seconds is null or ttl_seconds not between 1 and 600 then
    raise exception 'ttl_seconds must be between 1 and 600';
  end if;

  insert into public.payer_lock as l (id, holder, expires_at)
  values (true, acquire_payer_lock.holder, now() + make_interval(secs => ttl_seconds))
  on conflict (id) do update
    set holder = excluded.holder, expires_at = excluded.expires_at
    where l.expires_at < now() or l.holder = excluded.holder
  returning l.holder into taken;

  return taken is not null;
end;
$$;

-- Let go of the lock, only if `holder` still has it.
create or replace function public.release_payer_lock(holder text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.payer_lock l where l.holder = release_payer_lock.holder;
$$;

revoke all on function public.acquire_payer_lock(text, integer) from public, anon, authenticated;
revoke all on function public.release_payer_lock(text) from public, anon, authenticated;
grant execute on function public.acquire_payer_lock(text, integer) to service_role;
grant execute on function public.release_payer_lock(text) to service_role;
