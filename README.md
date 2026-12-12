# xCEPT

xCEPT is a QR checkout demo for cNGN, the naira stablecoin. A customer scans a merchant's QR code, their own wallet opens with the payment ready (the shop, the token and the amount filled in), they approve it, and the cNGN goes straight from their wallet into the merchant's own wallet within seconds. xCEPT never holds the money. A customer who only has naira can use the naira route instead: they pay naira and it arrives at the merchant as cNGN (simulated in this demo).

> **Status, 2026-12-12: wallet to wallet, done.** Customers pay from their own wallet (any browser wallet, Rabby first, or a phone wallet app over WalletConnect), or take the simulated naira route. The demo PIN is gone. The dashboard also reads payments straight from the chain, so test cNGN sent to a shop's wallet from any app shows up. Phase 9, counter checkout, is built: the shop types the amount on the counter, the QR carries it with its own reference ("No. X7K2"), and every payment is matched to its code. It needs the migration `supabase/migrations/20261212120000_counter_checkout.sql` run in Supabase before it is deployed. The full list is in `../PLAN-wallets-and-supabase.md`.

**This is a demo on BNB Smart Chain Testnet.** Every token is a test token and no real money moves. The "Demo · Test tokens, no real money" strip is on every screen.

## Where it stands

| Phase | What it adds | Status |
| --- | --- | --- |
| 1 | Next.js app, demo strip, Vercel project, Demo payer wallet | Done |
| 2 | `POST /api/pay`: the server sends one test cNGN transfer and waits for it to confirm | Done |
| 3 | Supabase email sign-in, `merchants` and `payments` tables with row-level security, merchant lookup | Done |
| 4 | Merchant dashboard: connect MetaMask, live balance, QR code, today's payments, demo wallet, counter display | Done |
| 5 | Customer pay page `/pay/{merchantId}`: PIN, rate limit, recording payments, receipt | Done |
| 6 | Realtime: payments land on the dashboard and counter display as they confirm | Done |
| 7 | Polish and rehearsal: states audit, accessibility and motion pass, Playwright tests, demo-day scripts, runbook | Done |
| 8 | **Wallet to wallet** (done 2026-12-12: **Pay from my wallet** with any browser wallet, Rabby first, or WalletConnect, checked and recorded by `POST /api/pay/wallet`; sign-in with any wallet; **Pay with naira**, the simulated naira route on `POST /api/pay`; the PIN is gone; the dashboard reads payments from the chain; the counter's "Any wallet app" QR). Full scope: the customer pays from their own wallet (pay page opens the wallet with the cNGN transfer filled in; WalletConnect and wallet links); the dashboard reads payments from the chain; the PIN goes; the demo wallet becomes the simulated naira route's on-ramp; tests, previews and docs follow | Done |
| 9 | **Counter checkout** (built 2026-12-12: the counter's **Set amount** keypad makes a charge with a reference and a 15-minute code; the pay page opens it with the amount locked; a transfer from any wallet app is matched by its exact amount; underpaid, overpaid, paid twice and late are labelled on the ledger and receipt). Needs the `counter_checkout` migration run before deploying | Done |
| 10 | Spoken "received" alert, merchant phone app with push notifications | Planned |
| 11 | Naira view, simulated cash-out to bank, refunds | Planned |
| 12 | Gasless payments for customers | Planned |
| 13 | WhatsApp receipt, end-of-day summary, CSV export, several tills, local languages | Planned |

Phases 9 to 13 are detailed in section 8 of `../PLAN-wallets-and-supabase.md`. None starts until phase 8 is done.

**Running a demo?** Start with [`RUNBOOK.md`](RUNBOOK.md) (preflight, faucet top-ups, resets, what to do when something fails) and [`REHEARSAL.md`](REHEARSAL.md) (scripts for a merchant in person, a partner or regulator room, and a recorded video).

Scanning the QR code opens `/pay/{merchantId}`. From there the customer's wallet does the paying; the payment lands on the merchant's screen the moment it confirms on-chain.

## How it works (target, phase 8)

- **The wallet is the login.** `/dashboard` opens on a sign-in card: connect MetaMask (switching to BSC Testnet), type the shop's name and area, and sign one free message. The server checks the signature and opens that wallet's shop. There are no emails or passwords, and nothing is kept in the browser: the sign-in lives in the page's memory, so leaving or reloading the page, Sign out, or switching MetaMask account signs the merchant out. The server does keep one merchant row per wallet (the customer's phone needs the shop's name and payout address), so a wallet always gets back the same shop and the same QR code.
- **The merchant** clicks **Connect wallet** on `/dashboard` (MetaMask or Rabby). The app adds and switches the wallet to BSC Testnet, then saves that address as the shop's wallet. Because anyone with the link can open the dashboard, the save only fills an empty wallet; once one is saved it can't be changed from the dashboard (clear `wallet_address` in Supabase to set a new one).
- **The balance** of test cNGN in the saved wallet is read on the server (`GET /api/balance`) every 4 seconds. It works without MetaMask open.
- **The QR code** encodes `${NEXT_PUBLIC_SITE_URL}/pay/{merchantId}`. It stays locked until a wallet is saved. `/dashboard/counter` shows it full screen for the shop counter.
- **The customer, wallet route.** They scan the QR code, see the shop's name, pick an amount in naira and tap **Pay from my wallet**. On a phone the page opens in their wallet app's own browser (MetaMask and Trust Wallet links) or connects through WalletConnect. The page asks the wallet to switch to BSC Testnet, then to send one cNGN `transfer` of exactly that amount to the shop's saved wallet. The customer checks it and approves; their wallet signs it and pays the gas in tBNB. The page shows three steps, "Wallet connected", "Approve ₦500.00 in your wallet", "Confirmed on BNB Smart Chain Testnet", then the receipt. If the wallet is short of test cNGN or tBNB, the page says which, how to get it, and offers the naira route. xCEPT never holds customer funds or keys.
- **The customer, naira route (simulated).** **Pay with naira** shows sample bank-transfer details under "Simulated: no naira is collected". On **I've sent it (simulated)**, the server's **demo on-ramp wallet** (the old Demo payer) sends the test cNGN to the shop's wallet, standing in for the licensed on-ramp a live version would need. This route keeps the ₦500 cap and the rate limit because it spends the demo wallet's tokens. Its private key lives only in environment variables.
- **Recording a payment.** The pay page sends the transaction hash to the server, which checks it on-chain (cNGN, to this shop's wallet, the right amount, confirmed) before saving it. The receipt has its own address, `/r/{paymentId}`, so a refresh or a shared link shows it again.
- **Fallback QR.** The counter can also show a plain "send cNGN to this address" QR that any wallet's scanner reads; the customer picks cNGN and types the amount themselves. The dashboard catches these by reading cNGN transfers into the shop's wallet.
- **The landing.** The dashboard polls `GET /api/payments?merchant={id}` (the signed-in shop's payments today, read on the server) every 2 seconds. When a row turns confirmed, the claim lands first ("+₦500.00 received", its number and time), and the proof reads "Finding its record…" for 600ms before it resolves to the hash, block and BscScan link. The new ledger row resolves in the same tick. The balance counts up over 700ms, the row takes a green tint for 2.8s, the tab title says "+₦500.00 received · xCEPT" for 5s, and screen readers hear it. Payments that arrive close together land as one. If the balance isn't on screen (scrolled away, or the browser tab is in the background), the landing waits and plays when it comes back into view. On the counter display, "₦500.00 received" and its proof replace the QR code for 6 seconds. With reduced motion nothing moves or counts: the claim and the "Finding its record…" beat still come first, the proof replaces it 600ms later, the balance jumps to its new figure and the row holds its tint without fading.
- **Two codes on the counter.** The counter display shows the pay page's QR code by default; a switch under the shop's name (**Pay page** / **Any wallet app**) swaps in a QR of the shop's wallet address. That one is a plain address, which every wallet app's scanner reads: the customer picks test cNGN and the amount in their own wallet and sends it, and the dashboard finds the transfer on the chain (see "Nothing missed") and lands it. The address is also shown in groups of four, to check by eye. After a payment lands, the counter goes back to the pay page's code.
- **Counter checkout.** The counter opens on **Set amount**: type the amount on the keypad (or the till's own keyboard), then **Show QR** (or Enter). That makes a *charge* (`POST /api/charges`): the amount, a four-character reference such as "No. X7K2" (no 0/O or 1/I, so it reads aloud), and 15 minutes to pay. Its QR code opens `/pay/{shop}?c={charge id}`, where the amount is locked and the reference shows; both **Pay from my wallet** and **Pay with naira** send the charge id, so the payment is tied to it. Switched to **Any wallet app**, the code is the shop's address with "Send exactly 2,350.000137 test cNGN": the tail below one kobo is unique among the shop's open charges, so a transfer from any wallet app is matched by its exact amount when the chain search finds it. When that charge's payment lands, the counter shows "₦2,350.00 received · No. X7K2" and goes back to the keypad. **Customer decides** keeps the open code, where the customer types the amount. A shop can have 20 open codes at once; an expired one offers **Show it again**.
- **Honest states.** A payment of less or more than the charge, a second payment of a paid charge, and one after the code expired are all kept (the money arrived) and labelled on the ledger ("Underpaid", "Overpaid", "Paid twice", "Paid late"), with a line on the receipt telling the customer what to do. A pay page opened on a code that was already paid says so, with the receipt; an expired or unknown code says nothing was sent. Just before the customer's wallet sends, the pay page checks the code again (`GET /api/charges/{id}`), so a code paid meanwhile stops with nothing sent.
- **Nothing missed.** Each poll also searches BSC Testnet for test cNGN transfers into the shop's wallet (at most every 3 seconds per shop, through publicnode, since the bnbchain.org nodes refuse log searches) and saves any new one as a confirmed payment, keyed by its transaction hash. So a transfer sent straight to the shop's address from any wallet app lands like a pay-page payment, and so does one whose page closed before reporting it. A transfer that the pay page or the naira route saved is matched by its hash, never saved twice. The first search after a restart starts at midnight in Lagos. A transfer under 6 seconds old waits for the next search, so the pay page, which knows when the customer pressed Pay, saves it first. Payments found this way have no "confirmed in" time, since only the block's time is known. Minted tokens (a faucet) and transfers from the wallet to itself aren't payments. Besides the 2-second poll, the dashboard reads today's payments again when the tab regains focus and when the browser comes back online.
- **Every payment** links to its transaction on [testnet.bscscan.com](https://testnet.bscscan.com), so anyone can check it.

## Stack

- Next.js 16 (App Router, Cache Components) with TypeScript, deployed on Vercel. In Next.js 16, `proxy.ts` replaces middleware.
- Supabase for auth and Postgres (`@supabase/ssr`).
- viem for chain reads and the naira route's transfer. wagmi and TanStack Query for wallets in the browser: the merchant's on the dashboard and the customer's on the pay page. WalletConnect (a reown.com project ID) for phone wallets (phase 8).
- qrcode.react for the QR code.
- Upstash Redis for rate limiting the naira route.
- Vitest for unit tests, Playwright (Chromium) for end-to-end tests.

Read [`AGENTS.md`](AGENTS.md) before changing code: this Next.js version differs from older ones, and its guides are in `node_modules/next/dist/docs/`.

## Run it locally

You need Node.js 20.9 or newer and the accounts from [`SETUP.md`](SETUP.md): Supabase, Upstash, a merchant wallet, a demo on-ramp wallet holding test cNGN and tBNB, and (to test the wallet route) a customer wallet holding test cNGN and tBNB.

```bash
npm install
```

```bash
cp .env.example .env.local
```

Fill in `.env.local` (every variable is explained in [`.env.example`](.env.example)). It is git-ignored; never commit it or paste its values anywhere. If the dev server runs on a port other than 3000, set `NEXT_PUBLIC_SITE_URL` to match, for example `http://localhost:3001`.

Set up the database and a test merchant with [`supabase/README.md`](supabase/README.md), then:

```bash
npm run dev
```

Open http://localhost:3000. It goes to the dashboard's sign-in: connect your wallet, name your shop and sign in.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm start` | Serve the production build |
| `npm run lint` | ESLint |
| `npm test` | Unit tests (Vitest) |
| `npm run e2e` | End-to-end tests (Playwright, Chromium) at 390×844 and 1440×900; see below |
| `npm run wallet` | Prints the Demo payer's address and its cNGN and tBNB balances. Never prints the key. |
| `npm run demo:check` | Demo-day preflight: env filled (names only), demo wallet balances and payments left, Supabase and migrations, the demo shop and whether the publishable key is accepted, Upstash, and the deployed site (dashboard, payments feed and the demo shop's pay page). Reads only. |
| `npm run demo:reset -- --merchant <id>` | Clears one merchant's test payments between sessions. Dry run unless you add `--yes`; never touches other merchants or the chain. |

### End-to-end tests

```bash
npx playwright install chromium
```

```bash
npm run e2e
```

The suite drives every customer screen and error state, the receipt and the dashboard's live landing (in normal and reduced motion), each at a phone size and a desktop size. It needs no account, no secrets and no transfer: every `POST /api/pay` is answered inside the browser by the test, and the pay flow runs on the dev-only preview route. The previews exist only under `next dev`, and Next allows one dev server per folder, so the suite reuses the dev server on port 3001 (or `E2E_PORT`) if one is running, and starts one there if not.

## Routes

| Route | Who | What |
| --- | --- | --- |
| `/` | Public | Sends visitors to `/dashboard` |
| `/dashboard` | Wallet sign-in | Sign in with any wallet (Rabby, MetaMask, WalletConnect…), then the shop: wallet, balance, QR code, latest payment and today's ledger, the naira route's balance |
| `/dashboard/counter` | Public | The counter: amount keypad and the charge's QR code, or the open QR code |
| `GET /api/balance?address=0x…` | Public | A wallet's test cNGN balance and the block it was read at |
| `GET /api/payments?merchant={id}` | Public | A shop's payments today (the dashboard polls it every 2 seconds); first saves any new test cNGN transfers into the shop's wallet found on the chain |
| `/pay/{merchantId}` | Public | The customer's pay page: amount, then **Pay from my wallet** or **Pay with naira** (simulated), and the steps |
| `/r/{paymentId}` | Public | A confirmed payment's receipt |
| `POST /api/pay/wallet` | Public | The pay page reports the hash of a payment the customer's own wallet sent; the server checks it on BSC Testnet (test cNGN into this shop's wallet, succeeded) and records it, so it lands on the dashboard and gets a receipt. Sends nothing |
| `POST /api/charges` | Public | The counter makes a charge: `{ merchantId, amount }` (whole naira, 1 to 99,999) → 201 `{ id, reference, amountKobo, units, exactAmount, expiresAt }`. At most 20 open per shop |
| `GET /api/charges/{id}` | Public | Can this charge still be paid? `{ status, payable, paymentId }` |
| `POST /api/pay` | Public | The naira route: the Demo payer sends the shop test cNGN for a customer who "paid naira" (see below) |
| `/dev/dashboard-preview?state=…` | Development only | Dashboard states with sample data; 404 in production |
| `/dev/pay-preview?state=…` | Development only | Customer states with sample data; 404 in production |

### `POST /api/pay`: the naira route

The customer taps **Pay with naira**, sees a clearly labelled simulated bank transfer (no money moves), and taps **I've paid (simulated)**. The pay page then calls this route, and the Demo payer wallet, standing in for an on-ramp partner, sends the shop the test cNGN.

```bash
curl -X POST http://localhost:3001/api/pay -H 'Content-Type: application/json' \
  -d '{"merchantId":"<merchant id>","amount":"100","idempotencyKey":"'"$(uuidgen)"'"}'
```

Body: `merchantId`, `amount` (naira as a string, up to `MAX_AMOUNT_NAIRA`) and `idempotencyKey` (8–200 letters, digits, `-` or `_`; the pay page makes a UUID once per attempt). In order, the route:

1. validates the body;
2. rate-limits the visitor with Upstash: 5 a minute and 40 a day per IP (hashed);
3. checks the cap;
4. looks up the merchant's saved wallet;
5. answers a repeated `idempotencyKey` from its first payment, so a retry never pays twice;
6. checks the Demo payer has the test cNGN and the tBNB for gas;
7. records a `pending` payment;
8. takes the payer lock, a lease row in Postgres, so two payments never sign at once on any server instance. If the phase 5 migration hasn't been run, it falls back to a lock in the server's memory (fine for one server, with a warning in the log);
9. checks the wallet again, signs, saves the transaction hash on the row, then broadcasts;
10. waits for the receipt and marks the payment `confirmed` (hash, block, time) or `failed`.

It answers `{ paymentId, hash, explorer }` only once the transfer is confirmed. With `Accept: application/x-ndjson` a new payment streams one JSON line per step instead (`accepted`, `sent`, then `confirmed` or `error`); the pay page uses that for its steps.

Errors are `{ code, error }`, plus `paymentId`, `hash` and `explorer` once a payment exists:

| Code | Status | Meaning |
| --- | --- | --- |
| `INVALID_REQUEST` | 400 | Body isn't valid |
| `RATE_LIMITED` | 429 | Too many attempts; see `Retry-After` |
| `OVER_CAP` | 422 | Above `MAX_AMOUNT_NAIRA` |
| `UNKNOWN_MERCHANT` | 404 | No such merchant |
| `NO_WALLET` | 409 | The merchant hasn't saved a wallet |
| `NAIRA_ROUTE_EMPTY` | 503 | Not enough test cNGN or tBNB in the Demo payer |
| `KEY_REUSED` | 422 | That key belongs to a different payment |
| `IN_PROGRESS` | 409 | The first request with this key hasn't sent yet |
| `BUSY` | 503 | Another naira payment held the lock for 15 s |
| `TX_FAILED` | 502 | Not sent, or reverted |
| `NOT_CONFIRMED` | 504 | Sent, no receipt in time; retry with the same key to check again |
| `CHAIN_UNAVAILABLE`, `DB_UNAVAILABLE` | 502 | BSC Testnet or Supabase didn't answer |
| `RATE_LIMIT_UNAVAILABLE` | 503 | Upstash didn't answer; payments stop rather than run unlimited |
| `UNKNOWN_CHARGE` | 404 | No such counter charge for this shop (`chargeId`) |
| `CHARGE_PAID` | 409 | The counter charge was already paid; nothing sent |
| `CHARGE_EXPIRED` | 410 | The counter charge's 15 minutes ran out; nothing sent |
| `TOO_MANY_CHARGES` | 429 | `POST /api/charges`: the shop has 20 open codes |
| `MISCONFIGURED` | 500 | A server env var is missing; the log names it |

Without the Upstash variables, development skips the rate limit with one warning; production refuses to pay (`MISCONFIGURED`). The log never holds the request body.

### Customer preview

With `npm run dev` running, open `/dev/pay-preview?state=…` to see each customer screen with sample data. The wallet route: `pay`, `amount`, `choose`, `no-wallet-here`, `wallet-connect`, `wallet-approve`, `wallet-confirming`, `wallet-confirmed`, `wallet-declined`, `wallet-no-cngn`, `wallet-no-gas`, `wallet-unknown-chain`, `wallet-error`, `not-confirmed`, `tx-failed`, `not-a-payment`, `lost-connection`. The naira route: `naira-over-cap`, `naira`, `naira-sending`, `naira-confirming`, `naira-confirmed`, `naira-empty`, `naira-busy`, `naira-rate-limited`, `naira-not-confirmed`, `naira-lost-connection`, `naira-not-sent`. A counter code: `charge` (₦2,350, over the naira cap), `charge-naira` (₦350), `charge-paid`, `charge-expired`. And: `receipt`, `receipt-missing`, `not-found`, `no-wallet`, `unavailable`, `loading`. Nothing there sends a request, except `live` and `charge-live`, which run the real flow with a sample merchant (`charge-live` pays the ₦350 code).

### Dashboard preview

With `npm run dev` running, open `/dev/dashboard-preview` to see the dashboard with sample data and no database. Change `?state=` to see each state: `dashboard`, `connect`, `connecting`, `wrong-network`, `empty`, `low`, `mismatch`, `not-connected`, `statuses`, `errors`, `loading`, `counter` (the real keypad; **Show QR** really calls `/api/charges`), `counter-typed`, `counter-error`, `counter-charge`, `counter-charge-wallet`, `counter-charge-expired`, `counter-open`, `counter-wallet`, `counter-locked`, `live`, `live-saved`, `landing`, `counter-landing`.

`landing` and `counter-landing` run the real feed and landing with no Supabase: **Simulate a confirmed payment** (or **Two, close together**) lands a sample payment. Add `&beat=8000` to hold the "Finding its record…" beat long enough for a screenshot, and `&capture=1` to make the spinners finite for a motion capture.

### Watch a live payment land

1. Set `NEXT_PUBLIC_SITE_URL` (`http://localhost:3001` for a dev server on port 3001) in `.env.local`, then restart `npm run dev`.
2. Apply both migrations in `supabase/migrations/` in the Supabase SQL editor, if you haven't.
3. Window one: open `/dashboard`, **Connect wallet**, name the shop and sign.
4. Window two, side by side: open the pay page (**Copy pay link** on the QR card) and pick ₦100. Then **Pay from my wallet** (a second account with test cNGN and a little tBNB) or **Pay with naira** (nothing needed).
5. Watch window one. The row appears as "Sending…", then the payment lands: the claim, then its proof a beat later, and the balance counts up. Switch window one to **Counter display** to see the large "received" overlay instead.

## Project layout

```
app/
  page.tsx                 redirects to /dashboard
  dashboard/               merchant dashboard
    page.tsx, counter/     the two tabs
    actions.ts             saves the wallet address (server action)
    providers.tsx          wagmi + TanStack Query
    _wallet/               MetaMask connect flow and live balance
    _live/                 live feed (polls /api/payments), landing queue wiring, live pair, ledger and counter
    _ui/                   presentational pieces
  api/balance/             a wallet's on-chain balance
  api/payments/            a shop's payments today
  api/pay/                 the naira route; api/pay/wallet/ records wallet payments
  pay/[merchantId]/        customer pay page
  pay/_ui/                 pay flow, receipt, notices (client)
  r/[paymentId]/           receipt page
  dev/dashboard-preview/   development-only previews
  dev/pay-preview/
lib/
  chain.ts                 viem clients, token reads, Demo payer
  merchant.ts, payee.ts    a wallet's shop, and the payee lookup
  wallet-login.ts          the sign-in message, its time window, wallet → account id
  payments.ts              today's payments (the server's read)
  live-payments.ts         polled rows: what lands, and the pair/ledger view
  landing.ts               the landing queue, beats and count-up (timer-driven, tested)
  payment-record.ts        payment rows and the payer lock
  pay-errors.ts            /api/pay error codes, shared with the pay page
  rate-limit.ts            Upstash limits for the naira route
  wallet-payment.ts        checks a customer's wallet transfer on-chain
  wallet-list.ts, walletconnect.ts   which wallets to offer, and WalletConnect
  public-pages.ts          pay page and receipt lookups
  wallet*.ts, format.ts …  pure helpers, each with a .test.ts
  supabase/                admin (secret key) and public (publishable key) clients
supabase/                  SQL migrations and database setup
scripts/check-wallet.mjs   npm run wallet
scripts/demo-check.mjs     npm run demo:check (preflight)
scripts/demo-reset.mjs     npm run demo:reset (clear one merchant's payments)
e2e/                       Playwright tests (npm run e2e)
```

## Security notes

- `PAYER_PRIVATE_KEY` (the demo on-ramp wallet), `SUPABASE_SECRET_KEY`, and `UPSTASH_REDIS_REST_TOKEN` are server-only secrets. Customer wallets' keys never touch xCEPT: the customer's wallet app signs. Only variables starting with `NEXT_PUBLIC_` reach the browser.
- Sign-in is a signed message, checked on the server, so only a wallet's owner can open or rename its shop. There's no lasting session: the dashboard's reads (`/api/balance`, `/api/payments`) are public by address or shop id (test tokens; every transfer is public on BscScan anyway). A real product would add a signed session cookie and nonces from the server.
- Errors are logged by name only, never with request bodies, keys or environment values.
- On the wallet route the customer approves every transfer in their own wallet, so xCEPT can't move anyone's tokens. The pay page builds the transfer to the shop's saved address, and the wallet shows that address before approval. On the naira route the rate limit, the ₦500 cap and the demo wallet's small float are what bound the damage. Each customer page reads only what a security-definer function returns: the shop's name, area and whether it has a wallet, and a confirmed payment's receipt fields.

## Design

The UI follows the clickable concept and `DESIGN.md`, which sit next to this repo in the project folder rather than in it: Geist 400 and 600, Geist Mono only for on-chain proof (hashes, blocks), and a single green.

Accessibility, checked in phase 7 at 390, 768 and 1440 px: text contrast is at least 4.5:1 (impeccable's detector found no low-contrast text); every control has a visible green focus ring; the amount keypad works from a keyboard (digits, Backspace, Enter to pay from your wallet); the amount, each payment step, errors and each landing are announced to screen readers; every control on the customer's phone answers a touch at least 44 px square; and with reduced motion nothing moves or counts, while every state (the "Finding its record…" beat included) still shows.
