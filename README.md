# xCEPT

xCEPT is a QR checkout demo. A customer scans a merchant's QR code with their phone camera and pays in cNGN, the naira stablecoin. The payment lands in the merchant's own MetaMask wallet within seconds. The customer needs no wallet, app or gas.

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

**Running a demo?** Start with [`RUNBOOK.md`](RUNBOOK.md) (preflight, faucet top-ups, resets, what to do when something fails) and [`REHEARSAL.md`](REHEARSAL.md) (scripts for a merchant in person, a partner or regulator room, and a recorded video).

Scanning the QR code opens `/pay/{merchantId}`. Every payment is recorded before anything is sent, so it shows in today's ledger as "Sending…", and it lands on the merchant's screen the moment it confirms.

## How it works

- **The merchant** opens a shop at `/signup` (shop name, area, email and password) or signs in at `/login` (Supabase email and password) and clicks **Connect MetaMask** on `/dashboard`. The app adds and switches MetaMask to BSC Testnet, then saves that address as the merchant's wallet. A server action does the save as the merchant, so row-level security applies.
- **The balance** of test cNGN in the saved wallet is read on the server (`GET /api/balance`) every 4 seconds. It works without MetaMask open.
- **The QR code** encodes `${NEXT_PUBLIC_SITE_URL}/pay/{merchantId}`. It stays locked until a wallet is saved. `/dashboard/counter` shows it full screen for the shop counter.
- **The Demo payer** is one wallet the server controls. It pays every customer payment, so customers never need tokens or gas. Its private key lives only in environment variables.
- **The customer** scans the QR code with their phone camera, picks an amount (up to ₦500), types the demo PIN printed on the screen and watches three steps: "Demo PIN checked", "Sending test cNGN from the demo wallet", "Confirmed on BNB Smart Chain Testnet". The receipt has its own address, `/r/{paymentId}`, so a refresh or a shared link shows it again.
- **The landing.** The dashboard listens to the merchant's own `payments` rows over Supabase Realtime (the browser client, under row-level security). When a row turns confirmed, the claim lands first ("+₦500.00 received", its number and time), and the proof reads "Finding its record…" for 600ms before it resolves to the hash, block and BscScan link. The new ledger row resolves in the same tick. The balance counts up over 700ms, the row takes a green tint for 2.8s, the tab title says "+₦500.00 received · xCEPT" for 5s, and screen readers hear it. Payments that arrive close together land as one. If the balance isn't on screen (scrolled away, or the browser tab is in the background), the landing waits and plays when it comes back into view. On the counter display, "₦500.00 received" and its proof replace the QR code for 6 seconds. With reduced motion nothing moves or counts: the claim and the "Finding its record…" beat still come first, the proof replaces it 600ms later, the balance jumps to its new figure and the row holds its tint without fading.
- **Nothing missed.** Each time Realtime joins or rejoins, when the tab regains focus and when the browser comes back online, the dashboard reads today's payments again. While Realtime is down it reads them every 4 seconds, like the balance.
- **Every payment** links to its transaction on [testnet.bscscan.com](https://testnet.bscscan.com), so anyone can check it.

## Stack

- Next.js 16 (App Router, Cache Components) with TypeScript, deployed on Vercel. In Next.js 16, `proxy.ts` replaces middleware.
- Supabase for auth and Postgres (`@supabase/ssr`).
- viem for chain reads and the transfer. wagmi and TanStack Query for MetaMask in the browser.
- qrcode.react for the QR code.
- Upstash Redis for rate limiting `POST /api/pay`.
- Vitest for unit tests, Playwright (Chromium) for end-to-end tests.

Read [`AGENTS.md`](AGENTS.md) before changing code: this Next.js version differs from older ones, and its guides are in `node_modules/next/dist/docs/`.

## Run it locally

You need Node.js 20.9 or newer and the accounts from [`SETUP.md`](SETUP.md): Supabase, Upstash, MetaMask with a Demo payer account holding test cNGN and tBNB.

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

Open http://localhost:3000/login and sign in with the test merchant.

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
| `npm run demo:check` | Demo-day preflight: env filled (names only), demo wallet balances and payments left, Supabase and migrations, merchants (and a warning while sign-ups are open), Upstash, the site. Reads only. |
| `npm run demo:reset -- --merchant <id>` | Clears one merchant's test payments between sessions. Dry run unless you add `--yes`; never touches other merchants or the chain. |

### End-to-end tests

```bash
npx playwright install chromium
```

```bash
npm run e2e
```

The suite drives the sign-in page and its redirects, every customer screen and error state, the receipt and the dashboard's live landing (in normal and reduced motion), each at a phone size and a desktop size. It needs no account, no secrets and no transfer: every `POST /api/pay` is answered inside the browser by the test, and the pay flow runs on the dev-only preview route. The previews exist only under `next dev`, and Next allows one dev server per folder, so the suite reuses the dev server on port 3001 (or `E2E_PORT`) if one is running, and starts one there if not.

## Routes

| Route | Who | What |
| --- | --- | --- |
| `/` | Public | Sends merchants to `/dashboard` (and so to `/login` when signed out) |
| `/login` | Public | Merchant sign-in |
| `/signup` | Public | A new merchant opens a shop (name, area, email, password) |
| `/auth/callback` | Public | Where the sign-up confirmation email's link lands; signs the merchant in |
| `/dashboard` | Signed-in merchant | Wallet, balance, QR code, latest payment and today's ledger, demo wallet |
| `/dashboard/counter` | Signed-in merchant | Full-screen QR code for the counter |
| `GET /api/balance` | Signed-in merchant | The saved wallet's test cNGN balance and the block it was read at |
| `/pay/{merchantId}` | Public | The customer's pay page: amount, demo PIN, sending steps |
| `/r/{paymentId}` | Public | A confirmed payment's receipt |
| `POST /api/pay` | Public | Sends test cNGN from the Demo payer to a merchant (see below) |
| `/dev/dashboard-preview?state=…` | Development only | Dashboard states with sample data; 404 in production |
| `/dev/pay-preview?state=…` | Development only | Customer states with sample data; 404 in production |

### `POST /api/pay`

```bash
curl -X POST http://localhost:3000/api/pay -H 'Content-Type: application/json' \
  -d '{"merchantId":"<merchant id>","amount":"100","pin":"<DEMO_PIN>","idempotencyKey":"'"$(uuidgen)"'"}'
```

Body: `merchantId`, `amount` (naira as a string, up to `MAX_AMOUNT_NAIRA`), `pin` (four digits) and `idempotencyKey` (8–200 letters, digits, `-` or `_`; the pay page makes a UUID once per attempt). In order, the route:

1. validates the body;
2. rate-limits the visitor with Upstash: 5 a minute and 40 a day per IP (hashed), wrong PINs included;
3. checks the PIN against `DEMO_PIN` in constant time;
4. checks the cap;
5. looks up the merchant's saved wallet;
6. answers a repeated `idempotencyKey` from its first payment, so a retry never pays twice;
7. checks the demo wallet has the test cNGN and the tBNB for gas;
8. records a `pending` payment;
9. takes the payer lock, a lease row in Postgres, so two payments never sign at once on any server instance;
10. checks the wallet again, signs, saves the transaction hash on the row, then broadcasts;
11. waits for the receipt and marks the payment `confirmed` (hash, block, time) or `failed`.

It answers `{ paymentId, hash, explorer }` only once the transfer is confirmed. With `Accept: application/x-ndjson` a new payment streams one JSON line per step instead (`accepted`, `sent`, then `confirmed` or `error`); the pay page uses that for its steps.

Errors are `{ code, error }`, plus `paymentId`, `hash` and `explorer` once a payment exists:

| Code | Status | Meaning |
| --- | --- | --- |
| `INVALID_REQUEST` | 400 | Body isn't valid |
| `RATE_LIMITED` | 429 | Too many attempts; see `Retry-After` |
| `WRONG_PIN` | 403 | Not the demo PIN |
| `OVER_CAP` | 422 | Above `MAX_AMOUNT_NAIRA` |
| `UNKNOWN_MERCHANT` | 404 | No such merchant |
| `NO_WALLET` | 409 | The merchant hasn't saved a wallet |
| `DEMO_WALLET_EMPTY` | 503 | Not enough test cNGN or tBNB in the Demo payer |
| `KEY_REUSED` | 422 | That key belongs to a different payment |
| `IN_PROGRESS` | 409 | The first request with this key hasn't sent yet |
| `BUSY` | 503 | Another payment held the lock for 15 s |
| `TX_FAILED` | 502 | Not sent, or reverted |
| `NOT_CONFIRMED` | 504 | Sent, no receipt in time; retry with the same key to check again |
| `CHAIN_UNAVAILABLE`, `DB_UNAVAILABLE` | 502 | BSC Testnet or Supabase didn't answer |
| `RATE_LIMIT_UNAVAILABLE` | 503 | Upstash didn't answer; payments stop rather than run unlimited |
| `MISCONFIGURED` | 500 | A server env var is missing; the log names it |

Without the Upstash variables, development skips the rate limit with one warning; production refuses to pay (`MISCONFIGURED`). The log never holds the PIN or the request body.

### Customer preview

With `npm run dev` running, open `/dev/pay-preview?state=…` to see each customer screen with sample data: `pay`, `amount`, `over-cap`, `pin`, `wrong-pin`, `sending`, `sending-sent`, `sending-confirmed`, `receipt`, `receipt-missing`, `wallet-empty`, `rate-limited`, `busy`, `not-sent`, `not-confirmed`, `lost-connection`, `rpc-down`, `not-found`, `no-wallet`, `unavailable`, `loading`. Nothing there sends a request, except `live`, which runs the real flow against `/api/pay` with a sample merchant.

### Dashboard preview

With `npm run dev` running, open `/dev/dashboard-preview` to see the dashboard without signing in. Change `?state=` to see each state: `dashboard`, `connect`, `connecting`, `wrong-network`, `empty`, `low`, `mismatch`, `not-connected`, `statuses`, `errors`, `loading`, `counter`, `counter-locked`, `live`, `live-saved`, `landing`, `counter-landing`.

`landing` and `counter-landing` run the real feed and landing with no Supabase: **Simulate a confirmed payment** (or **Two, close together**) lands a sample payment. Add `&beat=8000` to hold the "Finding its record…" beat long enough for a screenshot, and `&capture=1` to make the spinners finite for a motion capture.

### Watch a live payment land

1. Fill in `DEMO_PIN` (four digits) and `NEXT_PUBLIC_SITE_URL` (`http://localhost:3001` for a dev server on port 3001) in `.env.local`, then restart `npm run dev`.
2. Apply both migrations in `supabase/migrations/` in the Supabase SQL editor, if you haven't.
3. Window one: sign in at `/login`, open `/dashboard` and connect MetaMask, so the shop has a saved wallet.
4. Window two, side by side: open the pay page (**Copy pay link** on the QR card), pick ₦100 and type the demo PIN.
5. Watch window one. The row appears as "Sending…", then the payment lands: the claim, then its proof a beat later, and the balance counts up. Switch window one to **Counter display** to see the large "received" overlay instead.

## Project layout

```
app/
  page.tsx                 redirects to /dashboard
  login/                   sign-in page and server action
  signup/                  sign-up page and server action
  auth/callback/           confirmation link → session
  dashboard/               merchant dashboard
    page.tsx, counter/     the two tabs
    actions.ts             saves the wallet address (server action)
    providers.tsx          wagmi + TanStack Query
    _wallet/               MetaMask connect flow and live balance
    _live/                 Realtime feed, landing queue wiring, live pair, ledger and counter
    _ui/                   presentational pieces
  api/balance/             merchant's on-chain balance
  api/pay/                 the payment route
  pay/[merchantId]/        customer pay page
  pay/_ui/                 pay flow, receipt, notices (client)
  r/[paymentId]/           receipt page
  dev/dashboard-preview/   development-only previews
  dev/pay-preview/
lib/
  chain.ts                 viem clients, token reads, Demo payer
  merchant.ts, payee.ts    merchant lookups
  payments.ts              today's payments (the server's first read)
  live-payments.ts         Realtime rows: what lands, and the pair/ledger view
  landing.ts               the landing queue, beats and count-up (timer-driven, tested)
  payment-record.ts        payment rows and the payer lock
  pay-errors.ts            /api/pay error codes, shared with the pay page
  pin.ts, rate-limit.ts    demo PIN check, Upstash limits
  public-pages.ts          pay page and receipt lookups
  wallet*.ts, format.ts …  pure helpers, each with a .test.ts
  supabase/                server, browser, admin and proxy clients
supabase/                  SQL migrations and database setup
scripts/check-wallet.mjs   npm run wallet
scripts/demo-check.mjs     npm run demo:check (preflight)
scripts/demo-reset.mjs     npm run demo:reset (clear one merchant's payments)
e2e/                       Playwright tests (npm run e2e)
proxy.ts                   refreshes the Supabase session on each request
```

## Security notes

- `PAYER_PRIVATE_KEY`, `SUPABASE_SECRET_KEY`, `UPSTASH_REDIS_REST_TOKEN` and `DEMO_PIN` are server-only secrets. Only variables starting with `NEXT_PUBLIC_` reach the browser.
- Sign-ups are on while testing on testnet: anyone can open a shop at `/signup` and be paid test cNGN by the demo wallet, bounded by the ₦500 cap, the rate limit and the float. `npm run demo:check` lists every merchant so an unexpected one stands out. Turn sign-ups off in Supabase before anything beyond testnet (see [`supabase/README.md`](supabase/README.md)).
- Errors are logged by name only, never with request bodies, PINs, keys or environment values.
- The demo PIN is printed on the pay screen on purpose; the rate limit, the ₦500 cap and the demo wallet's small float are what bound the damage. Each customer page reads only what a security-definer function returns: the shop's name, area and whether it has a wallet, and a confirmed payment's receipt fields.

## Design

The UI follows the clickable concept and `DESIGN.md`, which sit next to this repo in the project folder rather than in it: Geist 400 and 600, Geist Mono only for on-chain proof (hashes, blocks), and a single green.

Accessibility, checked in phase 7 at 390, 768 and 1440 px: text contrast is at least 4.5:1 (impeccable's detector found no low-contrast text); every control has a visible green focus ring; the amount and PIN keypads work from a keyboard (digits, Backspace, Enter to continue, Escape to go back); the amount, the PIN's progress ("2 of 4 digits entered"), errors and each landing are announced to screen readers; every control on the customer's phone answers a touch at least 44 px square; and with reduced motion nothing moves or counts, while every state (the "Finding its record…" beat included) still shows.
