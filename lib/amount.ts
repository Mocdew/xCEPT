import { parseUnits } from "viem";
import { z } from "zod";

/**
 * Plain decimal naira: digits, optionally a point and one or two more digits.
 * No sign, no exponent ("1e3"), no spaces, no leading zeros ("007").
 */
const DECIMAL_NAIRA = /^(0|[1-9]\d{0,11})(\.\d{1,2})?$/;

/** Naira → kobo as a bigint, without ever going through `Number`. */
export function toKobo(naira: string): bigint {
  return parseUnits(naira, 2);
}

function checkMax(maxNaira: string): bigint {
  if (!DECIMAL_NAIRA.test(maxNaira)) {
    throw new Error("MAX_AMOUNT_NAIRA must be a plain decimal number of naira");
  }
  return toKobo(maxNaira);
}

/**
 * Schema for an amount's format alone: a decimal string of naira, more than 0,
 * at most 2 decimal places. The cap is checked separately (`isOverCap`), so
 * `POST /api/pay` can answer "over the cap" as its own state.
 */
export const nairaSchema = z
  .string({ error: "Amount must be a string, e.g. \"100\" or \"99.50\"" })
  .regex(DECIMAL_NAIRA, {
    error: "Amount must be a plain number with at most 2 decimal places",
    abort: true,
  })
  .refine((s) => toKobo(s) > BigInt(0), { error: "Amount must be more than 0" });

/** True when an amount already validated by `nairaSchema` is above `maxNaira`. */
export function isOverCap(amount: string, maxNaira: string): boolean {
  return toKobo(amount) > checkMax(maxNaira);
}

/**
 * Schema for the `amount` field of a payment: a decimal string, more than 0,
 * at most 2 decimal places, and at most `maxNaira`.
 *
 * `maxNaira` is a string (straight from the env var) so the cap comparison
 * stays in integer kobo too.
 */
export function amountSchema(maxNaira: string) {
  const maxKobo = checkMax(maxNaira);

  return z
    .string({ error: "Amount must be a string, e.g. \"100\" or \"99.50\"" })
    .regex(DECIMAL_NAIRA, {
      error: "Amount must be a plain number with at most 2 decimal places",
      // Stop here on a bad format: the refinements below parse the string.
      abort: true,
    })
    .refine((s) => toKobo(s) > BigInt(0), { error: "Amount must be more than 0" })
    .refine((s) => toKobo(s) <= maxKobo, {
      error: `Amount must be at most ₦${maxNaira}`,
    });
}

/** A merchant's id, as on their pay page and QR code (a Postgres uuid). */
export const merchantIdSchema = z
  .string({ error: "merchantId must be a string" })
  .trim()
  .toLowerCase()
  .pipe(z.uuid({ error: "merchantId must be a merchant id (a UUID)" }));

/**
 * One payment attempt's key, made once in the browser (a UUID) and sent again
 * on a retry, so a repeat never pays twice. The database allows 8–200 chars.
 */
export const idempotencyKeySchema = z
  .string({ error: "idempotencyKey must be a string" })
  .regex(/^[A-Za-z0-9_-]{8,200}$/, {
    error: "idempotencyKey must be 8 to 200 letters, digits, - or _",
  });

/** A counter charge's id (a Postgres uuid), from the `?c=` of a counter QR code. */
export const chargeIdSchema = z
  .string({ error: "chargeId must be a string" })
  .trim()
  .toLowerCase()
  .pipe(z.uuid({ error: "chargeId must be a charge id (a UUID)" }));

/**
 * Request body for `POST /api/pay` (the naira route): `{ merchantId, amount,
 * idempotencyKey, chargeId? }`. `chargeId` when paying a counter charge (the
 * amount must be the charge's). The cap is not part of it; see `isOverCap`.
 */
export const payRequestSchema = z.object({
  merchantId: merchantIdSchema,
  amount: nairaSchema,
  idempotencyKey: idempotencyKeySchema,
  chargeId: chargeIdSchema.optional(),
});
export type PayRequest = z.infer<typeof payRequestSchema>;
