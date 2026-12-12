"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { demoWalletMeter } from "@/lib/demo-wallet";
import { formatInteger } from "@/lib/format";
import type { PaymentRow } from "@/lib/payment-view";

import { LiveFeedProvider, useFeed } from "../../dashboard/_live/feed";
import { landingFigure, LiveCounter, LivePayments, useLandingFigure, type KoboReading } from "../../dashboard/_live/landing-ui";
import { BalanceView } from "../../dashboard/_ui/balance";
import { BudgetView } from "../../dashboard/_ui/budget";
import { QrCardView } from "../../dashboard/_ui/qr";
import { PaymentsFrame } from "../../dashboard/_ui/shell";
import { Topbar, WalletChip, type Tab } from "../../dashboard/_ui/topbar";

/**
 * DEV ONLY. The live landing with no Supabase: the real feed, landing queue
 * and components, with payments injected as Realtime would deliver them.
 */

type Sample = {
  merchant: { id: string; name: string; area: string; wallet: string };
  payUrl: string;
  hrefs: Record<Tab, string>;
  rows: PaymentRow[];
  balanceKobo: number;
  block: number;
  readAt: number;
};

const CAPTURE_CSS =
  ".pair__finding--title::before,.status--pending::before,.btn__spinner{animation-iteration-count:1 !important}";

const AMOUNTS = [500, 250, 350, 100, 450];
const READ_LAG_MS = 1500;

function randomHash() {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return `0x${Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")}`;
}

export function LandingPreview({
  sample,
  tab,
  proofBeatMs,
  capture = false,
}: {
  sample: Sample;
  tab: Tab;
  proofBeatMs?: number;
  /** For motion capture, which needs every animation to end: the spinners turn once. */
  capture?: boolean;
}) {
  return (
    <LiveFeedProvider offline proofBeatMs={proofBeatMs}>
      {capture && <style>{CAPTURE_CSS}</style>}
      <Stage sample={sample} tab={tab} />
    </LiveFeedProvider>
  );
}

function Stage({ sample, tab }: { sample: Sample; tab: Tab }) {
  const { inject, target } = useFeed();
  const [reading, setReading] = useState<KoboReading>({ kobo: sample.balanceKobo, block: sample.block });
  const counted = useLandingFigure(reading);
  const balanceRef = useMemo(() => target("balance"), [target]);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const nextRef = useRef({ i: 0, block: sample.block, number: Math.max(0, ...sample.rows.map((r) => r.number)) });

  useEffect(() => {
    const set = timers.current;
    return () => set.forEach(clearTimeout);
  }, []);

  const later = (fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timers.current.delete(id);
      fn();
    }, ms);
    timers.current.add(id);
  };

  /** A payment confirmed just now, as the UPDATE to confirmed arrives. The chain read catches up a moment later. */
  const simulate = () => {
    const number = ++nextRef.current.number;
    const naira = AMOUNTS[nextRef.current.i++ % AMOUNTS.length];
    const block = (nextRef.current.block += 3);
    const now = Date.now();
    const row: PaymentRow = {
      id: `sim-${number}`,
      number,
      amount_kobo: naira * 100,
      status: "confirmed",
      tx_hash: randomHash(),
      block_number: block,
      created_at: new Date(now - 450).toISOString(),
      confirmed_at: new Date(now).toISOString(),
      reference: null,
      charge_note: null,
    };
    inject(row);
    later(() => setReading((r) => ({ kobo: r.kobo + naira * 100, block: Math.max(r.block, block) })), READ_LAG_MS);
  };

  const simulateTwo = () => {
    simulate();
    later(simulate, 300);
  };

  const chip = <WalletChip state="ready" address={sample.merchant.wallet} network="BSC Testnet" />;

  return (
    <>
      {tab === "counter" ? (
        <div className="app">
          <Topbar tab="counter" hrefs={sample.hrefs} chip={chip} />
          <LiveCounter
            merchantId={sample.merchant.id}
            merchantName={sample.merchant.name}
            payUrl={sample.payUrl}
            walletAddress={sample.merchant.wallet}
            paymentsHref={sample.hrefs.payments}
          />
        </div>
      ) : (
        <PaymentsFrame
          topbar={<Topbar tab="payments" hrefs={sample.hrefs} chip={chip} />}
          name={sample.merchant.name}
          area={sample.merchant.area}
          balance={
            <BalanceView
              state="ready"
              steps={{ add: "pending", switch: "pending", read: "pending" }}
              message={null}
              wrongNetwork=""
              targetRef={balanceRef}
              reading={{
                status: "ok",
                figure: landingFigure(reading, counted, ""),
                block: formatInteger(reading.block),
                readAt: sample.readAt,
              }}
            />
          }
          payments={
            <LivePayments
              merchantId={sample.merchant.id}
              initial={sample.rows}
              walletSaved
              counterHref={sample.hrefs.counter}
            />
          }
          qr={
            <QrCardView
              merchantName={sample.merchant.name}
              payUrl={sample.payUrl}
              locked={false}
              hint="Your phone camera is all you need."
              counterHref={sample.hrefs.counter}
            />
          }
          budget={<BudgetView meter={demoWalletMeter(3850, 500)} />}
        />
      )}
      <DevBar>
        <button type="button" className="btn btn--primary btn--sm" onClick={simulate} data-testid="simulate">
          Simulate a confirmed payment
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={simulateTwo} data-testid="simulate-two">
          Two, close together
        </button>
      </DevBar>
    </>
  );
}

/** Dev scaffolding, not product: a corner bar, like the concept's. */
function DevBar({ children }: { children: ReactNode }) {
  return (
    <div
      role="group"
      aria-label="Dev preview tools"
      style={{
        position: "fixed",
        right: 16,
        bottom: 16,
        zIndex: 50,
        display: "flex",
        flexWrap: "wrap",
        gap: 8,
        padding: 8,
        borderRadius: 14,
        background: "#111113",
      }}
    >
      {children}
    </div>
  );
}
