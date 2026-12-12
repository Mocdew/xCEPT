# xCEPT setup checklist (phase 1)

These are the steps only you can do: they need your accounts, your wallet or your private key. Do them in order. Each one says what to copy and where it goes.

**Phase 1 is done when** the empty app is live on Vercel (you see the "Demo · Test tokens, no real money · BNB Smart Chain Testnet" strip and the xCEPT mark) **and** the Demo payer wallet holds test cNGN and tBNB.

> **Since 2026-12-12 (wallet to wallet):** customers pay from their own wallets. The **Demo payer** below is still needed, but only as the **demo on-ramp wallet** for the simulated naira route. Phase 8 adds two things you'll need: a **customer test wallet** on your phone (step 11) and a **WalletConnect project ID** (step 12). `DEMO_PIN` goes away in phase 8.

Keep one rule throughout: **the Demo payer private key goes into Vercel's environment variables, and nowhere else.** Not into code, not into a commit, not into a chat, not into a screenshot.

---

## 1. Create the GitHub repo and push

1. On GitHub, create a new **empty** repository (no README, no .gitignore, no licence). Private is fine.
2. In a terminal, from the `app` folder:

   ```bash
   git add -A
   git commit -m "Phase 1 scaffold"
   git branch -M main
   git remote add origin https://github.com/YOUR-NAME/YOUR-REPO.git
   git push -u origin main
   ```

3. Before you push, run `git status` and check that no `.env` or `.env.local` file is listed. Only `.env.example` should appear.

## 2. Create the Vercel project

1. In Vercel, choose **Add New → Project** and import the GitHub repo.
2. Framework preset: **Next.js** (detected automatically). Leave the build settings as they are.
3. If the repo root is the `app` folder, leave **Root Directory** empty. If you pushed the whole `xCEPT` folder instead, set Root Directory to `app`.
4. You can deploy straight away; the home page needs no variables yet. You'll add them in step 9.

## 3. Create the Supabase project

1. In Supabase, create a new project. Pick the region closest to you (for Nigeria, Europe West is usually fastest). Save the database password in your password manager.
2. Open **Project Settings → API Keys** (and **Data API** for the URL) and copy:
   - **Project URL** → `NEXT_PUBLIC_SUPABASE_URL`
   - **Publishable key** (`sb_publishable_…`, or the legacy `anon` key) → `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - **Secret key** (`sb_secret_…`, or the legacy `service_role` key) → `SUPABASE_SECRET_KEY`. This one is server-only: it bypasses row-level security.
3. Create the tables and the demo shop: follow [`supabase/README.md`](supabase/README.md) (paste the migrations into the SQL Editor, then add one user so the shop's row exists).

## 4. Create the Upstash Redis database

1. In Upstash, create a **Redis** database. Pick the region nearest your Vercel functions (Vercel's default is Washington, D.C., `iad1`, so a US East region works well).
2. On the database page, under **REST API**, copy:
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN` (the normal token, not the read-only one)

## 5. Set up MetaMask: the Demo payer account and BSC Testnet

1. In MetaMask, create a **second account** and name it **Demo payer**. Use it for test tokens only, never for real money. (It's the server's demo on-ramp wallet: it pays naira-route payments only.)
2. Open the network list and switch on **Show test networks** ([MetaMask help](https://support.metamask.io/configure/networks/how-to-view-testnets-in-metamask/)).
3. Add **BNB Smart Chain Testnet**. The quickest way is [chainlist.org](https://chainlist.org) with **Include testnets** on: search "BNB Smart Chain Testnet" (chain 97) and click **Add to MetaMask**. To add it by hand instead:
   - Network name: BNB Smart Chain Testnet
   - RPC URL: `https://data-seed-prebsc-1-s1.bnbchain.org:8545`
   - Chain ID: `97`
   - Currency symbol: `tBNB`
   - Block explorer: `https://testnet.bscscan.com`
4. With Demo payer selected and BSC Testnet active, use **Import tokens** and paste `0x9538F41EE9f9d5B5A9f3154f355B88f4B1372E89`. The symbol (cNGN) and decimals (6) fill in by themselves.
5. Copy the Demo payer **address** (starts with `0x`, safe to share). You'll paste it into the faucets.

## 6. Get tBNB for gas

The Demo payer pays a tiny gas fee in tBNB for each transfer. A small amount (0.05–0.1 tBNB) covers hundreds of payments.

1. Use a BSC Testnet faucet. Chainstack's is one option ([Chainstack faucets](https://docs.chainstack.com/docs/faucets)); it may ask you to sign in.
2. Paste the Demo payer address and claim.
3. In MetaMask (BSC Testnet, Demo payer), check the tBNB balance is above zero.

## 7. Claim test cNGN

1. Open the [cNGN faucet](https://cngn.co/faucet).
2. Select BSC Testnet, paste the Demo payer address and claim. Each claim gives **5,000 test cNGN**. With the ₦500 cap, one claim covers at least ten payments.
3. In MetaMask, check the Demo payer shows 5,000 cNGN. You can also check on [testnet.bscscan.com](https://testnet.bscscan.com) by searching the address.

## 8. Export the Demo payer private key into Vercel only

1. In MetaMask, open the Demo payer account's menu → **Account details** → **Show private key**, and enter your MetaMask password.
2. Copy it, then go **straight** to Vercel: **Project → Settings → Environment Variables**.
3. Add `PAYER_PRIVATE_KEY` with the key as the value. Make sure it starts with `0x` (add it if MetaMask shows the key without it). Tick **Production**, **Preview** and **Development**, and mark it **Sensitive** if Vercel offers the option.
4. Clear your clipboard afterwards (copy any other text).

Never paste the key into code, a commit, an issue, a chat (including with Claude) or a screenshot. If it ever leaks, create a new Demo payer account and move the test tokens.

## 9. Fill in the other variables

`.env.example` lists every variable with a comment. Add each to **Vercel → Project → Settings → Environment Variables**:

| Variable | Value |
| --- | --- |
| `CNGN_TOKEN_ADDRESS` | `0x9538F41EE9f9d5B5A9f3154f355B88f4B1372E89` |
| `CNGN_DECIMALS` | `6` |
| `RPC_URL` | `https://data-seed-prebsc-1-s1.bnbchain.org:8545` |
| `DEMO_PIN` | a short PIN you choose, e.g. 4 digits (removed in phase 8) |
| `MAX_AMOUNT_NAIRA` | `500` (the naira route's cap from phase 8) |
| `NEXT_PUBLIC_SITE_URL` | the deployed URL, e.g. `https://pay.example.ng` (see below) |
| `NEXT_PUBLIC_SUPABASE_URL` | from step 3 |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | from step 3 |
| `SUPABASE_SECRET_KEY` | from step 3 |
| `UPSTASH_REDIS_REST_URL` | from step 4 |
| `UPSTASH_REDIS_REST_TOKEN` | from step 4 |
| `PAYER_PRIVATE_KEY` | already added in step 8 |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | phase 8: from step 12 |

### `NEXT_PUBLIC_SITE_URL` must be the deployed URL

The QR code on the dashboard encodes `${NEXT_PUBLIC_SITE_URL}/pay/{merchantId}`. A customer's phone opens exactly that address, so:

- **In Vercel, set it to the deployed site's public `https://` URL**, with no path and no trailing slash. Never `http://localhost:…`: a phone can't reach the laptop's localhost, and the scan opens nothing. If it's unset, the app falls back to Vercel's production domain, but set it explicitly so the code never changes under you.
- **A short custom domain is best.** The shorter the URL, the fewer modules the QR code needs, so it scans faster from across a counter, and a person can read it off the screen (`pay.example.ng/pay/…` rather than `xcept-git-main-yourteam.vercel.app/pay/…`). Add it under **Vercel → Project → Settings → Domains**, then set `NEXT_PUBLIC_SITE_URL` to it.
- It's baked in at build time (it starts with `NEXT_PUBLIC_`), so **redeploy** after changing it.
- Locally, set it to the dev server's address (`http://localhost:3001` if it runs on port 3001). Phones can't scan that; to try a phone against your laptop, use the deployed site instead.

`npm run demo:check` warns when it's localhost or not https.

Then, for local development, in the `app` folder:

```bash
cp .env.example .env.local
```

Open `.env.local` in your editor and fill in the same values. `.env.local` is git-ignored. For `PAYER_PRIVATE_KEY`, you can leave it blank locally until phase 2; when you need it, paste it into `.env.local` yourself on your own machine, never through a chat.

## 10. Deploy and check

1. In Vercel, open **Deployments** and **Redeploy** the latest one (new variables only apply to new deployments). Or push any commit.
2. Open the production URL. You should see the white "Demo" strip with an amber dot reading "Test tokens, no real money · BNB Smart Chain Testnet", and the xCEPT mark in the middle of the page.
3. Locally, `npm run dev` and open http://localhost:3000 to see the same page.

## Done when

- [ ] The Vercel production URL shows the demo strip and the xCEPT mark.
- [ ] The Demo payer holds test cNGN (5,000 after one claim).
- [ ] The Demo payer holds some tBNB for gas.
- [ ] All twelve variables are set in Vercel, and `.env.local` exists locally. `npm run demo:check` lists any that aren't.

When all four are ticked, phase 2 (proving one transfer through `/api/pay`) can start.

## 11. A customer test wallet on your phone (phase 8)

On the wallet route the customer's own wallet pays, so you need one to demo and test with. Use a fresh wallet that never holds real funds.

1. Install MetaMask or Trust Wallet on your phone and create a new wallet. Write the recovery phrase on paper; never type it anywhere else.
2. Turn on **BNB Smart Chain Testnet** (chain 97), as in step 5.
3. Add test cNGN as a token: `0x9538F41EE9f9d5B5A9f3154f355B88f4B1372E89`, 6 decimals.
4. Claim **test cNGN** from the [cNGN faucet](https://cngn.co/faucet) and a little **tBNB** (0.01 is plenty) from the faucets in step 6, with this wallet's address.
5. Check both balances show in the wallet app.

`RUNBOOK.md` → "Prepare the customer phone" covers the demo-day version.

## 12. A WalletConnect project ID (phase 8)

WalletConnect lets the pay page connect to a phone wallet from any browser, not only from inside the wallet's own browser.

1. Sign in at [cloud.reown.com](https://cloud.reown.com) (free) and create a project; name it xCEPT.
2. Copy its **Project ID**. It's public (it starts with no secret prefix and ends up in the browser).
3. Add it to Vercel as `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` and to `.env.local`, then redeploy.
4. In the project's settings, add the deployed domain to the allowed domains.
