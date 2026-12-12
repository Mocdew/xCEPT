import type { LandingItem, LandingSnapshot } from "./landing";
import { ledgerSummary, toPaymentView, type PaymentRow, type PaymentView } from "./payment-view";
import type { ChargeNote, PaymentStatus } from "./supabase/database.types";

/**
 * Today's payments as the dashboard keeps them live: the server's first read,
 * then Realtime changes and refetches merged in. Pure, so the rules about what
 * lands (and what doesn't) are tested on their own.
 */

/** The columns the dashboard reads, for the browser's refetch. */
export const PAYMENT_COLUMNS =
  "id, number, amount_kobo, status, tx_hash, block_number, created_at, confirmed_at, reference, charge_note";

/** A payment confirmed longer ago than this is history, not news: it joins the ledger without landing. */
export const STALE_LANDING_MS = 10 * 60 * 1000;

const STATUSES: readonly PaymentStatus[] = ["pending", "confirmed", "failed"];
const NOTES: readonly ChargeNote[] = ["underpaid", "overpaid", "duplicate", "late"];
const isChargeNote = (v: unknown): v is ChargeNote => typeof v === "string" && NOTES.includes(v as ChargeNote);

/**
 * A Realtime postgres_changes payload → the row it carries, or null when it
 * isn't one the ledger shows (a delete, or a malformed record).
 */
export function rowFromChange(payload: { eventType?: string; new?: unknown }): PaymentRow | null {
  if (payload.eventType !== "INSERT" && payload.eventType !== "UPDATE") return null;
  const r = payload.new as Record<string, unknown> | null | undefined;
  if (!r || typeof r !== "object") return null;
  if (typeof r.id !== "string" || typeof r.number !== "number" || typeof r.amount_kobo !== "number") return null;
  if (typeof r.status !== "string" || !STATUSES.includes(r.status as PaymentStatus)) return null;
  if (typeof r.created_at !== "string") return null;
  return {
    id: r.id,
    number: r.number,
    amount_kobo: r.amount_kobo,
    status: r.status as PaymentStatus,
    tx_hash: typeof r.tx_hash === "string" ? r.tx_hash : null,
    block_number: typeof r.block_number === "number" ? r.block_number : null,
    created_at: r.created_at,
    confirmed_at: typeof r.confirmed_at === "string" ? r.confirmed_at : null,
    reference: typeof r.reference === "string" ? r.reference : null,
    charge_note: isChargeNote(r.charge_note) ? r.charge_note : null,
  };
}

/** Pending can become confirmed or failed; those are final. A late, older copy never undoes them. */
function rank(status: PaymentStatus) {
  return status === "pending" ? 0 : 1;
}

/**
 * Where a batch of rows came from:
 * - "baseline": what the page first knew (the server render, or the first read). Nothing lands.
 * - "live": a Realtime change. A row that just became confirmed lands.
 * - "refetch": a read after focus, a reconnect or a poll. A row we knew as pending, or
 *   didn't know at all, that is now confirmed lands: Realtime missed it.
 */
export type RowSource = "baseline" | "live" | "refetch";

export function mergeRows(
  known: ReadonlyMap<string, PaymentRow>,
  incoming: readonly PaymentRow[],
  source: RowSource,
  now: number = Date.now(),
): { rows: Map<string, PaymentRow>; landed: PaymentRow[] } {
  const rows = new Map(known);
  const landed: PaymentRow[] = [];
  for (const row of incoming) {
    const prev = rows.get(row.id);
    if (prev && rank(prev.status) > rank(row.status)) continue;
    if (prev && prev.status !== "pending") continue; // final already; nothing new to show
    rows.set(row.id, row);
    if (source === "baseline" || row.status !== "confirmed") continue;
    const confirmedAt = Date.parse(row.confirmed_at ?? row.created_at);
    if (Number.isFinite(confirmedAt) && now - confirmedAt > STALE_LANDING_MS) continue;
    landed.push(row);
  }
  return { rows, landed };
}

export function toLandingItem(row: PaymentRow): LandingItem {
  return { view: toPaymentView(row), blockNumber: row.block_number };
}

/** One ledger row, with where it is in a landing. */
export type FeedRow = PaymentView & { finding: boolean; isNew: boolean };

export type FeedView = {
  rows: FeedRow[];
  /** The latest confirmed payment the merchant has seen land: the pair. */
  latest: PaymentView | null;
  /** The pair's proof is still being found. */
  latestFinding: boolean;
  summary: string;
};

/** A held row looks the way it did before it confirmed: still sending. */
function asSending(view: PaymentView): PaymentView {
  return { ...view, status: "pending", confirmIn: null, hash: null, hashShort: null, block: null, explorerUrl: null };
}

function withoutLanding({ finding, isNew, ...view }: FeedRow): PaymentView {
  void finding;
  void isNew;
  return view;
}

/**
 * What the pair and the ledger show, from the rows and the landing. The pair
 * and the rows read the same `finding` set, so they resolve together and can
 * never disagree.
 */
export function feedView(
  rows: Iterable<PaymentRow>,
  landing: Pick<LandingSnapshot, "held" | "finding" | "fresh">,
  dayStart: string,
): FeedView {
  const since = Date.parse(dayStart);
  const list = [...rows]
    .filter((r) => !(Date.parse(r.created_at) < since))
    .sort((a, b) => b.number - a.number)
    .map((r) => {
      const view = toPaymentView(r);
      const shown = landing.held.has(r.id) ? asSending(view) : view;
      return {
        ...shown,
        finding: shown.status === "confirmed" && landing.finding.has(r.id),
        isNew: landing.fresh.has(r.id),
      };
    });
  const latestRow = list.find((r) => r.status === "confirmed") ?? null;
  return {
    rows: list,
    latest: latestRow && withoutLanding(latestRow),
    latestFinding: latestRow?.finding ?? false,
    summary: ledgerSummary(list),
  };
}
