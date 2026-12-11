import type { PaymentStatus } from "./supabase/database.types";
import {
  formatClock,
  formatConfirmDuration,
  formatInteger,
  formatNairaKobo,
  formatPaymentNo,
  shortHex,
} from "./format";
import { EXPLORER_TX_URL } from "./explorer";

/** The columns the dashboard reads from `payments`. */
export type PaymentRow = {
  id: string;
  number: number;
  amount_kobo: number;
  status: PaymentStatus;
  tx_hash: string | null;
  block_number: number | null;
  created_at: string;
  confirmed_at: string | null;
};

/** One payment, formatted for the pair and the ledger. Serializable. */
export type PaymentView = {
  id: string;
  no: string;
  amount: string;
  amountKobo: number;
  status: PaymentStatus;
  time: string;
  /** "0.4s", or null if not confirmed (or times are missing). */
  confirmIn: string | null;
  hash: string | null;
  hashShort: string | null;
  block: string | null;
  explorerUrl: string | null;
};

const TX_HASH = /^0x[0-9a-fA-F]{64}$/;

export function toPaymentView(row: PaymentRow): PaymentView {
  // Only a well-formed hash becomes a link.
  const hash = row.tx_hash && TX_HASH.test(row.tx_hash) ? row.tx_hash : null;
  return {
    id: row.id,
    no: formatPaymentNo(row.number),
    amount: formatNairaKobo(row.amount_kobo),
    amountKobo: row.amount_kobo,
    status: row.status,
    time: formatClock(row.created_at),
    confirmIn: row.status === "confirmed" ? formatConfirmDuration(row.created_at, row.confirmed_at) : null,
    hash,
    hashShort: hash ? shortHex(hash) : null,
    block: row.block_number !== null ? formatInteger(row.block_number) : null,
    explorerUrl: hash ? `${EXPLORER_TX_URL}${hash}` : null,
  };
}

/** "5 payments · ₦1,650.00": confirmed payments only, since only they moved money. */
export function ledgerSummary(payments: PaymentView[]): string {
  const confirmed = payments.filter((p) => p.status === "confirmed");
  if (confirmed.length === 0) return "";
  const kobo = confirmed.reduce((sum, p) => sum + p.amountKobo, 0);
  return `${confirmed.length} ${confirmed.length === 1 ? "payment" : "payments"} · ${formatNairaKobo(kobo)}`;
}

/** The latest confirmed payment, for the claim-and-proof pair. Payments are newest first. */
export function latestConfirmed(payments: PaymentView[]): PaymentView | null {
  return payments.find((p) => p.status === "confirmed") ?? null;
}
