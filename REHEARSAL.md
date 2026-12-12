# xCEPT rehearsal scripts

> **Status, 2026-12-12:** these scripts are for the wallet-to-wallet flow decided on 2026-12-12: the customer pays from their own wallet. The rewrite has landed (wallet payments, WalletConnect and the naira route); the demo PIN is gone.

Three ways to show xCEPT, each as a step-by-step script: a real merchant in person, a partner or regulator room, and a recorded video. Rehearse each one end to end at least once on the deployed site, with the devices you'll use on the day.

What every version must make clear, in this order:

1. **Their wallet does the paying.** The customer scans, their own wallet opens with the shop, token and amount filled in, and they approve it. Nobody in the middle holds the money.
2. **The claim.** "₦500 received" lands on the merchant's screen seconds after the customer approves.
3. **The proof.** The same payment, a beat later: its hash, its block, and a BscScan link anyone can open. **From** is the customer's wallet and **To** is the shop's.
4. **The honesty.** It's a demo on BNB Smart Chain Testnet. Test cNGN, no real money; the naira route is simulated. The strip at the top of every screen says so.

## Before any session

- [ ] `npm run demo:check` passes (see [`RUNBOOK.md`](RUNBOOK.md)).
- [ ] **The customer phone is ready** (see [Prepare the customer phone](RUNBOOK.md#prepare-the-customer-phone)): a wallet app on BSC Testnet with at least ₦2,000 of test cNGN and 0.01 tBNB, test cNGN added as a token, and the wallet unlocked.
- [ ] If anyone else will pay from their own phone, have the faucet links ready, and the naira route for people who don't want to set up a wallet.
- [ ] `npm run demo:reset -- --merchant <id> --yes`, so the ledger starts at "No payments yet".
- [ ] The presenting laptop has `/dashboard` open, the shop's wallet is connected on BSC Testnet, and the balance shows.
- [ ] The customer phone opens the QR code on mobile data, the camera recognises it, and **Pay from my wallet** opens the wallet app.
- [ ] The backup video is open in another window, and its BscScan link is in your notes.
- [ ] Screen brightness up, notifications off, browser zoom at 100%, other tabs closed.

## The landing moment

This is the beat every script builds to. When the customer taps **Approve** in their wallet, stop talking and point at the merchant's screen. Then:

1. **The claim lands** ("+₦500.00 received", its number and time) and the balance counts up. *Say:* "There. ₦500 just went from the customer's wallet into the shop's wallet."
2. **The proof resolves** a beat later. "Finding its record…" turns into "Confirmed in …s", the hash and the block. *Say:* "And that's not just our word for it. That's the transaction, on a public chain."
3. **Open the proof.** Click **View on BscScan** in the latest-payment panel (or the hash in the ledger). *Say:* "Anyone can check this, without asking us."

On BscScan (testnet.bscscan.com), point at three things, top to bottom:

- **Status: Success**, and the **Block** number, the same one the dashboard showed.
- **From**: the customer's wallet, the same address shown in their wallet app. **To**: the cNGN token contract. Then, under **ERC-20 Tokens Transferred**, the **500 cNGN** going from the customer's wallet to the shop's wallet, the one in the wallet chip at the top right of the dashboard. *Say:* "Customer to shop. xCEPT isn't in the middle."
- The **timestamp**: a few seconds ago.

If BscScan shows a "checking your browser" page, wait or tick its box; it's the explorer's own protection. If BscScan is slow, the customer's receipt shows the same hash and block.

What not to say: "it's free" (the customer pays a small gas fee), "it's instant settlement for real naira", "you don't need a wallet". Do say: "On mainnet the same flow would use real cNGN; this is the testnet version. And someone with only naira would pay through a licensed on-ramp; here that part is simulated."

---

## Script 1: real merchants, in person

**Setting.** A shop counter or a small table. One merchant (or two), your laptop and the customer phone. 5 minutes. Goal: they feel what it's like to get paid this way.

**Set up.** The laptop shows the **Counter display** tab (large QR code, shop name) turned toward the merchant. The customer phone is in your hand, wallet unlocked. The demo runs one shop (Mama T's Kitchen); there's no sign-up to open another.

1. **Open (30 s).** "This is a demo of taking a payment by QR code, in cNGN, the naira stablecoin. Everything here is test money, it says so at the top. Let me pay you ₦500 from my wallet."
2. **Scan (30 s).** Point the phone's camera at the counter display. Tap the link. The pay page shows the shop's name. Tap **₦500**.
3. **Approve in the wallet (45 s).** Tap **Pay from my wallet**. The wallet app opens with the payment ready: 500 cNGN to the shop's wallet, on BSC Testnet. *Say:* "I didn't type an address or pick a token. My wallet just asks me to approve." Show the gas fee line. Tap **Approve**.
4. **The landing (60 s).** Turn to the laptop. The QR code is replaced by "₦500.00 received", a green tick and its proof line, for six seconds. *Say:* "That's it. It's in your wallet." Switch to **Payments**: the payment is at the top of today's ledger.
5. **The proof (60 s).** Click **View on BscScan** and walk through the three points above. *Say:* "This is your receipt, and you don't have to trust us for it."
6. **The naira route (45 s).** "Not everyone has cNGN. So a customer can also pay naira." Scan again, tap **Pay with naira**, show the "Simulated: no naira is collected" note, and tap **I've sent it (simulated)**. The payment lands the same way. *Say:* "In a live version, a licensed on-ramp turns the naira into cNGN. Here a demo wallet stands in for it."
7. **Close.** Show the customer's receipt on the phone (amount, time, block, hash). Ask: "What would you need to see before taking payment like this at your counter?"

**Afterwards.** `npm run demo:reset` before the next merchant.

## Script 2: a partner or regulator room

**Setting.** A meeting room, a screen or projector, 4 to 12 people. 10 to 15 minutes. Goal: they trust the mechanics and understand the limits.

**Set up.** Mirror the laptop to the screen at 1440px wide, the **Payments** tab open. The customer phone on mobile data, screen-mirrored if the room allows, so everyone sees the wallet step.

1. **Frame it (1 min).** "This is a testnet demo. Test cNGN, the naira stablecoin, on BNB Smart Chain Testnet. No real money moves today, and every screen says so." Point at the strip.
2. **The merchant's view (2 min).** Walk the dashboard top to bottom: the shop name; the balance and its "read on-chain, block …" line ("this figure is read from the chain every four seconds, not from our database"); the shop's wallet address in the chip ("the money lands here, in a wallet the shop controls"); the QR card; today's payments.
3. **The customer's view (2 min).** Scan the QR code. Show the amount screen. Tap **Pay from my wallet** and stop on the wallet's approval screen. *Say:* "The customer's own wallet. It shows the token, the shop's address, the amount and the gas fee. We can't move their money; only they can approve this."
4. **Approve and land (2 min).** Approve. Stop talking. Let the room watch the landing. Then the three lines from [The landing moment](#the-landing-moment).
5. **Open BscScan (2 min).** Walk through status, block, **from the customer's wallet to the shop's wallet**, the 500 cNGN transfer and the timestamp. Copy the hash from the receipt on the phone and paste it into BscScan's search, to show it's the same.
6. **The naira route (2 min).** Run it once. *Say:* "For someone who only has naira, the payment goes through an on-ramp that converts it to cNGN. That needs a licensed partner, so here it's simulated and labelled that way. The merchant's side is identical: cNGN lands in their wallet."
7. **What happens when it fails (1 min).** Show one honest failure: tap **Reject** in the wallet. *Say:* "The page says 'You cancelled it in your wallet. Nothing was sent.' The customer is always the one who decides."
8. **Questions.** Likely ones, with short answers:
   - *Who holds the money?* No one in between. It goes from the customer's wallet to the merchant's own wallet. xCEPT never has custody.
   - *What does the customer need?* A wallet with cNGN and a little BNB for gas. Or naira, through the on-ramp route.
   - *What's on-chain and what isn't?* Every transfer is on-chain. The shop name, payment numbers and ledger are in our database, and the dashboard checks each payment against the chain.
   - *What about KYC, AML, refunds, mainnet?* Out of scope for this demo; it shows the payment and its proof, not a licensed product. The on-ramp is where KYC would live in a live version.

**Afterwards.** Leave the BscScan link with them; it stays valid.

## Script 3: recorded video

**Setting.** You, alone, recording. Final cut 60 to 90 seconds. Goal: a clean backup and a shareable clip. Record on the deployed site, never `localhost`, so the URL and the BscScan link are real.

**Set up.**

- Screen recorder at 1920×1080 (or 1440×900), 60 fps if available. The laptop's browser at 100% zoom, bookmarks bar hidden.
- The customer phone, screen-recording at the same time (iOS and Android both have it built in), or mirrored to the laptop. The wallet's approval screen must be in the recording.
- `npm run demo:reset`, so the ledger starts empty.

**Shots.**

1. **0:00–0:08. The strip and the dashboard.** Hold on the dashboard. Voice-over: "xCEPT. A QR checkout in test cNGN, on BNB Smart Chain Testnet. Test money only."
2. **0:08–0:18. The scan.** Phone camera on the QR code, tap the link, tap ₦500. "A customer scans the shop's QR code."
3. **0:18–0:32. The wallet.** Tap **Pay from my wallet**; the wallet opens with 500 cNGN to the shop already filled in. Approve. "Their own wallet opens with the payment ready. They approve it."
4. **0:32–0:47. The landing.** Cut to the dashboard as the claim lands and the proof resolves. Let it play in real time; don't speed it up. "₦500 received, straight into the shop's wallet. And its proof."
5. **0:47–1:05. BscScan.** Click **View on BscScan**. Hold on Success, the block, and the 500 cNGN going from the customer's wallet to the shop's. "Customer to shop, nobody in the middle. Anyone can check it."
6. **1:05–1:20. The receipt and the naira line.** The phone's receipt: time, block, hash. Optional last line over the receipt: "Only have naira? It can be converted on the way in." End on the demo strip.

**Takes.** Each take is one real test payment from the customer phone's wallet (₦500 of test cNGN plus a little tBNB). Plan three takes, so make sure the customer wallet holds at least ₦2,000 of test cNGN, and run `demo:reset` between takes so the ledger shows a single payment.

**Keep.** The final video file on the presenting laptop, and the transaction hash and BscScan link of the take you used, in your notes.
