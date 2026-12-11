// npm run demo:check
//
// The preflight before a demo. Reads .env.local (or the shell's environment,
// so it can check a Vercel env pulled with `vercel env pull`) and checks:
//   1. every variable is filled and shaped right (names only, never values);
//   2. the demo wallet has test cNGN and tBNB, and how many full-size payments
//      are left;
//   3. Supabase answers, both migrations are applied, every merchant (with a
//      warning while sign-ups are open) and which have a saved wallet;
//   4. Upstash answers;
//   5. the site at NEXT_PUBLIC_SITE_URL answers (what the QR code opens).
// Exit 0: ready (warnings allowed). Exit 1: something will break a payment.
// Reads only; it never writes, signs or sends anything.

import { createClient } from "@supabase/supabase-js";
import { createPublicClient, fallback, formatUnits, http, isAddress, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

import { checkEnv, paymentsLeft } from "./demo-lib.mjs";

const env = process.env;
const v = (name) => env[name]?.trim() ?? "";
const results = [];
const mark = { ok: "✓", warn: "!", fail: "✗", skip: "-" };

function report(level, text) {
  results.push(level);
  console.log(`  ${mark[level]} ${text}`);
}
const short = (msg) => String(msg ?? "unknown error").split("\n")[0].slice(0, 160);
const timeout = (ms) => AbortSignal.timeout(ms);

// ---------- 1. Environment ----------
console.log("Environment (.env.local; names only)");
const envReport = checkEnv(env);
for (const r of envReport) report(r.level, `${r.name.padEnd(38)} ${r.note}`);
const envOk = (name) => envReport.find((r) => r.name === name)?.level !== "fail";

// ---------- 2. Demo wallet ----------
console.log("\nDemo wallet on BNB Smart Chain Testnet");
if (!envOk("PAYER_PRIVATE_KEY") || !isAddress(v("CNGN_TOKEN_ADDRESS"))) {
  report("skip", "skipped: PAYER_PRIVATE_KEY or CNGN_TOKEN_ADDRESS isn't set");
  results.push("fail");
} else {
  const key = v("PAYER_PRIVATE_KEY").startsWith("0x") ? v("PAYER_PRIVATE_KEY") : `0x${v("PAYER_PRIVATE_KEY")}`;
  const { address } = privateKeyToAccount(key);
  const decimals = Number(v("CNGN_DECIMALS") || 6);
  const cap = Number(v("MAX_AMOUNT_NAIRA") || 500);
  const token = v("CNGN_TOKEN_ADDRESS");
  const rpcs = [v("RPC_URL"), "https://data-seed-prebsc-2-s1.bnbchain.org:8545", "https://bsc-testnet-rpc.publicnode.com"].filter(
    (u, i, all) => u && all.indexOf(u) === i,
  );
  const client = createPublicClient({ chain: bscTestnet, transport: fallback(rpcs.map((u) => http(u, { timeout: 10_000 }))) });
  const abi = parseAbi(["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)"]);
  try {
    const [cngn, tbnb, gasPrice, block] = await Promise.all([
      client.readContract({ address: token, abi, functionName: "balanceOf", args: [address] }),
      client.getBalance({ address }),
      client.getGasPrice(),
      client.getBlockNumber(),
    ]);
    // A transfer's gas, estimated as a 1-unit transfer to itself; 65,000 if that can't be estimated.
    let gas = 65_000n;
    if (cngn > 0n) {
      gas = await client
        .estimateContractGas({ address: token, abi, functionName: "transfer", args: [address, 1n], account: address })
        .then((g) => (g * 12n) / 10n)
        .catch(() => 65_000n);
    }
    const left = paymentsLeft({ cngnUnits: cngn, decimals, capNaira: cap, tbnbWei: tbnb, gasPerPayment: gas, gasPriceWei: gasPrice });
    console.log(`    address ${address} (public; check it on testnet.bscscan.com)`);
    console.log(`    read at block ${block.toLocaleString("en-US")}`);
    report(cngn > 0n ? "ok" : "fail", `test cNGN ${Number(formatUnits(cngn, decimals)).toLocaleString("en-US")}`);
    report(tbnb > 0n ? "ok" : "fail", `tBNB ${Number(formatUnits(tbnb, 18)).toFixed(5)}`);
    const gasLeft = Number.isFinite(left.byGas) ? left.byGas.toLocaleString("en-US") : "many";
    const line = `${left.left} more ₦${cap.toLocaleString("en-US")} payment(s) (cNGN covers ${left.byCngn}, gas covers ${gasLeft})`;
    report(left.left >= 6 ? "ok" : left.left >= 2 ? "warn" : "fail", line);
    if (left.byCngn < 6) console.log("    Top up: claim 5,000 test cNGN at https://cngn.co/faucet (see RUNBOOK.md).");
    if (Number.isFinite(left.byGas) && left.byGas < 20) console.log("    Top up tBNB from the Chainstack BSC Testnet faucet (see RUNBOOK.md).");
  } catch (err) {
    report("fail", `couldn't read BSC Testnet: ${short(err?.shortMessage ?? err?.message)}`);
  }
}

// ---------- 3. Supabase ----------
console.log("\nSupabase");
const sbUrl = v("NEXT_PUBLIC_SUPABASE_URL");
if (!envOk("NEXT_PUBLIC_SUPABASE_URL") || !envOk("SUPABASE_SECRET_KEY") || !envOk("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY")) {
  report("skip", "skipped: the Supabase variables aren't all set");
  results.push("fail");
} else {
  const opts = { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (u, i) => fetch(u, { ...i, signal: timeout(10_000) }) } };
  const admin = createClient(sbUrl, v("SUPABASE_SECRET_KEY"), opts);
  const anon = createClient(sbUrl, v("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), opts);
  const missing = (e) => e && (e.code === "42P01" || e.code === "PGRST205" || e.code === "PGRST202" || /does not exist|Could not find/i.test(e.message));
  try {
    const merchants = await admin.from("merchants").select("id, name, wallet_address");
    if (merchants.error) {
      report("fail", missing(merchants.error)
        ? "migration 1 (20261211120000_merchants_and_payments.sql) isn't applied: no merchants table"
        : `couldn't read merchants: ${short(merchants.error.message)}`);
    } else {
      report("ok", "reachable with the secret key");
      const payments = await admin.from("payments").select("id", { count: "exact", head: true });
      report(payments.error ? "fail" : "ok", payments.error
        ? `payments table: ${short(payments.error.message)}`
        : `migration 1 applied (merchants, payments; ${payments.count ?? 0} payment rows)`);

      const lock = await admin.from("payer_lock").select("holder", { head: true, count: "exact" });
      const receipt = await anon.rpc("get_public_receipt", { payment_id: "00000000-0000-4000-8000-000000000000" });
      let hasWalletColumn = null;
      const first = merchants.data[0];
      if (first) {
        const pm = await anon.rpc("get_public_merchant", { merchant_id: first.id });
        hasWalletColumn = !pm.error && Array.isArray(pm.data) && pm.data[0] ? "has_wallet" in pm.data[0] : pm.error ? false : null;
      }
      if (lock.error || receipt.error || hasWalletColumn === false) {
        report("fail", "migration 2 (20261211150000_customer_flow.sql) isn't applied: the pay page will say payments aren't working");
      } else {
        report(hasWalletColumn === null ? "warn" : "ok",
          hasWalletColumn === null ? "migration 2 applied (pay-page lookup not checked: no merchants yet)" : "migration 2 applied (pay page, receipt, payer lock)");
      }

      const withWallet = merchants.data.filter((m) => m.wallet_address);
      report(withWallet.length ? "ok" : "fail",
        `${merchants.data.length} merchant(s), ${withWallet.length} with a saved wallet${withWallet.length ? "" : ": sign in and Connect MetaMask"}`);
      for (const m of merchants.data) console.log(`    ${m.id}  ${m.name}${m.wallet_address ? "" : "  (no wallet)"}`);

      const pending = await admin.from("payments").select("id", { count: "exact", head: true }).eq("status", "pending");
      if (!pending.error && pending.count) report("warn", `${pending.count} payment(s) still pending; demo:reset clears them`);

      const settings = await fetch(`${sbUrl}/auth/v1/settings`, {
        headers: { apikey: v("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") },
        signal: timeout(10_000),
      }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (settings && typeof settings.disable_signup === "boolean") {
        report(settings.disable_signup ? "ok" : "warn", settings.disable_signup
          ? "sign-ups are off (only you add merchants)"
          : "sign-ups are on: anyone can open a shop and be paid test cNGN by the demo wallet; check the merchant list above");
        if (!settings.disable_signup && typeof settings.mailer_autoconfirm === "boolean") {
          report(settings.mailer_autoconfirm ? "ok" : "warn", settings.mailer_autoconfirm
            ? "Confirm email is off: new shops are signed in straight away"
            : "Confirm email is on: outside testers get their link only if custom SMTP is set up (supabase/README.md); can't be checked from here");
        }
      } else {
        report("warn", "couldn't read whether sign-ups are off; check Authentication → Sign In / Providers");
      }
    }
  } catch (err) {
    report("fail", `couldn't reach Supabase: ${short(err?.message)}`);
  }
}

// ---------- 4. Upstash ----------
console.log("\nUpstash (rate limit)");
if (!envOk("UPSTASH_REDIS_REST_URL") || !envOk("UPSTASH_REDIS_REST_TOKEN")) {
  report("fail", "skipped: not set. In production /api/pay refuses to pay without it");
} else {
  try {
    const res = await fetch(`${v("UPSTASH_REDIS_REST_URL").replace(/\/$/, "")}/ping`, {
      headers: { Authorization: `Bearer ${v("UPSTASH_REDIS_REST_TOKEN")}` },
      signal: timeout(10_000),
    });
    const body = await res.json().catch(() => null);
    report(res.ok && body?.result === "PONG" ? "ok" : "fail",
      res.ok && body?.result === "PONG" ? "reachable (PONG)" : `answered ${res.status}${res.status === 401 ? ": check the token" : ""}`);
  } catch (err) {
    report("fail", `couldn't reach Upstash: ${short(err?.message)}`);
  }
}

// ---------- 5. The site the QR code opens ----------
console.log("\nThe site (NEXT_PUBLIC_SITE_URL)");
const site = envReport.find((r) => r.name === "NEXT_PUBLIC_SITE_URL");
if (site.level === "fail") {
  report("skip", "skipped: not set");
} else {
  const origin = v("NEXT_PUBLIC_SITE_URL").replace(/\/$/, "");
  try {
    const res = await fetch(`${origin}/login`, { redirect: "manual", signal: timeout(15_000) });
    report(res.status === 200 ? "ok" : "warn", `/login answered ${res.status}`);
  } catch (err) {
    report(site.level === "warn" ? "warn" : "fail", `/login didn't answer: ${short(err?.cause?.code ?? err?.message)}`);
  }
}

// ---------- Verdict ----------
const fails = results.filter((r) => r === "fail").length;
const warns = results.filter((r) => r === "warn").length;
console.log(
  fails
    ? `\n✗ Not ready: ${fails} problem(s)${warns ? ` and ${warns} warning(s)` : ""}. RUNBOOK.md says what to do for each.`
    : `\n✓ Ready${warns ? `, with ${warns} warning(s)` : ""}.`,
);
process.exit(fails ? 1 : 0);
