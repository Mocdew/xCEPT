# xCEPT rehearsal scripts

Three ways to show xCEPT, each as a step-by-step script: a real merchant in person, a partner or regulator room, and a recorded video. Rehearse each one end to end at least once on the deployed site, with the devices you'll use on the day.

What every version must make clear, in this order:

1. **The claim.** "₦500 received" lands on the merchant's screen seconds after the customer pays.
2. **The proof.** The same payment, a beat later: its hash, its block, and a BscScan link anyone can open.
3. **The honesty.** It's a demo on BNB Smart Chain Testnet. Test cNGN, a printed demo PIN, no real money. The strip at the top of every screen says so.

## Before any session

- [ ] `npm run demo:check` passes (see [`RUNBOOK.md`](RUNBOOK.md)). At least 6 payments left in the demo wallet.
- [ ] `npm run demo:reset -- --merchant <id> --yes`, so the ledger starts at "No payments yet".
- [ ] The presenting laptop is signed in at `/dashboard`, MetaMask is connected on BSC Testnet, and the balance shows.
- [ ] The test phone opens the QR code on mobile data, and the camera app recognises it.
- [ ] The backup video is open in another window, and its BscScan link is in your notes.
- [ ] Screen brightness up, notifications off, browser zoom at 100%, other tabs closed.

## The landing moment

This is the beat every script builds to. When the customer's PIN goes in, stop talking and point at the merchant's screen. Then:

1. **The claim lands** ("+₦500.00 received", its number and time) and the balance counts up. *Say:* "There. ₦500 just arrived in the shop's own wallet."
2. **The proof resolves** a beat later. "Finding its record…" turns into "Confirmed in …s", the hash and the block. *Say:* "And that's not just our word for it. That's the transaction, on a public chain."
3. **Open the proof.** Click **View on BscScan** in the latest-payment panel (or the hash in the ledger). *Say:* "Anyone can check this, without asking us."

On BscScan (testnet.bscscan.com), point at three things, top to bottom:

- **Status: Success**, and the **Block** number, the same one the dashboard showed.
- **From** (the demo wallet) and **To**, the cNGN token contract. Then, under **ERC-20 Tokens Transferred**, the **500 cNGN** going to the shop's wallet address, the one in the wallet chip at the top right of the dashboard.
- The **timestamp**: a few seconds ago.

If BscScan shows a "checking your browser" page, wait or tick its box; it's the explorer's own protection. If BscScan is slow, the customer's receipt shows the same hash and block.

What not to say: "it's free", "it's instant settlement for real naira", "the customer needs no bank". Do say: "On mainnet the same flow would use real cNGN; this is the testnet version."

---

## Script 1: real merchants, in person

**Setting.** A shop counter or a small table. One merchant (or two), your laptop and your phone. 5 minutes. Goal: they feel what it's like to get paid this way.

**Set up.** The laptop shows the **Counter display** tab (large QR code, shop name) turned toward the merchant. Your phone is in your hand, camera ready. To show the merchant their own shop, open it beforehand at `/signup` (or let them do it with you: it takes a minute) and connect a MetaMask wallet they can see.

1. **Open (30 s).** "This is a demo of taking a payment by QR code. Everything here is test money, it says so at the top. Let me pay you ₦500."
2. **Scan (30 s).** Point your phone's camera at the counter display. Tap the link. *Say:* "No app. Just the camera."
3. **Pay (45 s).** Tap **₦500**, then **Continue**. Read the demo PIN off the screen and type it. *Say:* "In the demo the PIN is printed right here. Never your real bank PIN."
4. **The landing (60 s).** Turn to the laptop. The QR code is replaced by "₦500.00 received", a green tick and its proof line, for six seconds. *Say:* "That's it. You've been paid." Switch to **Payments**: the payment is at the top of today's ledger.
5. **The proof (60 s).** Click **View on BscScan** and walk through the three points above. *Say:* "This is your receipt, and you don't have to trust us for it."
6. **Hand it over (60 s).** Give them the phone: "Now you pay." Let them pick an amount (try ₦600: it says the demo caps at ₦500) and type the PIN wrong once ("That's not the demo PIN"). Then pay.
7. **Close.** Show the customer's receipt on the phone (number, time, block, hash). Ask: "What would you need to see before using this at the counter?"

**Afterwards.** `npm run demo:reset` before the next merchant.

## Script 2: a partner or regulator room

**Setting.** A meeting room, a screen or projector, 4 to 12 people. 10 to 15 minutes. Goal: they trust the mechanics and understand the limits.

**Set up.** Mirror the laptop to the screen at 1440px wide, the **Payments** tab open. Your phone on mobile data. If the room allows, a second laptop window with the pay page (**Copy pay link**) side by side for the people at the back, so everyone sees both sides.

1. **Frame it (1 min).** "This is a testnet demo. Test cNGN, the naira stablecoin, on BNB Smart Chain Testnet. No real money moves today, and every screen says so." Point at the strip.
2. **The merchant's view (2 min).** Walk the dashboard top to bottom: the shop name; the balance and its "read on-chain, block …" line ("this figure is read from the chain every four seconds, not from our database"); the QR card; today's payments; the demo wallet card ("this is the wallet that pays for the customer in the demo, so the customer needs no tokens or gas; it's capped at ₦500 a payment").
3. **The customer's view (2 min).** Scan the QR code with your phone, or click **Copy pay link** and open it on the second window. Show the amount screen, the ₦500 cap and the printed demo PIN. *Say:* "The PIN is printed on purpose. It's a shared demo code; the real limits are the cap, a rate limit and a small float."
4. **Pay and land (2 min).** Pay ₦500. Stop talking. Let the room watch the landing. Then the three lines from [The landing moment](#the-landing-moment).
5. **Open BscScan (2 min).** Walk through status, block, from/to, the 500 cNGN transfer and the timestamp. Copy the hash from the receipt on the phone and paste it into BscScan's search, to show it's the same.
6. **What happens when it fails (2 min).** Show one honest failure: type a wrong PIN ("That's not the demo PIN"), or ask for ₦600 (the cap). *Say:* "When something goes wrong, the screen says whether anything was sent. A retry never pays twice: each payment has its own key."
7. **Questions.** Likely ones, with short answers:
   - *Who holds the money?* The merchant's own MetaMask wallet. xCEPT never holds it.
   - *What's on-chain and what isn't?* The transfer is on-chain. The shop name, payment numbers and ledger are in our database.
   - *What about KYC, AML, refunds, mainnet?* Out of scope for this demo; it shows the payment and its proof, not a licensed product.
   - *Why a printed PIN?* So anyone can try it. It is not a security control; the ₦500 cap, the rate limit and the small demo float are.

**Afterwards.** Leave the BscScan link with them; it stays valid.

## Script 3: recorded video

**Setting.** You, alone, recording. Final cut 60 to 90 seconds. Goal: a clean backup and a shareable clip. Record on the deployed site, never `localhost`, so the URL and the BscScan link are real.

**Set up.**

- Screen recorder at 1920×1080 (or 1440×900), 60 fps if available. The laptop's browser at 100% zoom, bookmarks bar hidden.
- The phone, screen-recording at the same time (iOS and Android both have it built in), or mirrored to the laptop.
- `npm run demo:reset`, so the ledger starts empty.

**Shots.**

1. **0:00–0:08. The strip and the dashboard.** Hold on the dashboard. Voice-over: "xCEPT. A QR checkout in test cNGN, on BNB Smart Chain Testnet. Test money only."
2. **0:08–0:20. The scan.** Phone camera on the QR code, tap the link. "A customer scans with their phone camera. No app."
3. **0:20–0:35. Pay.** Tap ₦500, Continue, type the printed demo PIN. The three steps: "Demo PIN checked", "Sending test cNGN…", "Confirmed on BNB Smart Chain Testnet".
4. **0:35–0:50. The landing.** Cut to the dashboard as the claim lands and the proof resolves. Let it play in real time; don't speed it up. "₦500 received. And its proof: the hash and the block."
5. **0:50–1:10. BscScan.** Click **View on BscScan**. Hold on Success, the block, and the 500 cNGN transfer to the shop's wallet. "Anyone can check it."
6. **1:10–1:20. The receipt.** The phone's receipt: number, time, block, hash. End on the demo strip.

**Takes.** Each take is one real test payment (₦500 from the demo wallet). Plan three takes, so top up first if `demo:check` shows fewer than 6 left, and run `demo:reset` between takes so the ledger shows a single payment.

**Keep.** The final video file on the presenting laptop, and the transaction hash and BscScan link of the take you used, in your notes.
