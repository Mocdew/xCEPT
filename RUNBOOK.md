# xCEPT runbook

What to do before, during and between demos, and when something fails. The scripts for each scenario are in [`REHEARSAL.md`](REHEARSAL.md).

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
| Demo wallet | It holds test cNGN and tBNB. The line "N more ₦500 payments" is the smaller of what the cNGN covers and what the tBNB covers in gas. Below 6 is a warning, below 2 a failure. |
| Supabase | It answers, both migrations are applied, and at least one merchant has a saved wallet. Confirm email is off (otherwise `/signup` can't sign anyone in). It lists every merchant, and warns while sign-ups are open: check the list for shops you don't recognise. |
| Upstash | It answers `PONG`. Without it, production `/api/pay` refuses every payment. |
| The site | `NEXT_PUBLIC_SITE_URL/login` answers 200, so the QR code opens. |

Exit code 0 means ready (warnings allowed); 1 means a payment will fail. Then, on the real devices:

1. Open the deployed site on the presenting laptop, sign in, and check the dashboard shows the balance with its "read on-chain · BSC Testnet block …" line.
2. Scan the QR code with the phone you'll use, and check the pay page shows the shop name. Don't pay yet.
3. Check the phone's mobile data works on its own (turn its Wi-Fi off once).
4. Have the backup video open in a second window (see [Backup plan](#backup-plan)).

## Top up the demo wallet

The demo wallet (the "Demo payer" in MetaMask) pays every customer payment. Its address is printed by `npm run demo:check` and `npm run wallet`; it is public and safe to paste into faucets.

### Test cNGN: 5,000 per claim

1. Open the [cNGN faucet](https://cngn.co/faucet).
2. Choose BSC Testnet, paste the demo wallet's address and claim. Each claim gives **5,000 test cNGN**: ten ₦500 payments.
3. Run `npm run demo:check` again; the cNGN line should go up by 5,000 within a minute. The dashboard's **Demo wallet** card updates on the next page load.

Top up before every session that might run more than five payments. The dashboard warns ("Running low") once fewer than two ₦500 payments are left, and the customer sees "Demo wallet empty, try again later" when one more can't be paid. Nothing is sent in that case.

### tBNB for gas

Each payment burns a tiny amount of tBNB. 0.05 tBNB covers thousands of payments, so this is rarely the limit; `demo:check` shows how many payments the gas covers.

1. Open the Chainstack BSC Testnet faucet (listed in [Chainstack's faucets](https://docs.chainstack.com/docs/faucets); it may ask you to sign in).
2. Paste the demo wallet's address and claim.
3. If Chainstack is down or rate-limits you, the [BNB Chain testnet faucet](https://www.bnbchain.org/en/testnet-faucet) is a second source.

Never paste the demo wallet's private key anywhere except Vercel's environment variables and your own `.env.local`.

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

- `--email <sign-in email>` works in place of `--merchant`.
- It deletes only that merchant's `payments` rows, using `SUPABASE_SECRET_KEY`. Other merchants, the merchant row and its saved wallet are left alone.
- If a payment is still pending it says so: wait for it to finish, then run it again.
- Reload the dashboard afterwards.
- What it can't undo: the test cNGN already paid stays in the merchant's MetaMask wallet (the balance keeps growing across sessions), and every transfer stays on BscScan. Payment numbers keep counting up ("No. 0012" after a reset is normal).
- The rate limit (5 payments a minute, 40 a day per phone) isn't reset. For a long day of demos, use more than one phone, or clear the keys in the Upstash console (**Data Browser**, keys starting `xcept:`).

## When something fails

Payments are honest about failure: a screen says "Nothing was sent" only when nothing was, and a retry never pays twice (the payment key stays the same on **Check again**).

### BSC Testnet RPC is slow or down

**What you see.** The customer sees "BNB Smart Chain Testnet isn't answering" or "Sent, not confirmed yet". The dashboard says "Couldn't read your balance from BSC Testnet just now. Trying again every few seconds." `demo:check` fails on the demo wallet.

**What to do.**

1. The app already falls back across three public RPCs (`RPC_URL`, then two others), so a single node going down usually passes unnoticed.
2. On "Sent, not confirmed yet", tap **Check again** after ten seconds: it finds the same payment and lands it. Or open **View on BscScan**: if the transaction is there, it went through.
3. If every RPC is down, swap `RPC_URL` in Vercel for another public BSC Testnet RPC (for example `https://bsc-testnet-rpc.publicnode.com`) and redeploy. Testnet outages are usually short. If it lasts, move to the backup video.

### Supabase is down

**What you see.** The pay page says "Payments aren't working right now"; the dashboard says "Couldn't load today's payments" (the balance still reads straight from the chain); sign-in says it couldn't reach the sign-in service. `demo:check` fails on Supabase. Check [status.supabase.com](https://status.supabase.com).

**What to do.** No payment can be recorded, so none is sent. If it isn't back in a few minutes, use the backup video. A paused free-tier project also looks like this: open the Supabase dashboard and **Restore** it, then wait a minute.

### Realtime doesn't land the payment

**What you see.** The customer's receipt shows, but the dashboard doesn't play the landing.

**What to do.** The dashboard re-reads today's payments every 4 seconds while Realtime is down, and again when the window regains focus, so the payment appears within seconds anyway (without the full landing if it was missed). Click the dashboard window once. If rows never appear, reload.

### The venue's network fails

1. Customers pay on **mobile data**, not the venue Wi-Fi. Say so before the scan.
2. Put the presenting laptop on a phone hotspot. The dashboard needs only a slow connection.
3. If neither works, use the backup video.

### Other states and what they mean

| Customer sees | Cause | Do |
| --- | --- | --- |
| Too many payments from this phone | 5 a minute or 40 a day from one phone | Wait a minute, or use another phone |
| The demo wallet is busy | Two payments at once; one waited 15 s for the other | Try again |
| Demo wallet empty, try again later | Not enough test cNGN or tBNB for this payment | Top up (above) |
| Payment not sent | Refused or reverted; nothing moved | Try again; if it repeats, run `demo:check` |
| Lost the connection | The phone dropped off during the payment | **Check again** (safe, never pays twice) |
| Mama T's Kitchen can't take payments yet | The merchant has no saved wallet | Sign in and **Connect MetaMask** |
| Demo wallet empty, soon after a top-up | With sign-ups open, someone else's shop is being paid | Check the merchant list in `demo:check`; delete strangers in Supabase (**Authentication → Users**), turn sign-ups off for the session, top up |
| We couldn't find this shop | The QR code is from another deployment or an old merchant | Scan the code on the live dashboard |
| Payments aren't working right now | Supabase down, migration 2 missing, or `DEMO_PIN` empty | Run `demo:check` |

## Backup plan

A recorded video is the fallback for any failure you can't fix in two minutes.

- Record it in advance using the "Recorded video" script in [`REHEARSAL.md`](REHEARSAL.md), on the deployed site, with a real payment, so the BscScan page in it is real.
- Keep it as a local file on the presenting laptop (not streamed), muted, in a window you can switch to in one keystroke.
- Say what it is: "The testnet is having a moment, so here is the same flow recorded this morning. The transaction you'll see is on BscScan; I'll share the link after."
- Keep the transaction hash from the recording in your notes, so you can open its BscScan page live even when the app can't run.
