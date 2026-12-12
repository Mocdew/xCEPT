import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type {
  ChargeNote,
  ChargeRecord,
  ChargeStatus,
  Database,
  PaymentRecord,
} from "@/lib/supabase/database.types";

/**
 * Counter checkout: the shop sets an amount, and the customer pays exactly
 * that charge. Every charge has a short reference ("X7K2") and an exact
 * amount in token units with a unique tail below one kobo (₦500 is sent as
 * 500.000137 test cNGN), so a payment can be tied to its charge whichever way
 * it came: the pay page names the charge, and a transfer from any wallet
 * app is matched by its exact amount.
 *
 * The server's reads and writes go through the admin client (secret key).
 * Every function takes the client, so tests pass a stub.
 */

type Client = SupabaseClient<Database>;

/** 32 letters and digits without 0/O and 1/I, so a reference reads aloud. Matches the table's check. */
export const REFERENCE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** How long a counter QR code can be paid. */
export const CHARGE_TTL_MS = 15 * 60_000;
/** Open charges one shop may have at once (several tills, a queue), so no one can flood a shop. */
export const MAX_OPEN_CHARGES = 20;
/** The most a counter charge can be: five digits on the keypad, and far under 2^53 units. */
export const MAX_CHARGE_NAIRA = 99_999;
/** A transfer matched by amount to a charge that expired this long ago still counts (as late). */
const LATE_MATCH_MS = 24 * 60 * 60_000;

const COLUMNS = "id, merchant_id, reference, amount_kobo, amount_units, status, created_at, expires_at, paid_at";
const PAYMENT_COLUMNS =
  "id, number, merchant_id, amount_kobo, status, tx_hash, block_number, idempotency_key, created_at, confirmed_at, charge_id, reference, charge_note";

export class ChargeStoreError extends Error {
  constructor(stage: string, code: string | undefined) {
    super(`${stage} failed: ${code ?? "unknown"}`);
    this.name = "ChargeStoreError";
  }
}

type Random = (n: number) => number;
/** A uniform whole number in [0, n), from the platform's secure random source. */
const secureRandom: Random = (n) => {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] % n;
};

export function makeReference(random: Random = secureRandom): string {
  let ref = "";
  for (let i = 0; i < 4; i++) ref += REFERENCE_ALPHABET[random(REFERENCE_ALPHABET.length)];
  return ref;
}

/** Token units in one kobo: 10^4 for a 6-decimal token. */
export function unitsPerKobo(decimals: number): bigint {
  return decimals > 2 ? BigInt(10) ** BigInt(decimals - 2) : BigInt(1);
}

/**
 * The exact units to send for `amountKobo`: its value plus a tail of 1 to
 * (one kobo − 1) units, so it still rounds down to the same kobo. A token with
 * 2 decimals or fewer has no room for a tail (0); its charges match by id only.
 */
export function chargeUnits(amountKobo: bigint, decimals: number, random: Random = secureRandom): bigint {
  const perKobo = unitsPerKobo(decimals);
  const tail = perKobo > BigInt(1) ? BigInt(1 + random(Number(perKobo) - 1)) : BigInt(0);
  return amountKobo * perKobo + tail;
}

/** Can this charge still be paid right now? */
export function isPayable(charge: Pick<ChargeRecord, "status" | "expires_at">, now: number): boolean {
  return charge.status === "open" && Date.parse(charge.expires_at) > now;
}

/** Mark the shop's charges that ran out as expired, so their exact amounts can be used again. */
export async function expireStaleCharges(client: Client, merchantId: string, now: Date): Promise<void> {
  const { error } = await client
    .from("charges")
    .update({ status: "expired" })
    .eq("merchant_id", merchantId)
    .eq("status", "open")
    .lt("expires_at", now.toISOString());
  if (error) throw new ChargeStoreError("expire charges", error.code);
}

export type CreateChargeResult = { kind: "created"; charge: ChargeRecord } | { kind: "too_many" };

export async function createCharge(
  client: Client,
  input: { merchantId: string; amountKobo: number; decimals: number; now?: Date; random?: Random },
): Promise<CreateChargeResult> {
  const now = input.now ?? new Date();
  const random = input.random ?? secureRandom;
  await expireStaleCharges(client, input.merchantId, now);

  const { count, error: countError } = await client
    .from("charges")
    .select("id", { count: "exact", head: true })
    .eq("merchant_id", input.merchantId)
    .eq("status", "open");
  if (countError) throw new ChargeStoreError("count charges", countError.code);
  if ((count ?? 0) >= MAX_OPEN_CHARGES) return { kind: "too_many" };

  // A clash on the reference, or on an open charge's exact amount: draw again.
  for (let attempt = 0; attempt < 8; attempt++) {
    const { data, error } = await client
      .from("charges")
      .insert({
        merchant_id: input.merchantId,
        reference: makeReference(random),
        amount_kobo: input.amountKobo,
        // Safe: at most MAX_CHARGE_NAIRA's worth, far below 2^53.
        amount_units: Number(chargeUnits(BigInt(input.amountKobo), input.decimals, random)),
        status: "open",
        created_at: now.toISOString(),
        expires_at: new Date(now.getTime() + CHARGE_TTL_MS).toISOString(),
      })
      .select(COLUMNS)
      .single();
    if (!error && data) return { kind: "created", charge: data };
    if (error?.code !== "23505") throw new ChargeStoreError("create charge", error?.code);
  }
  throw new ChargeStoreError("create charge", "no free reference");
}

export async function findCharge(client: Client, id: string): Promise<ChargeRecord | null> {
  const { data, error } = await client.from("charges").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new ChargeStoreError("find charge", error.code);
  return data;
}

/** The first payment that paid this charge, for "already paid" and its receipt. */
export async function findChargePayment(client: Client, chargeId: string): Promise<PaymentRecord | null> {
  const { data, error } = await client
    .from("payments")
    .select(PAYMENT_COLUMNS)
    .eq("charge_id", chargeId)
    .eq("status", "confirmed")
    .order("number", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw new ChargeStoreError("find charge payment", error.code);
  return data;
}

/**
 * The charge a transfer of exactly `units` pays: the shop's open charge for
 * that amount, or else one that expired within the last day (paid late).
 */
export async function findChargeByUnits(
  client: Client,
  merchantId: string,
  units: bigint,
  now: Date,
): Promise<ChargeRecord | null> {
  const { data, error } = await client
    .from("charges")
    .select(COLUMNS)
    .eq("merchant_id", merchantId)
    .eq("amount_units", Number(units))
    .in("status", ["open", "expired"])
    .gte("created_at", new Date(now.getTime() - LATE_MATCH_MS).toISOString())
    .order("created_at", { ascending: false })
    .limit(5);
  if (error) throw new ChargeStoreError("match charge", error.code);
  const rows = data ?? [];
  return rows.find((c) => c.status === "open") ?? rows[0] ?? null;
}

/**
 * How a transfer of `units` at `at` meets a charge: the charge's new status,
 * and the payment's note (null when it paid exactly, in time).
 */
export function settleOutcome(
  charge: Pick<ChargeRecord, "status" | "amount_units" | "expires_at">,
  units: bigint,
  at: Date,
): { status: ChargeStatus; note: ChargeNote | null } {
  if (charge.status !== "open" && charge.status !== "expired") return { status: charge.status, note: "duplicate" };
  const want = BigInt(charge.amount_units);
  const status: ChargeStatus = units < want ? "underpaid" : units > want ? "overpaid" : "paid";
  if (status !== "paid") return { status, note: status };
  return { status, note: at.getTime() > Date.parse(charge.expires_at) ? "late" : null };
}

/**
 * Tie a confirmed payment to the charge it paid: settle the charge (only the
 * first payment does), and copy its reference and the note onto the payment.
 * Safe to repeat: a payment already tied to a charge is returned as it is.
 */
export async function linkPaymentToCharge(
  client: Client,
  input: { payment: PaymentRecord; charge: ChargeRecord; units: bigint; at: Date },
): Promise<PaymentRecord> {
  const { payment, charge, units, at } = input;
  if (payment.charge_id) return payment;

  const outcome = settleOutcome(charge, units, at);
  const status = outcome.status;
  let note = outcome.note;
  if (note !== "duplicate") {
    // Only one payment settles a charge; if another got there first, this one paid it twice.
    const { data, error } = await client
      .from("charges")
      .update({ status, paid_at: at.toISOString() })
      .eq("id", charge.id)
      .in("status", ["open", "expired"])
      .select("id");
    if (error) throw new ChargeStoreError("settle charge", error.code);
    if (!data || data.length === 0) note = "duplicate";
  }

  const { data, error } = await client
    .from("payments")
    .update({ charge_id: charge.id, reference: charge.reference, charge_note: note })
    .eq("id", payment.id)
    .is("charge_id", null)
    .select(PAYMENT_COLUMNS)
    .maybeSingle();
  if (error) throw new ChargeStoreError("link payment", error.code);
  // Null: another request linked it a moment ago; read what it wrote.
  if (data) return data;
  const { data: again, error: readError } = await client
    .from("payments")
    .select(PAYMENT_COLUMNS)
    .eq("id", payment.id)
    .single();
  if (readError || !again) throw new ChargeStoreError("read linked payment", readError?.code);
  return again;
}

/**
 * Find the charge a confirmed payment paid, and tie them together. The pay
 * page names its charge (`chargeId`); a transfer from any wallet app is
 * matched by its exact amount. Returns the payment as it now is (unchanged
 * when it paid no charge).
 */
export async function linkTransfer(
  client: Client,
  input: { payment: PaymentRecord; merchantId: string; chargeId?: string | null; units: bigint; at: Date },
): Promise<PaymentRecord> {
  const { payment } = input;
  if (payment.charge_id || payment.status !== "confirmed" || payment.merchant_id !== input.merchantId) return payment;

  let charge: ChargeRecord | null = null;
  if (input.chargeId) {
    charge = await findCharge(client, input.chargeId);
    if (charge && charge.merchant_id !== input.merchantId) charge = null;
  }
  charge ??= await findChargeByUnits(client, input.merchantId, input.units, input.at);
  if (!charge) return payment;
  return linkPaymentToCharge(client, { payment, charge, units: input.units, at: input.at });
}
