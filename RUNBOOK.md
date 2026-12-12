# xCEPT runbook

What to do before, during and between demos, and when something fails. The scripts for each scenario are in [`REHEARSAL.md`](REHEARSAL.md).

> **Status, 2026-12-12:** this runbook is for the wallet-to-wallet flow decided on 2026-12-12. The customer pays from their own wallet; the server's demo wallet now only stands in for the on-ramp on the simulated naira route. Until the code rewrite lands, the app still runs the older demo-PIN flow, and `demo:check` and the customer error messages below may not match yet.

**Two routes, two wallets to keep funded:**

- **Wallet route (the main one):** the **customer phone's wallet** pays. It needs test cNGN and a little tBNB. See [Prepare the customer phone](#prepare-the-customer-phone).
- **Naira route (simulated):** the **demo on-ramp wallet** (the "Demo payer" in MetaMask, held by the server) sends the test cNGN. See [Top up the demo on-ramp wallet](#top-up-the-demo-on-ramp-wallet).

Everything here is BNB Smart Chain Testnet (chain 97) and test cNGN. No real money moves, and nothing in this runbook needs a real bank account or card.

## The 10-minute preflight

Run it on the laptop you'll present from, with `.env.local` holding the same values as the deployed site (`vercel env pull .env.local` gets them):

```bash
npm run demo:check
```

It reads only, never prints a value and never sends anything. It checks:

| Section | Passes when |
| --- | --- |
| Environment | All 12 variables are filled and shaped right. `NEXT_PUBLIC_SITE_URL` is a public `https://` origin (a phone can't open `localhost`). |
| Demo on-ramp wallet | It holds test cNGN and tBNB for the naira route. The line "N more ₦500 payments" is the smaller of what the cNGN covers and what the tBNB covers in gas. Below 6 is a warning, below 2 a failure. |
| Supabase | It answers, both migrations are applied, at least one shop has a wallet (sign in on `/dashboard` to make one), and the publishable key is accepted. |
| Upstash | It answers `PONG`. Without it, production refuses naira-route payments (the wallet route doesn't need it). |
| The site | At `NEXT_PUBLIC_SITE_URL`, `/dashboard` answers 200, and `/api/payments` and the pay page load for a shop with a wallet, so the deployed site has working Supabase keys and the QR code opens. |

`demo:check` can't see the customer phone's wallet; check that by hand (below). Exit code 0 means ready (warnings allowed); 1 means a payment will fail. Then, on the real devices:

1. Open the deployed site on the presenting laptop (it opens straight to the dashboard) and check it shows the balance with its "read on-chain · BSC Testnet block …" line.
2. Scan the QR code with the customer phone, and check the pay page shows the shop name. Tap **Pay from my wallet** and check the wallet app opens on BSC Testnet with the payment filled in, then **Reject** it. Nothing is sent.
3. Check the phone's mobile data works on its own (turn its Wi-Fi off once).
4. Have the backup video open in a second window (see [Backup plan](#backup-plan)).

## Prepare the customer phone

On the wallet route the customer's own wallet pays, so the phone you hand around must hold a wallet that's ready. Do this the day before; faucets can be slow or rate-limited.

1. **Install a wallet app** that can open web pages or connect by WalletConnect: MetaMask or Trust Wallet on the phone (test Rabby's phone app before relying on it). Create a fresh wallet just for demos. Never use a wallet that holds real funds.
2. **Turn on BSC Testnet** (chain ID 97). The pay page offers to add it if it's missing, but do it in advance.
3. **Add test cNGN as a token:** contract `0x9538F41EE9f9d5B5A9f3154f355B88f4B1372E89`, symbol cNGN, 6 decimals. Otherwise the wallet may not show the balance.
4. **Get test cNGN:** claim from the [cNGN faucet](https://cngn.co/faucet) on BSC Testnet with the phone wallet's address. 5,000 per claim is ten ₦500 payments.
5. **Get tBNB for gas:** the customer pays gas on this route. 0.01 tBNB covers hundreds of payments. Use the faucets listed under [tBNB for gas](#tbnb-for-gas).
6. **Test it:** pay ₦100 to the demo shop and check it lands on the dashboard.

If a guest wants to pay from their own phone, they need the same setup. Most won't have it in the room: offer the naira route instead, or hand them the demo phone.

## Top up the demo on-ramp wallet

The demo on-ramp wallet (the "Demo payer" in MetaMask) is held by the server. It pays **only naira-route payments**, standing in for the licensed on-ramp that would convert a customer's naira into cNGN. On the wallet route it isn't involved. Its address is printed by `npm run demo:check` and `npm run wallet`; it is public and safe to paste into faucets.

### Test cNGN: 5,000 per claim

1. Open the [cNGN faucet](https://cngn.co/faucet).
2. Choose BSC Testnet, paste the demo on-ramp wallet's address and claim. Each claim gives **5,000 test cNGN**: ten ₦500 naira-route payments.
3. Run `npm run demo:check` again; the cNGN line should go up by 5,000 within a minute. The dashboard's **Demo on-ramp** card updates on the next page load.

Top up before every session that might run more than five naira-route payments. The dashboard warns ("Running low") once fewer than two ₦500 payments are left, and the customer sees "Naira route unavailable right now, pay from your wallet instead" when one more can't be paid. Nothing is sent in that case.

### tBNB for gas

Every transfer burns a tiny amount of tBNB, paid by whichever wallet sends it: the customer's wallet on the wallet route, the demo on-ramp wallet on the naira route. 0.05 tBNB covers thousands of payments, so this is rarely the limit; `demo:check` shows how many naira-route payments the gas covers.

1. Open the Chainstack BSC Testnet faucet (listed in [Chainstack's faucets](https://docs.chainstack.com/docs/faucets); it may ask you to sign in).
2. Paste the wallet's address (the customer phone's wallet or the demo on-ramp wallet) and claim.
3. If Chainstack is down or rate-limits you, the [BNB Chain testnet faucet](https://www.bnbchain.org/en/testnet-faucet) is a second source.

Never paste the demo on-ramp wallet's private key anywhere except Vercel's environment variables and your own `.env.local`. Never type the customer phone wallet's recovery phrase anywhere but the wallet app.

## Reset between sessions

Each audience should start from "No payments yet". Payments are rows in Supabase; clearing them doesn't touch the chain.

```bash
npm run demo:reset
```

With no options it lists the merchants and their ids. Then:

```bash
npm run demo:reset -- --merchant <merchant id>
```

This is a dry run: it shows how many payments that one merchant has and deletes nothing. When the count looks right:

```bash
npm run demo:reset -- --merchant <merchant id> --yes
```

- It deletes only that merchant's `payments` rows, using `SUPABASE_SECRET_KEY`. Other merchants, the merchant row and its saved wallet are left alone.
- If a payment is still pending it says so: wait for it to finish, then run it again.
- Reload the dashboard afterwards.
- What it can't undo: the test cNGN already paid stays in the merchant's wallet (the balance keeps growing across sessions, and the customer phone's wallet keeps shrinking), and every transfer stays on BscScan. Payment numbers keep counting up ("No. 0012" after a reset is normal).
- The naira route's rate limit (5 payments a minute, 40 a day per phone) isn't reset; the wallet route has none, since customers spend their own tokens. For a long day of demos, use more than one phone, or clear the keys in the Upstash console (**Data Browser**, keys starting `xcept:`).

## When something fails

Payments are honest about failure: a screen says "Nothing was sent" only when nothing was. On the wallet route, **Check again** looks up the same transaction hash rather than asking the wallet to pay again; on the naira route the payment key stays the same, so a retry never pays twice.

### BSC Testnet RPC is slow or down

**What you see.** The customer sees "BNB Smart Chain Testnet isn't answering" or "Sent, not confirmed yet", or their wallet app spins on the transfer. The dashboard says "Couldn't read your balance from BSC Testnet just now. Trying again every few seconds." `demo:check` fails on the demo on-ramp wallet.

**What to do.**

1. The app already falls back across three public RPCs (`RPC_URL`, then two others), so a single node going down usually passes unnoticed.
2. On "Sent, not confirmed yet", tap **Check again** after ten seconds: it finds the same payment and lands it. Or open **View on BscScan**: if the transaction is there, it went through.
3. If every RPC is down, swap `RPC_URL` in Vercel for another public BSC Testnet RPC (for example `https://bsc-testnet-rpc.publicnode.com`) and redeploy. Testnet outages are usually short. If it lasts, move to the backup video.

### Supabase is down

**What you see.** The pay page says "Payments aren't working right now"; the dashboard says "Couldn't load today's payments" (the balance still reads straight from the chain). `demo:check` fails on Supabase. Check [status.supabase.com](https://status.supabase.com).

**What to do.** Wallet-route payments still go through on-chain and the balance still updates, but the ledger and receipts can't record them until Supabase is back. Naira-route payments can't be recorded, so none is sent. If it isn't back in a few minutes, use the backup video. A paused free-tier project also looks like this: open the Supabase dashboard and **Restore** it, then wait a minute.

### The dashboard doesn't land the payment

**What you see.** The customer's receipt shows, but the dashboard doesn't play the landing.

**What to do.** The dashboard reads today's payments every 2 seconds and again when the window regains focus, so the payment should land within a couple of seconds. If the balance was scrolled out of view or the tab was in the background, the landing waits until it's visible again. Click the dashboard window once. If rows never appear, reload; if they still don't, `demo:check` says whether `/api/payments` answers.

### The venue's network fails

1. Customers pay on **mobile data**, not the venue Wi-Fi. Say so before the scan.
2. Put the presenting laptop on a phone hotspot. The dashboard needs only a slow connection.
3. If neither works, use the backup video.

### Other states and what they mean

| Customer sees | Cause | Do |
| --- | --- | --- |
| You cancelled it in your wallet. Nothing was sent. | The customer tapped **Reject** in their wallet | **Try again** |
| Your wallet isn't on BNB Smart Chain Testnet | The wallet is on another network | Approve the network switch the page asks for, or switch in the wallet |
| Not enough test cNGN in your wallet | The customer wallet's cNGN is below the amount | Claim from the cNGN faucet, or **Pay with naira** |
| Not enough tBNB for gas | The customer wallet has no tBNB | Claim tBNB (above), or **Pay with naira** |
| The wallet app didn't open | The phone has no supported wallet, or the link opened in the wrong app | Open the pay link from inside the wallet's own browser, or use WalletConnect |
| Too many payments from this phone | Naira route: 5 a minute or 40 a day from one phone | Wait a minute, or use the wallet route |
| The naira route is busy | Two naira-route payments at once; one waited 15 s for the other | Try again |
| Naira route unavailable right now | The demo on-ramp wallet is short of test cNGN or tBNB | Top up (above), or use the wallet route |
| Payment not sent | Refused or reverted; nothing moved | Try again; if it repeats, run `demo:check` |
| Lost the connection | The phone dropped off during the payment | **Check again** (safe, never pays twice) |
| Mama T's Kitchen can't take payments yet | The shop has no saved wallet | Open the dashboard and **Connect wallet** |
| Payments aren't working right now | The site's Supabase publishable key is wrong (or Supabase is down) | Copy the key again into Vercel, redeploy; `demo:check` checks it |
| We couldn't find this shop | The QR code is from another deployment or an old merchant | Scan the code on the live dashboard |
| Payments aren't working right now | Supabase down or a migration missing | Run `demo:check` |

## Backup plan

A recorded video is the fallback for any failure you can't fix in two minutes.

- Record it in advance using the "Recorded video" script in [`REHEARSAL.md`](REHEARSAL.md), on the deployed site, with a real wallet-route payment from the customer phone, so the wallet step and the BscScan page in it are real.
- Keep it as a local file on the presenting laptop (not streamed), muted, in a window you can switch to in one keystroke.
- Say what it is: "The testnet is having a moment, so here is the same flow recorded this morning. The transaction you'll see is on BscScan; I'll share the link after."
- Keep the transaction hash from the recording in your notes, so you can open its BscScan page live even when the app can't run.
