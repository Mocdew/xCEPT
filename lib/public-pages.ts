import "server-only";

import { EXPLORER_TX_URL } from "@/lib/explorer";
import type { ChargeNote } from "@/lib/supabase/database.types";
import {
  formatConfirmDuration,
  formatDateTime,
  formatInteger,
  formatNairaKobo,
  formatPaymentNo,
} from "@/lib/format";
import type { AdminClient } from "@/lib/supabase/admin";

/**
 * Reads for the customer's receipt page. They run on the server with the
 * secret key and return only what a receipt shows (never the shop's owner).
 * Pure mapping from rows to what the screen shows; the client is passed in,
 * so tests pass a stub.
 */

/** Everything the receipt shows, already formatted. */
export type ReceiptView = {
  paymentId: string;
  merchantId: string;
  merchantName: string;
  amount: string;
  /** The counter charge's reference ("X7K2") when it paid one, else the payment's number ("0458"). */
  number: string;
  /** How it met its counter charge, when not exactly. */
  note: ChargeNote | null;
  time: string;
  confirmedIn: string | null;
  block: string;
  hash: string;
  explorer: string;
};

export type ReceiptLookup = { kind: "found"; receipt: ReceiptView } | { kind: "not_found" } | { kind: "unavailable" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A confirmed payment's receipt. Pending, failed and unknown payments are all "not_found". */
export async function lookUpReceipt(client: AdminClient, rawId: string): Promise<ReceiptLookup> {
  if (!UUID.test(rawId)) return { kind: "not_found" };
  const { data: row, error } = await client
    .from("payments")
    .select(
      "id, number, merchant_id, amount_kobo, tx_hash, block_number, created_at, confirmed_at, reference, charge_note, merchants(name)",
    )
    .eq("id", rawId.toLowerCase())
    .eq("status", "confirmed")
    .maybeSingle();
  if (error) {
    console.error(`[receipt] lookup failed: ${error.code ?? "unknown"}`);
    return { kind: "unavailable" };
  }
  if (!row || !row.tx_hash || row.block_number === null || !row.confirmed_at) return { kind: "not_found" };
  return {
    kind: "found",
    receipt: {
      paymentId: row.id,
      merchantId: row.merchant_id,
      merchantName: row.merchants?.name ?? "",
      amount: formatNairaKobo(row.amount_kobo),
      number: row.reference ?? formatPaymentNo(row.number),
      note: row.charge_note,
      time: formatDateTime(row.confirmed_at),
      confirmedIn: formatConfirmDuration(row.created_at, row.confirmed_at),
      block: formatInteger(row.block_number),
      hash: row.tx_hash,
      explorer: `${EXPLORER_TX_URL}${row.tx_hash}`,
    },
  };
}
