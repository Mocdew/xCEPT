# Supabase for xCEPT

The database lives in your Supabase project. This folder holds the SQL that sets it up; the app never changes the schema itself.

## Apply the migration

1. Open your project at [supabase.com/dashboard](https://supabase.com/dashboard).
2. Go to **SQL Editor → New query**.
3. Open [`migrations/20261211120000_merchants_and_payments.sql`](migrations/20261211120000_merchants_and_payments.sql), copy the whole file, paste it into the editor and click **Run**.
4. You should see "Success. No rows returned". In **Table Editor** you now have `merchants` and `payments`, each marked **RLS enabled**.

The file is safe to run again: it skips or replaces what already exists, and it never deletes rows.

### What it creates

| Object | What it's for |
| --- | --- |
| `merchants` | One row per merchant: `name`, `area`, `wallet_address` (null until the merchant connects MetaMask on the dashboard). |
| `payments` | Test cNGN payments in kobo (`amount_kobo`), with `status` `pending` / `confirmed` / `failed`, `tx_hash`, `block_number` and a unique `idempotency_key`. `number` is the "No. 0459" shown in the ledger. |
| Row-level security | A signed-in merchant reads and updates only their own row, and only `name`, `area` and `wallet_address`. They read only their own payments. Nobody but the server (secret key) can insert or change payments. |
| `get_public_merchant(id)` | Returns only `id` and `name`, for the public pay page. |
| `on_auth_user_created` trigger | Creates the merchant row when a user signs up. The shop name comes from the user's metadata `name` (or `shop_name`), the area from `area`; without them the part of the email before the @ is used. |
| Realtime | Adds `payments` to the `supabase_realtime` publication for the live dashboard (phase 6). |

## Turn on email sign-in

**Authentication → Sign In / Providers**:

1. Under **Email**, make sure the provider is enabled.
2. Turn **Allow new users to sign up** **off**, and save.

The app has no sign-up page; you add merchants yourself (below), and **Add user** works with sign-ups off. Leave them off: the publishable key is public, so with sign-ups on anyone could create an account through the Supabase API, get a merchant row from the trigger, save their own wallet and have the demo wallet pay them.

## Create a test merchant

1. **Authentication → Users → Add user → Create new user**.
2. Enter an email and a password, tick **Auto Confirm User**, and click **Create user**.
3. The trigger has already made their merchant row, named after the email (for `ade@shop.ng`, "ade"). Give it a real shop name and area in **SQL Editor** (change the three values):

   ```sql
   update public.merchants
   set name = 'Mama T''s Kitchen', area = 'Yaba, Lagos'
   where owner = (select id from auth.users where email = 'ade@shop.ng');
   ```

   Write an apostrophe as two (`''`), as in `Mama T''s`.

4. Sign in at `/login` with that email and password. The dashboard shows the name and area.

### The merchant's wallet

`POST /api/pay` sends test cNGN to the merchant's saved `wallet_address` and answers 409 while it's empty. The dashboard saves it when the merchant clicks **Connect MetaMask** (or **Use this account instead** later). To set or reset it by hand, paste a MetaMask address you own (not the Demo payer), or `null` to clear it:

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
