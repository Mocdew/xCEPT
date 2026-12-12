import { createHash } from "node:crypto";

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { demoWalletMeter } from "@/lib/demo-wallet";
import { latestConfirmed, ledgerSummary, toPaymentView, type PaymentRow } from "@/lib/payment-view";
import { deriveWalletView, type ConnectSteps } from "@/lib/wallet-view";

import { BalanceView, MismatchNotice, SavedWalletNote } from "../../dashboard/_ui/balance";
import { BudgetUnavailable, BudgetView } from "../../dashboard/_ui/budget";
import { CounterView } from "../../dashboard/_ui/counter";
import type { CounterPreview } from "../../dashboard/_ui/counter-code";
import { LedgerError } from "../../dashboard/_ui/ledger-error";
import { LedgerView, PairView } from "../../dashboard/_ui/payments";
import { QrCardView } from "../../dashboard/_ui/qr";
import { PaymentsFrame, PaymentsSkeleton } from "../../dashboard/_ui/shell";
import { Topbar, WalletChip, type Tab } from "../../dashboard/_ui/topbar";
import { LiveBalance, LiveQrCard, LiveTopbar } from "../../dashboard/_wallet/live";
import { Providers } from "../../dashboard/providers";
import { LandingPreview } from "./landing-preview";

/**
 * DEV ONLY. The merchant dashboard with sample data, one state per ?state=,
 * for visual checks without Supabase or MetaMask. Returns 404 in production.
 * Nothing here reads a session, a database or the chain.
 */

export const metadata: Metadata = { title: "Dashboard preview (dev) · xCEPT", robots: { index: false } };

const STATES = [
  "dashboard",
  "connect",
  "connecting",
  "wrong-network",
  "empty",
  "low",
  "mismatch",
  "not-connected",
  "statuses",
  "errors",
  "loading",
  // Phase 9: the counter checkout. "counter" is the keypad; "counter-open" the
  // customer-decides QR; "counter-charge*" a charge's code, its wallet-app
  // version, and one that expired.
  "counter",
  "counter-typed",
  "counter-error",
  "counter-charge",
  "counter-charge-wallet",
  "counter-charge-expired",
  "counter-open",
  "counter-wallet",
  "counter-locked",
  // The real wagmi wiring (Providers + Live* components) with sample props.
  // /api/balance answers 401 here (no session), so "live-saved" shows the read error.
  "live",
  "live-saved",
  // Phase 6: the live landing with a "Simulate a confirmed payment" button.
  // Add &beat=<ms> to stretch the proof's first beat for still frames, and
  // &capture=1 to make the spinners finite for impeccable's motion capture.
  "landing",
  "counter-landing",
] as const;
type State = (typeof STATES)[number];

const MERCHANT = {
  id: "1279a95a-e79b-4737-adc0-fa3828ce0b13",
  name: "Mama T's Kitchen",
  area: "Yaba, Lagos",
  wallet: "0x7A3C5e1D9b2F4a6C8E0d2B4f6A8c0E2d4F6aF19E",
};
const OTHER_ACCOUNT = "0x51bE0c2A7d93F4e8B6a1C0d9E2f3A4b5C6d7E8f2";
const PAY_URL = `http://localhost:3000/pay/${MERCHANT.id}`;
const HREFS: Record<Tab, string> = {
  payments: "/dev/dashboard-preview?state=dashboard",
  counter: "/dev/dashboard-preview?state=counter",
};

export default function DashboardPreviewPage({ searchParams }: PageProps<"/dev/dashboard-preview">) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense fallback={<PaymentsSkeleton />}>
      {searchParams.then(async (params) => {
        await connection();
        const raw = Array.isArray(params.state) ? params.state[0] : params.state;
        const state: State = STATES.includes(raw as State) ? (raw as State) : "dashboard";
        const beat = Number(Array.isArray(params.beat) ? params.beat[0] : params.beat);
        const capture = params.capture === "1";
        return (
          <Preview
            state={state}
            now={requestTime()}
            beat={beat > 0 ? Math.min(beat, 60_000) : undefined}
            capture={capture}
          />
        );
      })}
    </Suspense>
  );
}

/** Sample times are relative to this request (read after connection(), so never prerendered). */
function requestTime() {
  return Date.now();
}

/** A stable, realistic-looking sample transaction hash. */
function hash(seed: number) {
  return `0x${createHash("sha256").update(`xcept-sample-${seed}`).digest("hex")}`;
}

function samplePayments(kind: "concept" | "statuses", now: number): PaymentRow[] {
  // [number, naira, minutes ago, seconds to confirm, counter reference]
  const rows: [number, number, number, number, string | null][] = [
    [458, 500, 3, 0.4, "X7K2"],
    [457, 350, 7, 0.5, null],
    [456, 200, 24, 0.4, "H3PD"],
    [455, 450, 46, 0.6, null],
    [454, 150, 92, 0.5, null],
  ];
  const confirmed: PaymentRow[] = rows.map(([no, naira, mins, secs, reference]) => {
    const created = now - mins * 60_000;
    return {
      id: `p-${no}`,
      number: no,
      amount_kobo: naira * 100,
      status: "confirmed",
      tx_hash: hash(no),
      block_number: 147_805_416 - Math.round((mins * 60_000) / 450),
      created_at: new Date(created).toISOString(),
      confirmed_at: new Date(created + secs * 1000).toISOString(),
      reference,
      charge_note: null,
    };
  });
  if (kind === "concept") return confirmed;
  // A counter code paid twice: the second payment says so in the ledger.
  confirmed[2] = { ...confirmed[2], charge_note: "duplicate" };
  return [
    {
      id: "p-460",
      number: 460,
      amount_kobo: 25_000,
      status: "pending",
      tx_hash: null,
      block_number: null,
      created_at: new Date(now - 20_000).toISOString(),
      confirmed_at: null,
      reference: null,
      charge_note: null,
    },
    {
      id: "p-459",
      number: 459,
      amount_kobo: 50_000,
      status: "failed",
      tx_hash: null,
      block_number: null,
      created_at: new Date(now - 90_000).toISOString(),
      confirmed_at: null,
      reference: null,
      charge_note: null,
    },
    ...confirmed,
  ];
}

const READY_STEPS: ConnectSteps = { add: "pending", switch: "pending", read: "pending" };

function Preview({ state, now, beat, capture }: { state: State; now: number; beat?: number; capture?: boolean }) {
  if (state === "loading") return <PaymentsSkeleton />;

  if (state === "landing" || state === "counter-landing") {
    const landingHrefs: Record<Tab, string> = {
      payments: `/dev/dashboard-preview?state=landing${beat ? `&beat=${beat}` : ""}`,
      counter: `/dev/dashboard-preview?state=counter-landing${beat ? `&beat=${beat}` : ""}`,
    };
    return (
      <LandingPreview
        tab={state === "landing" ? "payments" : "counter"}
        proofBeatMs={beat}
        capture={capture}
        sample={{
          merchant: MERCHANT,
          payUrl: PAY_URL,
          hrefs: landingHrefs,
          rows: samplePayments("concept", now),
          balanceKobo: 1_250_000,
          block: 147_805_416,
          readAt: now,
        }}
      />
    );
  }

  if (state === "live" || state === "live-saved") {
    const liveSaved = state === "live-saved" ? MERCHANT.wallet : null;
    return (
      <Providers>
        <PaymentsFrame
          topbar={<LiveTopbar tab="payments" saved={liveSaved} />}
          name={MERCHANT.name}
          area={MERCHANT.area}
          balance={<LiveBalance saved={liveSaved} />}
          payments={<LedgerView payments={[]} summary="" walletSaved={!!liveSaved} counterHref={HREFS.counter} />}
          qr={<LiveQrCard saved={liveSaved} merchantName={MERCHANT.name} payUrl={PAY_URL} />}
          budget={<BudgetView meter={demoWalletMeter(3850, 500)} />}
        />
      </Providers>
    );
  }

  const walletSaved = !["connect", "connecting", "wrong-network"].includes(state);
  const saved = walletSaved ? MERCHANT.wallet : null;

  if (state.startsWith("counter")) {
    const locked = state === "counter-locked";
    const charge = state.startsWith("counter-charge")
      ? {
          id: "6b1d2f0e-6a43-4c1b-9b8e-2f0d8c7a5e11",
          reference: "X7K2",
          amountKobo: 235_000,
          units: "2350000137",
          exactAmount: "2350.000137",
          expiresAt: new Date(requestTime() + (state === "counter-charge-expired" ? -60_000 : 14 * 60_000 + 32_000)).toISOString(),
        }
      : undefined;
    const preview: CounterPreview = {
      tab: state === "counter-open" || state === "counter-wallet" ? "open" : "amount",
      amount: state === "counter-typed" || state === "counter-error" ? "2350" : "",
      charge,
      mode: state === "counter-wallet" || state === "counter-charge-wallet" ? "wallet" : "page",
      error:
        state === "counter-error"
          ? "Twenty codes are waiting to be paid. Wait for some to be paid or run out (15 minutes), then try again."
          : undefined,
    };
    return (
      <div className="app">
        <Topbar
          tab="counter"
          hrefs={HREFS}
          chip={!locked && <WalletChip state="ready" address={MERCHANT.wallet} network="BSC Testnet" />}
        />
        <CounterView
          merchantId={MERCHANT.id}
          merchantName={MERCHANT.name}
          payUrl={PAY_URL}
          walletAddress={locked ? null : MERCHANT.wallet}
          paymentsHref={HREFS.payments}
          // Plain "counter" is the real checkout: Show QR really POSTs /api/charges.
          preview={state === "counter" ? undefined : preview}
        />
      </div>
    );
  }

  const view = deriveWalletView({
    saved,
    metamask:
      state === "wrong-network"
        ? { status: "connected", address: MERCHANT.wallet, chainId: 1 }
        : state === "mismatch"
          ? { status: "connected", address: OTHER_ACCOUNT, chainId: 97 }
          : state === "not-connected" || state === "connect"
            ? { status: "disconnected" }
            : { status: "connected", address: MERCHANT.wallet, chainId: 97 },
    connecting: state === "connecting",
  });

  const payments = walletSaved && state !== "empty"
    ? samplePayments(state === "statuses" ? "statuses" : "concept", now).map(toPaymentView)
    : [];
  const latest = latestConfirmed(payments);

  const balance = (
    <BalanceView
      state={view.balance}
      steps={state === "connecting" ? { add: "done", switch: "done", read: "active" } : READY_STEPS}
      message={null}
      wrongNetwork={view.wrongNetwork}
      reading={
        state === "errors"
          ? { status: "error" }
          : { status: "ok", figure: "₦12,500.00", block: "147,805,416", readAt: now }
      }
    >
      {view.mismatch && (
        <MismatchNotice metamaskAddress={view.mismatch.metamaskAddress} savedAddress={view.mismatch.savedAddress} />
      )}
      {state === "not-connected" && <SavedWalletNote savedAddress={MERCHANT.wallet} />}
    </BalanceView>
  );

  return (
    <PaymentsFrame
      topbar={<Topbar tab="payments" hrefs={HREFS} chip={view.chip && <WalletChip {...view.chip} />} />}
      name={MERCHANT.name}
      area={MERCHANT.area}
      balance={balance}
      payments={
        state === "errors" ? (
          <LedgerError />
        ) : (
          <>
            {latest && <PairView payment={latest} />}
            <LedgerView
              payments={payments}
              summary={ledgerSummary(payments)}
              walletSaved={walletSaved}
              counterHref={HREFS.counter}
            />
          </>
        )
      }
      qr={<QrCardView merchantName={MERCHANT.name} payUrl={PAY_URL} locked={view.qrLocked} hint={view.qrHint} counterHref={HREFS.counter} />}
      budget={
        state === "errors" ? (
          <BudgetUnavailable reason="unreachable" />
        ) : (
          <BudgetView meter={demoWalletMeter(state === "low" ? 650 : 3850, 500)} />
        )
      }
    />
  );
}
