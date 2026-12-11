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
| 5 | Customer pay page `/pay/{merchantId}`: PIN, rate limit, recording payments, receipt | Next |
| 6 | Realtime: payments appear on the dashboard and counter display as they land | Later |

Until phase 5, scanning the QR code opens `/pay/…`, which doesn't exist yet. Payments are only recorded once phase 5 lands, so today's ledger stays empty unless you add rows yourself.

## How it works

- **The merchant** signs in at `/login` (Supabase email and password) and clicks **Connect MetaMask** on `/dashboard`. The app adds and switches MetaMask to BSC Testnet, then saves that address as the merchant's wallet. A server action does the save as the merchant, so row-level security applies.
- **The balance** of test cNGN in the saved wallet is read on the server (`GET /api/balance`) every 4 seconds. It works without MetaMask open.
- **The QR code** encodes `${NEXT_PUBLIC_SITE_URL}/pay/{merchantId}`. It stays locked until a wallet is saved. `/dashboard/counter` shows it full screen for the shop counter.
- **The Demo payer** is one wallet the server controls. It pays every customer payment, so customers never need tokens or gas. Its private key lives only in environment variables.
- **Every payment** links to its transaction on [testnet.bscscan.com](https://testnet.bscscan.com), so anyone can check it.

## Stack

- Next.js 16 (App Router, Cache Components) with TypeScript, deployed on Vercel. In Next.js 16, `proxy.ts` replaces middleware.
- Supabase for auth and Postgres (`@supabase/ssr`).
- viem for chain reads and the transfer. wagmi and TanStack Query for MetaMask in the browser.
- qrcode.react for the QR code.
- Upstash Redis for rate limiting (wired up in phase 5).
- Vitest for unit tests.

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
| `npm run wallet` | Prints the Demo payer's address and its cNGN and tBNB balances. Never prints the key. |

## Routes

| Route | Who | What |
| --- | --- | --- |
| `/` | Public | Placeholder with the xCEPT mark |
| `/login` | Public | Merchant sign-in |
| `/dashboard` | Signed-in merchant | Wallet, balance, QR code, latest payment and today's ledger, demo wallet |
| `/dashboard/counter` | Signed-in merchant | Full-screen QR code for the counter |
| `GET /api/balance` | Signed-in merchant | The saved wallet's test cNGN balance and the block it was read at |
| `POST /api/pay` | Public | Sends test cNGN from the Demo payer to a merchant (see below) |
| `/dev/dashboard-preview?state=…` | Development only | Dashboard states with sample data; 404 in production |

### `POST /api/pay`

```bash
curl -X POST http://localhost:3000/api/pay -H 'Content-Type: application/json' -d '{"merchantId":"<merchant id>","amount":"100"}'
```

`amount` is in naira, up to `MAX_AMOUNT_NAIRA` (500 by default). The route answers once the transfer is confirmed, with `{ hash, blockNumber, explorer }`.

Errors: 400 bad body, 404 unknown merchant, 409 merchant has no wallet yet, 500 server misconfigured, 502/503/504 chain or database trouble.

The PIN check, rate limit and payment recording arrive in phase 5. Until then, keep the deployment URL to yourself.

### Dashboard preview

With `npm run dev` running, open `/dev/dashboard-preview` to see the dashboard without signing in. Change `?state=` to see each state: `dashboard`, `connect`, `connecting`, `wrong-network`, `empty`, `low`, `mismatch`, `not-connected`, `statuses`, `errors`, `loading`, `counter`, `counter-locked`, `live`, `live-saved`.

## Project layout

```
app/
  page.tsx                 placeholder home page
  login/                   sign-in page and server action
  dashboard/               merchant dashboard
    page.tsx, counter/     the two tabs
    actions.ts             saves the wallet address (server action)
    providers.tsx          wagmi + TanStack Query
    _wallet/               MetaMask connect flow and live balance
    _ui/                   presentational pieces
  api/balance/             merchant's on-chain balance
  api/pay/                 the transfer
  dev/dashboard-preview/   development-only preview
lib/
  chain.ts                 viem clients, token reads, Demo payer
  merchant.ts, payee.ts    merchant lookups
  payments.ts              today's payments
  wallet*.ts, format.ts …  pure helpers, each with a .test.ts
  supabase/                server, browser, admin and proxy clients
supabase/                  SQL migration and database setup
scripts/check-wallet.mjs   npm run wallet
proxy.ts                   refreshes the Supabase session on each request
```

## Security notes

- `PAYER_PRIVATE_KEY`, `SUPABASE_SECRET_KEY`, `UPSTASH_REDIS_REST_TOKEN` and `DEMO_PIN` are server-only secrets. Only variables starting with `NEXT_PUBLIC_` reach the browser.
- Keep Supabase sign-ups off. Merchants are added by hand (see [`supabase/README.md`](supabase/README.md)).
- Errors are logged by name only, never with request bodies, keys or environment values.

## Design

The UI follows the clickable concept and `DESIGN.md`, which sit next to this repo in the project folder rather than in it: Geist 400 and 600, Geist Mono only for on-chain proof (hashes, blocks), and a single green.
