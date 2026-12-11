import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import type { ReceiptView } from "@/lib/public-pages";

import { CustomerFrame, NoticeScreen, PaySkeleton } from "../../pay/_ui/frame";
import { NoWalletScreen, PayFlow, UnknownMerchantScreen, type PayPreview } from "../../pay/_ui/pay-flow";
import { Receipt } from "../../pay/_ui/receipt";

/**
 * DEV ONLY. The customer's screens with sample data, one state per ?state=,
 * for visual checks without Supabase, Upstash or the chain. No request is
 * ever sent from here (PayFlow's preview mode). 404 in production.
 */

export const metadata: Metadata = { title: "Pay preview (dev) · xCEPT", robots: { index: false } };

const MERCHANT = { id: "1279a95a-e79b-4737-adc0-fa3828ce0b13", name: "Mama T's Kitchen", area: "Yaba, Lagos" };
const HASH = "0x8f2c4d1a7e3b9c05f6a2d8e1b4c7f0a3d6e9b2c5f8a1d4e7b0c3f6a9d2e59b1e";
const EXPLORER = `https://testnet.bscscan.com/tx/${HASH}`;

const RECEIPT: ReceiptView = {
  paymentId: "8e1f0c4a-2b3d-4e5f-8a9b-0c1d2e3f4a5b",
  merchantId: MERCHANT.id,
  merchantName: MERCHANT.name,
  amount: "₦500.00",
  number: "0459",
  time: "11 Dec 2026, 2:43 PM",
  confirmedIn: "3.2s",
  block: "147,805,431",
  hash: HASH,
  explorer: EXPLORER,
};

const FLOW: Record<string, PayPreview> = {
  pay: { screen: "pay" },
  amount: { screen: "pay", amount: "250" },
  "over-cap": { screen: "pay", amount: "750" },
  pin: { screen: "pin", amount: "500" },
  "wrong-pin": { screen: "pin", amount: "500", pinError: true },
  sending: { screen: "sending", amount: "500", steps: ["done", "active", "pending"] },
  "sending-sent": { screen: "sending", amount: "500", steps: ["done", "done", "active"] },
  "sending-confirmed": {
    screen: "sending",
    amount: "500",
    steps: ["done", "done", "done"],
    proof: "0x8f2c…9b1e · block 147,805,431 · 3.2s",
  },
  "wallet-empty": { screen: "empty", amount: "500" },
  "rate-limited": { screen: "fail", fail: { kind: "RATE_LIMITED" } },
  busy: { screen: "fail", fail: { kind: "BUSY" } },
  "not-sent": { screen: "fail", fail: { kind: "TX_FAILED" } },
  "not-confirmed": { screen: "fail", fail: { kind: "NOT_CONFIRMED", hash: HASH, explorer: EXPLORER } },
  "lost-connection": { screen: "fail", fail: { kind: "NETWORK" } },
  "rpc-down": { screen: "fail", fail: { kind: "CHAIN_UNAVAILABLE" } },
};
// "live": the real flow with no preview prop, so it really POSTs /api/pay.
// For checking the client by hand (stub fetch in the console); never in production.
const OTHER = ["live", "receipt", "receipt-missing", "not-found", "no-wallet", "unavailable", "loading"] as const;
const PAY_PREVIEW_STATES = [...Object.keys(FLOW), ...OTHER];

export default function PayPreviewPage({ searchParams }: PageProps<"/dev/pay-preview">) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense fallback={<PaySkeleton />}>
      {searchParams.then((params) => {
        const raw = Array.isArray(params.state) ? params.state[0] : params.state;
        return <Preview state={raw && PAY_PREVIEW_STATES.includes(raw) ? raw : "pay"} />;
      })}
    </Suspense>
  );
}

function Preview({ state }: { state: string }) {
  if (state in FLOW) {
    return (
      <CustomerFrame>
        <PayFlow key={state} merchant={MERCHANT} cap={500} demoPin="1234" preview={FLOW[state]} />
      </CustomerFrame>
    );
  }
  switch (state) {
    case "live":
      return (
        <CustomerFrame>
          <PayFlow merchant={MERCHANT} cap={500} demoPin="1234" />
        </CustomerFrame>
      );
    case "receipt":
      return (
        <CustomerFrame>
          <Receipt receipt={RECEIPT} />
        </CustomerFrame>
      );
    case "receipt-missing":
      return (
        <CustomerFrame>
          <NoticeScreen icon="scan" tone="quiet" title="No receipt here">
            <p>
              This link doesn&apos;t match a confirmed payment. A receipt appears here once a payment is confirmed on
              BNB Smart Chain Testnet.
            </p>
          </NoticeScreen>
        </CustomerFrame>
      );
    case "not-found":
      return (
        <CustomerFrame>
          <UnknownMerchantScreen />
        </CustomerFrame>
      );
    case "no-wallet":
      return (
        <CustomerFrame>
          <NoWalletScreen name={MERCHANT.name} />
        </CustomerFrame>
      );
    case "unavailable":
      return (
        <CustomerFrame>
          <NoticeScreen
            icon="alert"
            title="Payments aren't working right now"
            actions={
              <a className="btn btn--ghost btn--md" href="/dev/pay-preview?state=unavailable">
                Try again
              </a>
            }
          >
            <p>Nothing was sent. Try again in a moment, or ask the shop to check their xCEPT setup.</p>
          </NoticeScreen>
        </CustomerFrame>
      );
    default:
      return <PaySkeleton />;
  }
}
