-- xCEPT phase 9: counter checkout. The shop sets the amount on the counter,
-- and every payment carries its own reference.
--
-- Run it after 20261211150000_customer_flow.sql: paste the whole file into
-- Supabase → SQL Editor → New query, then Run. It is safe to run again.
--
-- What it adds:
--   charges            one amount the shop asked for: a short reference
--                      ("X7K2"), the amount in kobo and in exact token units
--                      (with a unique tail below one kobo, so a transfer from
--                      any wallet can be matched by its exact amount), a
--                      status and an expiry. Written and read only by the
--                      server (secret key).
--   payments.charge_id the charge a payment paid, if any.
--   payments.reference the charge's reference, copied so every read of a
--                      payment (ledger, receipt, counter) has it directly.
--   payments.charge_note
--                      how the payment met its charge, when not exactly:
--                      underpaid, overpaid, duplicate (the charge was already
--                      paid) or late (paid after it expired).

-- ---------------------------------------------------------------------------
-- Charges
-- ---------------------------------------------------------------------------

create table if not exists public.charges (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  -- Four characters from an alphabet without 0/O or 1/I, so it reads aloud.
  reference text not null unique
    constraint charges_reference_format check (reference ~ '^[A-HJ-NP-Z2-9]{4}$'),
  amount_kobo bigint not null
    constraint charges_amount_positive check (amount_kobo > 0),
  -- The exact test cNGN to send, in token base units: amount_kobo's worth plus
  -- the tail. Under 2^53 (amounts are capped well below that), so it survives JSON.
  amount_units bigint not null
    constraint charges_units_positive check (amount_units > 0),
  status text not null default 'open'
    constraint charges_status_valid
      check (status in ('open', 'paid', 'underpaid', 'overpaid', 'expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  paid_at timestamptz,
  constraint charges_expiry_after_creation check (expires_at > created_at)
);

comment on table public.charges is
  'Amounts a shop asked for at the counter. Written and read only by the server (secret key).';

create index if not exists charges_merchant_created_idx
  on public.charges (merchant_id, created_at desc);

-- Two open charges of one shop never share an exact amount, so a transfer
-- matched by its amount finds exactly one.
create unique index if not exists charges_open_amount_idx
  on public.charges (merchant_id, amount_units)
  where status = 'open';

revoke all on table public.charges from anon, authenticated;
grant all on table public.charges to service_role;
alter table public.charges enable row level security;
-- No policies: only the secret key (which bypasses RLS) reads or writes charges.

-- ---------------------------------------------------------------------------
-- Payments: the charge each one paid
-- ---------------------------------------------------------------------------

alter table public.payments
  add column if not exists charge_id uuid references public.charges (id) on delete set null;
alter table public.payments
  add column if not exists reference text;
alter table public.payments
  add column if not exists charge_note text;

alter table public.payments drop constraint if exists payments_reference_format;
alter table public.payments
  add constraint payments_reference_format
    check (reference is null or reference ~ '^[A-HJ-NP-Z2-9]{4}$');

alter table public.payments drop constraint if exists payments_charge_note_valid;
alter table public.payments
  add constraint payments_charge_note_valid
    check (charge_note is null or charge_note in ('underpaid', 'overpaid', 'duplicate', 'late'));

create index if not exists payments_charge_idx on public.payments (charge_id);
