# Supabase for xCEPT

The database lives in your Supabase project. This folder holds the SQL that sets it up; the app never changes the schema itself.

## Apply the migrations

Run the two files in [`migrations/`](migrations/) in order, each the same way:

1. Open your project at [supabase.com/dashboard](https://supabase.com/dashboard).
2. Go to **SQL Editor → New query**.
3. Open the file, copy all of it, paste it into the editor and click **Run**:
   1. [`20261211120000_merchants_and_payments.sql`](migrations/20261211120000_merchants_and_payments.sql): tables, row-level security, sign-up trigger (phase 3).
   2. [`20261211150000_customer_flow.sql`](migrations/20261211150000_customer_flow.sql): the pay page and receipt lookups, and the payer lock (phase 5).
4. You should see "Success. No rows returned". In **Table Editor** you now have `merchants`, `payments` and `payer_lock`, each marked **RLS enabled**.

Both files are safe to run again, in either order: they skip or replace what already exists, and never delete rows.

If you ran only the first file, the pay page says "Payments aren't working right now", and the server log names the second file.

### What it creates

| Object | What it's for |
| --- | --- |
| `merchants` | One row per merchant: `name`, `area`, `wallet_address` (null until the merchant connects MetaMask on the dashboard). |
| `payments` | Test cNGN payments in kobo (`amount_kobo`), with `status` `pending` / `confirmed` / `failed`, `tx_hash`, `block_number` and a unique `idempotency_key`. `number` is the "No. 0459" shown in the ledger. |
| Row-level security | A signed-in merchant reads and updates only their own row, and only `name`, `area` and `wallet_address`. They read only their own payments. Nobody but the server (secret key) can insert or change payments. |
| `get_public_merchant(id)` | Returns only `id`, `name`, `area` and `has_wallet` (true or false, never the address), for the public pay page. |
| `get_public_receipt(id)` | Returns one **confirmed** payment's receipt fields (number, amount, merchant name, hash, block, times) for `/r/{id}`. Pending and failed payments return nothing. |
| `payer_lock`, `acquire_payer_lock`, `release_payer_lock` | A single-row lease so only one payment signs with the Demo payer (the naira route's demo on-ramp wallet from phase 8) at a time, across every server instance. Only the secret key can call them. A lease runs out after 75 s if its holder dies. |
| `on_auth_user_created` trigger | Creates the merchant row when a user signs up. The shop name comes from the user's metadata `name` (or `shop_name`), the area from `area`; without them the part of the email before the @ is used. |
| Realtime | Adds `payments` to the `supabase_realtime` publication for the live dashboard (phase 6). |

## Merchants sign in with their wallet

The app has no `/login` or `/signup` and no passwords. A merchant connects MetaMask on `/dashboard` and signs a message; the server then makes (or reuses) a Supabase user for that wallet, with the admin API, and the `on_auth_user_created` trigger creates its merchant row. The user's id is derived from the wallet address and its email is a placeholder (`0x…@wallet.xcept.invalid`) that never receives mail. Nobody signs in to Supabase as these users. Turn **Allow new users to sign up** off in **Authentication → Sign In / Providers**: the admin API doesn't need it.

The demo shop below is optional now: every wallet that signs in gets its own shop.

## Create the demo shop

Skip this if `select id, name from public.merchants;` already shows your shop.

1. **Authentication → Users → Add user → Create new user**.
2. Enter an email and a password, tick **Auto Confirm User**, and click **Create user**.
3. The trigger has already made their merchant row, named after the email (for `ade@shop.ng`, "ade"). Give it a real shop name and area in **SQL Editor** (change the three values):

   ```sql
   update public.merchants
   set name = 'Mama T''s Kitchen', area = 'Yaba, Lagos'
   where owner = (select id from auth.users where email = 'ade@shop.ng');
   ```

   Write an apostrophe as two (`''`), as in `Mama T''s`.

4. Open `/dashboard`. It shows the name and area.

### The merchant's wallet

`POST /api/pay` sends test cNGN to the merchant's saved `wallet_address`; while it's empty the pay page says the shop can't take payments yet. The dashboard saves it when **Connect MetaMask** is clicked while none is saved; once saved it can't be changed from the dashboard. To set or reset it by hand, paste a MetaMask address you own (not the Demo payer), or `null` to clear it:

```sql
update public.merchants
set wallet_address = '0xYourMerchantWalletAddress'
where owner = (select id from auth.users where email = 'ade@shop.ng');
```

Then find the merchant's id for the request body:

```sql
select id, name, wallet_address from public.merchants;
```

## Keys

The app reads three values (see `.env.example`), all from **Project Settings → API Keys** and **Data API**:

- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are public. Row-level security is what protects the tables.
- `SUPABASE_SECRET_KEY` is server-only. It bypasses row-level security, so it lives only in `.env.local` on your machine and in Vercel.
