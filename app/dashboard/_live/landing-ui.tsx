"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { formatNairaKobo, lagosDayStart } from "@/lib/format";
import { countRange, countValue, heldFigure, LANDING, type LandingItem } from "@/lib/landing";
import { feedView } from "@/lib/live-payments";
import type { PaymentRow } from "@/lib/payment-view";

import { CounterView } from "../_ui/counter";
import { LedgerSkeleton } from "../_ui/shell";
import { LedgerView, PairView } from "../_ui/payments";
import { useFeed, useFeedSource } from "./feed";

/** A balance read, in kobo, with the block it was read at. */
export type KoboReading = { kobo: number; block: number };

/** Token base units (as the balance route returns them) → whole kobo, truncated like the figure. */
export function unitsToKobo(units: string, decimals: number): number {
  const u = BigInt(units);
  return decimals >= 2 ? Number(u / BigInt(10) ** BigInt(decimals - 2)) : Number(u * BigInt(10) ** BigInt(2 - decimals));
}

type Count = { from: number; to: number; settleBlock: number; value: number; done: boolean };

/**
 * The balance figure while a landing plays: it counts up from the old figure
 * to the new one in 700ms, then holds there until a balance read has caught
 * up with the payment's block. Returns null to show the read as it is.
 */
export function useLandingFigure(reading: KoboReading | null): number | null {
  const { onLand, landing } = useFeed();
  const readingRef = useRef(reading);
  const countRef = useRef<Count | null>(null);
  const [count, setCount] = useState<Count | null>(null);

  useEffect(() => {
    readingRef.current = reading;
  }, [reading]);

  useEffect(() => {
    let frame = 0;
    const stop = onLand((event) => {
      const r = readingRef.current;
      if (!r) return;
      const prev = countRef.current;
      const live = prev && !(prev.done && r.block >= prev.settleBlock) ? prev : null;
      const range = countRange({ readingKobo: r.kobo, readingBlock: r.block, added: event.added, counting: live });
      cancelAnimationFrame(frame);
      const set = (c: Count) => {
        countRef.current = c;
        setCount(c);
      };
      if (event.reducedMotion || range.from === range.to) {
        set({ ...range, value: range.to, done: true });
        return;
      }
      set({ ...range, value: range.from, done: false });
      const start = performance.now();
      const step = (now: number) => {
        const elapsed = now - start;
        const done = elapsed >= LANDING.countMs;
        set({ ...range, value: countValue(range.from, range.to, elapsed), done });
        if (!done) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    });
    return () => {
      stop();
      cancelAnimationFrame(frame);
    };
  }, [onLand]);

  if (!reading) return null;
  if (count && !(count.done && reading.block >= count.settleBlock)) return count.value;
  // Payments waiting to land don't show in the figure yet: the claim comes with the landing.
  if (landing.heldItems.length > 0) return heldFigure(reading.kobo, reading.block, landing.heldItems);
  return null;
}

/** The figure to show: the count while a landing plays, else the read. */
export function landingFigure(reading: KoboReading | null, counted: number | null, fallback: string): string {
  if (counted !== null) return formatNairaKobo(counted);
  return reading ? formatNairaKobo(reading.kobo) : fallback;
}

/**
 * The pair and the ledger, live. A server's first read (`initial`), if there
 * is one, renders straight away; otherwise a skeleton shows until the feed's
 * first poll answers.
 */
export function LivePayments({
  merchantId,
  initial,
  walletSaved,
  counterHref,
}: {
  merchantId: string;
  initial?: PaymentRow[];
  walletSaved: boolean;
  counterHref?: string;
}) {
  useFeedSource(merchantId, initial);
  const { rows, landing } = useFeed();
  const view = useMemo(
    () => feedView(rows ? rows.values() : (initial ?? []), landing, lagosDayStart()),
    [rows, initial, landing],
  );
  const seq = landing.current?.seq ?? 0;

  if (!rows && !initial) return <LedgerSkeleton />;

  return (
    <>
      {view.latest && <PairView payment={view.latest} finding={view.latestFinding} seq={seq} />}
      <LedgerView payments={view.rows} summary={view.summary} walletSaved={walletSaved} counterHref={counterHref} />
    </>
  );
}

/** "confirmed in 0.4s · 0x8f2c…9b1e · block 147,805,402": the counter overlay's proof line. */
export function counterProof(item: LandingItem): string {
  const v = item.view;
  return [v.confirmIn ? `confirmed in ${v.confirmIn}` : "confirmed", v.hashShort, v.block && `block ${v.block}`]
    .filter(Boolean)
    .join(" · ");
}

/** The counter display, with the "received" overlay for 6s after a payment lands there. */
export function LiveCounter({
  merchantId,
  merchantName,
  payUrl,
  walletAddress,
  paymentsHref,
}: {
  merchantId: string;
  merchantName: string;
  payUrl: string | null;
  walletAddress: string | null;
  paymentsHref?: string;
}) {
  useFeedSource(merchantId);
  const { landing, target } = useFeed();
  const overlay = landing.overlay;
  const seq = landing.current?.seq ?? 0;
  const ref = useMemo(() => target("counter"), [target]);
  return (
    <CounterView
      merchantId={merchantId}
      merchantName={merchantName}
      payUrl={payUrl}
      walletAddress={walletAddress}
      paymentsHref={paymentsHref}
      targetRef={ref}
      paid={overlay ? { amount: overlay.view.amount, proof: counterProof(overlay), seq, reference: overlay.view.reference } : null}
    />
  );
}
