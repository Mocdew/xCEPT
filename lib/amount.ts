import { parseUnits } from "viem";
import { z } from "zod";

/**
 * Plain decimal naira: digits, optionally a point and one or two more digits.
 * No sign, no exponent ("1e3"), no spaces, no leading zeros ("007").
 */
const DECIMAL_NAIRA = /^(0|[1-9]\d{0,11})(\.\d{1,2})?$/;

/** Naira → kobo as a bigint, without ever going through `Number`. */
function toKobo(naira: string): bigint {
  return parseUnits(naira, 2);
}

/**
 * Schema for the `amount` field of a payment: a decimal string, more than 0,
 * at most 2 decimal places, and at most `maxNaira`.
 *
 * `maxNaira` is a string (straight from the env var) so the cap comparison
 * stays in integer kobo too.
 */
export function amountSchema(maxNaira: string) {
  if (!DECIMAL_NAIRA.test(maxNaira)) {
    throw new Error("MAX_AMOUNT_NAIRA must be a plain decimal number of naira");
  }
  const maxKobo = toKobo(maxNaira);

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

/** Request body for `POST /api/pay`: `{ merchantId, amount }`. */
export function payBodySchema(maxNaira: string) {
  return z.object({ merchantId: merchantIdSchema, amount: amountSchema(maxNaira) });
}
