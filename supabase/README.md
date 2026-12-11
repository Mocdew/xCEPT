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
| `payer_lock`, `acquire_payer_lock`, `release_payer_lock` | A single-row lease so only one payment signs with the Demo payer at a time, across every server instance. Only the secret key can call them. A lease runs out after 75 s if its holder dies. |
| `on_auth_user_created` trigger | Creates the merchant row when a user signs up. The shop name comes from the user's metadata `name` (or `shop_name`), the area from `area`; without them the part of the email before the @ is used. |
| Realtime | Adds `payments` to the `supabase_realtime` publication for the live dashboard (phase 6). |

## Turn on email sign-in and sign-up

**Authentication → Sign In / Providers** ([open it](https://supabase.com/dashboard/project/_/auth/providers)):

1. Under **Email**, make sure the provider is enabled.
2. **Allow new users to sign up**: on while testing on testnet, so testers can open a shop themselves at `/signup`. Turn it off to add merchants only by hand (below); `/signup` then says sign-ups are switched off.
3. **Confirm email**: your choice (see below). Save.

`/signup` asks for a shop name, an optional area, an email and a password. The shop name and area go in the user's metadata, where the `on_auth_user_created` trigger reads them, so the merchant row has the right name from the start.

### Confirm email: on or off

- **Off** (simplest for testnet testers): a new merchant is signed in straight away and lands on the dashboard, ready to connect MetaMask.
- **On**: the page says "Check your email". The link opens `/auth/callback`, which signs them in and opens the dashboard. For that to work:
  - **Authentication → URL Configuration**: set **Site URL** to the deployed URL, and add `https://<your domain>/auth/callback` (and `http://localhost:3001/auth/callback` for local testing) under **Redirect URLs**.
  - Supabase's built-in email service only sends to members of your Supabase organization, a few emails an hour. For outside testers, set up custom SMTP ([below](#custom-smtp-for-confirmation-emails)) or turn **Confirm email** off.
  - The link must be opened in the browser that signed up. If it's opened elsewhere, the email is still confirmed and `/login` says to sign in.

### Custom SMTP for confirmation emails

Any SMTP provider works (Resend, Postmark, Brevo, SendGrid, Amazon SES). These steps use [Resend](https://resend.com): its free plan covers a testnet demo, and Supabase has a ready-made integration for it. You need a domain you control (the same short domain you'd use for the QR code is fine), because providers only send to outside addresses from a verified domain.

1. **Verify a sending domain.** In Resend, **Domains → Add domain**. A subdomain such as `mail.yourdomain.ng` keeps it apart from anything else on the domain. Add the DNS records Resend shows (SPF, DKIM, and the MX record for bounces) at your DNS host, then wait for the domain to show **Verified**. That usually takes minutes, sometimes an hour.
2. **Create an API key.** **API Keys → Create API key**, permission **Sending access**, limited to that domain. Copy it once; it's the SMTP password. Paste it only into Supabase, never into the repo or a chat.
3. **Point Supabase at it.** [Authentication → Emails → SMTP Settings](https://supabase.com/dashboard/project/_/auth/smtp), turn on **Enable custom SMTP** and fill in:

   | Field | Value |
   | --- | --- |
   | Sender email | `no-reply@mail.yourdomain.ng` (on the verified domain) |
   | Sender name | `xCEPT` |
   | Host | `smtp.resend.com` |
   | Port | `465` |
   | Username | `resend` |
   | Password | the API key from step 2 |

   Save. Or use Resend's Supabase integration (in Resend, **Settings → Integrations → Supabase**), which fills these in for you.
4. **Raise the email rate limit.** With custom SMTP on, [Authentication → Rate Limits](https://supabase.com/dashboard/project/_/auth/rate-limits) lets you set how many emails an hour Supabase sends. The default is low; 30 to 100 an hour is plenty for testers.
5. **Set the redirect URLs.** [Authentication → URL Configuration](https://supabase.com/dashboard/project/_/auth/url-configuration): **Site URL** is the deployed site, and **Redirect URLs** include `https://<your domain>/auth/callback` and `http://localhost:3001/auth/callback`. Without these the link goes to the Site URL's home page instead of signing the merchant in.
6. **Optional: word the email.** [Authentication → Emails → Templates → Confirm signup](https://supabase.com/dashboard/project/_/auth/templates): for example the subject "Confirm your xCEPT shop" and a line saying it's a testnet demo with test tokens only. Keep `{{ .ConfirmationURL }}` as the link.
7. **Try it.** Open `/signup` (locally on port 3001, or on the deployed site), sign up with an email address you can read, and open the link in the same browser. You should land on the dashboard with your shop's name. If the email doesn't arrive, check spam, then **Authentication → Logs** in Supabase and **Emails** in Resend. Delete the test account afterwards in **Authentication → Users**; its merchant row goes with it.

### What open sign-ups mean

The publishable key is public, and `/signup` is open, so anyone can open a shop, save their own wallet and have the demo wallet pay them test cNGN. On testnet that costs nothing real, but a stranger could empty the demo wallet's float before a demo. Each payment is capped at ₦500, each phone at 5 a minute and 40 a day. Before a demo, `npm run demo:check` lists every merchant, so an unexpected one stands out; top up from the faucet if the float ran down (RUNBOOK.md). Turn sign-ups off before anything beyond testnet.

## Create a test merchant by hand

Testers can sign up at `/signup`. To add one yourself (this works with sign-ups on or off):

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

`POST /api/pay` sends test cNGN to the merchant's saved `wallet_address`; while it's empty the pay page says the shop can't take payments yet. The dashboard saves it when the merchant clicks **Connect MetaMask** (or **Use this account instead** later). To set or reset it by hand, paste a MetaMask address you own (not the Demo payer), or `null` to clear it:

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
