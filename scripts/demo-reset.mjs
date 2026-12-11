// npm run demo:reset -- --merchant <id> [--yes]
// npm run demo:reset -- --email <merchant's sign-in email> [--yes]
//
// Clears one merchant's test payments between demo sessions, so the dashboard
// starts at "No payments yet". Without --yes it only shows what it would delete.
//
// - Uses SUPABASE_SECRET_KEY from .env.local (it bypasses row-level security),
//   and deletes only rows whose merchant_id is the one merchant you name.
// - Never touches other merchants, the merchant row itself, or its saved wallet.
// - Never touches the chain: test cNGN already paid stays in the merchant's
//   MetaMask wallet, and every transaction stays on BscScan.
// - Never prints a key or any other env value.

import { createClient } from "@supabase/supabase-js";

import { naira, parseArgs, summarizePayments } from "./demo-lib.mjs";

const HELP = `Clear one merchant's test payments (dry run unless --yes).

  npm run demo:reset -- --merchant <merchant id>
  npm run demo:reset -- --email <merchant's sign-in email>
  npm run demo:reset -- --merchant <merchant id> --yes

The merchant id is the last part of the pay link (Copy pay link on the dashboard).
Run it with no options to list the merchants.`;

function fail(message, code = 1) {
  console.error(`✗ ${message}`);
  process.exit(code);
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log(HELP);
  process.exit(0);
}
if (args.errors.length) fail(`${args.errors.join(". ")}.\n\n${HELP}`);

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const secret = process.env.SUPABASE_SECRET_KEY?.trim();
if (!url) fail("NEXT_PUBLIC_SUPABASE_URL is empty in .env.local");
if (!secret) fail("SUPABASE_SECRET_KEY is empty in .env.local");

const db = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

async function listMerchants() {
  const { data, error } = await db.from("merchants").select("id, name, area, wallet_address").order("created_at");
  if (error) fail(`Couldn't read merchants (${error.code ?? "error"}): ${error.message}`);
  return data;
}

async function merchantByEmail(email) {
  for (let page = 1; page < 50; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) fail(`Couldn't list users: ${error.message}`);
    const user = data.users.find((u) => u.email?.toLowerCase() === email);
    if (user) {
      const { data: m, error: e } = await db.from("merchants").select("id, name, area").eq("owner", user.id).maybeSingle();
      if (e) fail(`Couldn't read the merchant (${e.code ?? "error"}): ${e.message}`);
      if (!m) fail(`${email} has no merchant row.`);
      return m;
    }
    if (data.users.length < 200) break;
  }
  fail(`No user with the email ${email}.`);
}

if (!args.merchant && !args.email) {
  const merchants = await listMerchants();
  console.log("Name a merchant with --merchant <id> or --email <address>. Merchants:\n");
  for (const m of merchants) {
    console.log(`  ${m.id}  ${m.name}${m.area ? `, ${m.area}` : ""}${m.wallet_address ? "" : "  (no wallet yet)"}`);
  }
  if (!merchants.length) console.log("  (none)");
  process.exit(1);
}

let merchant;
if (args.email) {
  merchant = await merchantByEmail(args.email);
} else {
  const { data, error } = await db.from("merchants").select("id, name, area").eq("id", args.merchant).maybeSingle();
  if (error) fail(`Couldn't read the merchant (${error.code ?? "error"}): ${error.message}`);
  if (!data) fail(`No merchant with id ${args.merchant}. Run npm run demo:reset with no options to list them.`);
  merchant = data;
}

const { data: rows, error: readError } = await db
  .from("payments")
  .select("status, amount_kobo, created_at")
  .eq("merchant_id", merchant.id);
if (readError) fail(`Couldn't read payments (${readError.code ?? "error"}): ${readError.message}`);

const s = summarizePayments(rows);
console.log(`Merchant   ${merchant.name}${merchant.area ? `, ${merchant.area}` : ""} (${merchant.id})`);
console.log(
  `Payments   ${s.total} (${s.confirmed} confirmed, ${naira(s.confirmedKobo)}; ${s.pending} pending; ${s.failed} failed)`,
);
if (s.total) console.log(`From       ${s.first} to ${s.last}`);

if (!s.total) {
  console.log("✓ Nothing to clear.");
  process.exit(0);
}
if (s.pending) {
  console.log(`! ${s.pending} payment(s) still pending. If a customer is paying right now, wait for it to finish first.`);
}

if (!args.yes) {
  console.log(`\nDry run: nothing deleted. To delete these ${s.total} payment(s), run it again with --yes.`);
  process.exit(0);
}

const { count, error: deleteError } = await db
  .from("payments")
  .delete({ count: "exact" })
  .eq("merchant_id", merchant.id);
if (deleteError) fail(`Couldn't delete (${deleteError.code ?? "error"}): ${deleteError.message}`);

const { count: left, error: recountError } = await db
  .from("payments")
  .select("id", { count: "exact", head: true })
  .eq("merchant_id", merchant.id);
if (recountError) fail(`Deleted ${count}, but couldn't check what's left: ${recountError.message}`);
if (left) fail(`Deleted ${count}, but ${left} are still there. Run it again.`);

console.log(`✓ Deleted ${count} payment(s) for ${merchant.name}. Other merchants weren't touched.`);
console.log("  Reload the dashboard. The test cNGN already received stays in the merchant's wallet.");
