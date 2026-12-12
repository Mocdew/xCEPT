// Pure helpers for the demo-day scripts (demo-reset.mjs, demo-check.mjs).
// No network, no env reads here, so they can be unit-tested
// (scripts/demo-lib.test.ts). Nothing in this file ever returns an env value.

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Command-line flags: `--merchant <id>`, `--email <address>`, `--yes`, `--help`.
 * Both `--flag value` and `--flag=value` work. Unknown flags are errors, so a
 * typo can never fall through to a default that deletes something.
 */
export function parseArgs(argv) {
  const out = { merchant: null, email: null, yes: false, help: false, errors: [] };
  for (let i = 0; i < argv.length; i++) {
    const raw = argv[i];
    const [flag, inline] = raw.includes("=") ? [raw.slice(0, raw.indexOf("=")), raw.slice(raw.indexOf("=") + 1)] : [raw, null];
    const value = () => {
      if (inline !== null) return inline;
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) {
        out.errors.push(`${flag} needs a value`);
        return null;
      }
      i++;
      return next;
    };
    switch (flag) {
      case "--merchant":
        out.merchant = value();
        break;
      case "--email":
        out.email = value()?.trim().toLowerCase() ?? null;
        break;
      case "--yes":
      case "-y":
        out.yes = true;
        break;
      case "--help":
      case "-h":
        out.help = true;
        break;
      default:
        out.errors.push(`Unknown option ${raw}`);
    }
  }
  if (out.merchant !== null && !UUID.test(out.merchant)) out.errors.push("--merchant must be a merchant id (a UUID)");
  if (out.merchant && out.email) out.errors.push("Give --merchant or --email, not both");
  return out;
}

/** Every variable the deployed app needs. `secret` ones are server-only. */
export const ENV_VARS = [
  { name: "PAYER_PRIVATE_KEY", secret: true },
  { name: "CNGN_TOKEN_ADDRESS" },
  { name: "CNGN_DECIMALS" },
  { name: "RPC_URL" },
  { name: "MAX_AMOUNT_NAIRA" },
  { name: "NEXT_PUBLIC_SITE_URL" },
  { name: "NEXT_PUBLIC_SUPABASE_URL" },
  { name: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY" },
  { name: "SUPABASE_SECRET_KEY", secret: true },
  { name: "UPSTASH_REDIS_REST_URL" },
  { name: "UPSTASH_REDIS_REST_TOKEN", secret: true },
  { name: "NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID" },
];

const isHttpUrl = (v) => {
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
};
const isLocalHost = (host) => host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host.endsWith(".local");

/**
 * Checks each variable is filled and shaped right. Returns names and verdicts
 * only: `level` is "ok", "warn" or "fail", `note` never contains the value.
 */
export function checkEnv(env) {
  const get = (name) => (env[name] ?? "").trim();
  return ENV_VARS.map(({ name }) => {
    const v = get(name);
    if (!v && name === "NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID") {
      return { name, level: "warn", note: "empty: only browser wallets can pay, not phone wallet apps" };
    }
    if (!v) return { name, level: "fail", note: "empty" };
    switch (name) {
      case "PAYER_PRIVATE_KEY":
        return /^(0x)?[0-9a-fA-F]{64}$/.test(v)
          ? { name, level: "ok", note: "set" }
          : { name, level: "fail", note: "not a 32-byte hex key" };
      case "CNGN_TOKEN_ADDRESS":
        return /^0x[0-9a-fA-F]{40}$/.test(v)
          ? v.toLowerCase() === "0x9538f41ee9f9d5b5a9f3154f355b88f4b1372e89"
            ? { name, level: "ok", note: "the test cNGN token" }
            : { name, level: "warn", note: "not the test cNGN token from SETUP.md" }
          : { name, level: "fail", note: "not a 0x address" };
      case "CNGN_DECIMALS":
        return v === "6" ? { name, level: "ok", note: "6" } : { name, level: "warn", note: "test cNGN uses 6" };
      case "NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID":
        return /^[0-9a-f]{32}$/.test(v)
          ? { name, level: "ok", note: "set" }
          : { name, level: "fail", note: "not a 32-character Reown project ID" };
      case "MAX_AMOUNT_NAIRA":
        return /^[1-9]\d*$/.test(v) ? { name, level: "ok", note: "set" } : { name, level: "fail", note: "not a whole number" };
      case "NEXT_PUBLIC_SITE_URL": {
        if (!isHttpUrl(v)) return { name, level: "fail", note: "not an http(s) URL" };
        const u = new URL(v);
        if (isLocalHost(u.hostname)) return { name, level: "warn", note: "localhost: a phone can't open the QR code" };
        if (u.protocol !== "https:") return { name, level: "warn", note: "not https" };
        if (u.pathname !== "/" || v.endsWith("/")) return { name, level: "warn", note: "use the bare origin, no path or trailing /" };
        return { name, level: "ok", note: "a public https origin" };
      }
      case "RPC_URL":
      case "NEXT_PUBLIC_SUPABASE_URL":
      case "UPSTASH_REDIS_REST_URL":
        return isHttpUrl(v) ? { name, level: "ok", note: "set" } : { name, level: "fail", note: "not a URL" };
      default:
        return { name, level: "ok", note: "set" };
    }
  });
}

/**
 * How many full-size payments the demo wallet can still make: the smaller of
 * what its cNGN covers and what its tBNB covers in gas.
 */
export function paymentsLeft({ cngnUnits, decimals, capNaira, tbnbWei, gasPerPayment, gasPriceWei }) {
  const capUnits = BigInt(capNaira) * 10n ** BigInt(decimals);
  const byCngn = capUnits > 0n ? Number(cngnUnits / capUnits) : 0;
  const costWei = BigInt(gasPerPayment) * BigInt(gasPriceWei);
  const byGas = costWei > 0n ? Number(tbnbWei / costWei) : Number.POSITIVE_INFINITY;
  return { byCngn, byGas, left: Math.min(byCngn, byGas) };
}

/** Counts a merchant's payment rows by status, and the confirmed total in kobo. */
export function summarizePayments(rows) {
  const out = { total: rows.length, pending: 0, confirmed: 0, failed: 0, confirmedKobo: 0, first: null, last: null };
  for (const r of rows) {
    if (r.status in out) out[r.status]++;
    if (r.status === "confirmed") out.confirmedKobo += Number(r.amount_kobo);
    if (!out.first || r.created_at < out.first) out.first = r.created_at;
    if (!out.last || r.created_at > out.last) out.last = r.created_at;
  }
  return out;
}

/** 123456 kobo → "₦1,234.56" */
export function naira(kobo) {
  return `₦${(kobo / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
