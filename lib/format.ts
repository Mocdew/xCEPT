/**
 * Display formatting for the dashboard. Pure and timezone-pinned, so the
 * server render and the browser agree, and tests don't depend on the machine.
 *
 * Money is never a float here: token balances arrive as bigint base units and
 * payments as integer kobo.
 */

/** Merchants and customers are in Nigeria (UTC+1, no daylight saving). */
export const TIME_ZONE = "Africa/Lagos";

const GROUPED = new Intl.NumberFormat("en-US");
// BigInt() rather than 0n/10n literals: tsconfig targets ES2017.
const ZERO = BigInt(0);
const TEN = BigInt(10);

/** 147805402 → "147,805,402". */
export function formatInteger(value: bigint | number): string {
  return GROUPED.format(value);
}

/**
 * Token base units → "₦12,500.00". Truncates past two decimals (never rounds
 * a balance up), so the figure is never more than what's on-chain.
 */
export function formatNairaUnits(units: bigint, decimals: number): string {
  const negative = units < ZERO;
  const abs = negative ? -units : units;
  const scale = TEN ** BigInt(decimals);
  const whole = abs / scale;
  const rest = abs % scale;
  const kobo = decimals >= 2 ? rest / TEN ** BigInt(decimals - 2) : rest * TEN ** BigInt(2 - decimals);
  return `${negative ? "−" : ""}₦${GROUPED.format(whole)}.${kobo.toString().padStart(2, "0")}`;
}

/** Base units → "500.000137": the exact token amount, every decimal kept, no ₦ or grouping. */
export function exactTokenAmount(units: bigint, decimals: number): string {
  const scale = TEN ** BigInt(decimals);
  const whole = units / scale;
  const rest = (units % scale).toString().padStart(decimals, "0");
  return decimals > 0 ? `${whole}.${rest}` : whole.toString();
}

/** Integer kobo → "₦500.00". */
export function formatNairaKobo(kobo: number): string {
  return formatNairaUnits(BigInt(Math.trunc(kobo)), 2);
}

/** Token base units → whole naira, grouped, for the demo-wallet meter: "3,850". */
export function formatWholeNaira(units: bigint, decimals: number): string {
  return GROUPED.format(units / TEN ** BigInt(decimals));
}

/** "0x8f2c…9b1e": the first 6 and last 4 characters of a hash or address. */
export function shortHex(hex: string): string {
  return hex.length <= 12 ? hex : `${hex.slice(0, 6)}…${hex.slice(-4)}`;
}

/** Payment numbers are shown as four digits: 458 → "0458". */
export function formatPaymentNo(n: number): string {
  return String(n).padStart(4, "0");
}

const CLOCK = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE,
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** "2:41 PM", in Lagos time. */
export function formatClock(at: Date | string): string {
  return CLOCK.format(new Date(at));
}

const DATE = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
});

/** "11 Dec 2026, 2:43 PM", in Lagos time: the receipt's time row. */
export function formatDateTime(at: Date | string): string {
  const d = new Date(at);
  return `${DATE.format(d)}, ${CLOCK.format(d)}`;
}

/** Whole naira typed on the keypad → "₦1,250". */
export function formatNairaWhole(naira: number): string {
  return `₦${GROUPED.format(naira)}`;
}

/**
 * How long a payment took from request to confirmed receipt: "0.4s", "8.3s",
 * "12s", "1m 05s". Null when either time is missing or out of order.
 */
export function formatConfirmDuration(
  createdAt: string | null,
  confirmedAt: string | null,
): string | null {
  if (!createdAt || !confirmedAt) return null;
  const ms = Date.parse(confirmedAt) - Date.parse(createdAt);
  // Zero: a payment found on the chain, where only the block's time is known.
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const s = ms / 1000;
  if (s < 10) return `${Math.max(0.1, Math.round(s * 10) / 10).toFixed(1)}s`;
  if (s < 60) return `${Math.round(s)}s`;
  const whole = Math.round(s);
  return `${Math.floor(whole / 60)}m ${String(whole % 60).padStart(2, "0")}s`;
}

/** "just now" for under two seconds, then "5s ago", "3m ago". */
export function formatAge(ms: number): string {
  if (!Number.isFinite(ms) || ms < 2000) return "just now";
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  return `${Math.floor(m / 60)}h ago`;
}

/**
 * The instant today began in Lagos, as an ISO string, for "Today's payments".
 * Lagos is UTC+1 all year, so midnight there is 23:00 UTC the day before.
 */
export function lagosDayStart(now: Date = new Date()): string {
  const OFFSET_MS = 60 * 60 * 1000;
  const lagos = new Date(now.getTime() + OFFSET_MS);
  const midnightUtc = Date.UTC(lagos.getUTCFullYear(), lagos.getUTCMonth(), lagos.getUTCDate());
  return new Date(midnightUtc - OFFSET_MS).toISOString();
}
