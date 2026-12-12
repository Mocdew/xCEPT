import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import type { ReceiptView } from "@/lib/public-pages";

import { CustomerFrame, NoticeScreen, PaySkeleton } from "../../pay/_ui/frame";
import { NoWalletScreen, PayFlow, UnknownMerchantScreen, type PayCharge, type PayPreview } from "../../pay/_ui/pay-flow";
import { Receipt } from "../../pay/_ui/receipt";
import { PayWalletProviders } from "../../pay/_ui/wallet-providers";

/**
 * DEV ONLY. The customer's screens with sample data, one state per ?state=,
 * for visual checks without Supabase, Upstash or the chain. No request is
 * ever sent from here (PayFlow's preview mode). 404 in production.
 */

export const metadata: Metadata = { title: "Pay preview (dev) · xCEPT", robots: { index: false } };

const MERCHANT = {
  id: "1279a95a-e79b-4737-adc0-fa3828ce0b13",
  name: "Mama T's Kitchen",
  area: "Yaba, Lagos",
  walletAddress: "0xf3f4a6b1c2d3e4f5a6b7c8d9e0f1a2b3c4d58c96",
} as const;
const TOKEN = { address: "0x9538F41EE9f9d5B5A9f3154f355B88f4B1372E89", decimals: 6 } as const;
const NAIRA = { cap: "500" } as const;
const HASH = "0x8f2c4d1a7e3b9c05f6a2d8e1b4c7f0a3d6e9b2c5f8a1d4e7b0c3f6a9d2e59b1e";
const EXPLORER = `https://testnet.bscscan.com/tx/${HASH}`;

const RECEIPT: ReceiptView = {
  paymentId: "8e1f0c4a-2b3d-4e5f-8a9b-0c1d2e3f4a5b",
  merchantId: MERCHANT.id,
  merchantName: MERCHANT.name,
  amount: "₦500.00",
  number: "0459",
  note: null,
  time: "11 Dec 2026, 2:43 PM",
  confirmedIn: "3.2s",
  block: "147,805,431",
  hash: HASH,
  explorer: EXPLORER,
};

const FLOW: Record<string, PayPreview> = {
  pay: { screen: "pay" },
  amount: { screen: "pay", amount: "250" },
  choose: { screen: "choose", amount: "500", wallets: ["Rabby Wallet", "MetaMask"] },
  "no-wallet-here": { screen: "nowallet", amount: "500" },
  "wallet-connect": { screen: "wallet", amount: "500", steps: ["active", "pending", "pending"] },
  "wallet-approve": { screen: "wallet", amount: "500", steps: ["done", "active", "pending"] },
  "wallet-confirming": { screen: "wallet", amount: "500", steps: ["done", "done", "active"], proof: "0x8f2c…9b1e" },
  "wallet-confirmed": {
    screen: "wallet",
    amount: "500",
    steps: ["done", "done", "done"],
    proof: "0x8f2c…9b1e · block 147,805,431 · 3.2s",
  },
  "wallet-declined": { screen: "declined", amount: "500", declined: "approve" },
  "wallet-no-cngn": { screen: "short", amount: "500", short: { kind: "cngn", have: "₦120.00" } },
  "wallet-no-gas": { screen: "short", amount: "500", short: { kind: "gas" } },
  "wallet-unknown-chain": { screen: "fail", fail: { kind: "UNKNOWN_CHAIN" } },
  "wallet-error": { screen: "fail", fail: { kind: "WALLET_ERROR" } },
  "not-confirmed": { screen: "fail", fail: { kind: "NOT_CONFIRMED", hash: HASH, explorer: EXPLORER } },
  "tx-failed": { screen: "fail", fail: { kind: "TX_FAILED", hash: HASH, explorer: EXPLORER } },
  "not-a-payment": { screen: "fail", fail: { kind: "NOT_A_PAYMENT", hash: HASH, explorer: EXPLORER } },
  "lost-connection": { screen: "fail", fail: { kind: "NETWORK" } },
  "naira-over-cap": { screen: "pay", amount: "2500" },
  naira: { screen: "naira", route: "naira", amount: "500" },
  "naira-sending": { screen: "wallet", route: "naira", amount: "500", steps: ["done", "active", "pending"] },
  "naira-confirming": {
    screen: "wallet",
    route: "naira",
    amount: "500",
    steps: ["done", "done", "active"],
    proof: "0x8f2c…9b1e",
  },
  "naira-confirmed": {
    screen: "wallet",
    route: "naira",
    amount: "500",
    steps: ["done", "done", "done"],
    proof: "0x8f2c…9b1e · block 147,805,431 · 3.2s",
  },
  "naira-empty": { screen: "fail", fail: { kind: "NAIRA_ROUTE_EMPTY", route: "naira" } },
  "naira-busy": { screen: "fail", fail: { kind: "BUSY", route: "naira" } },
  "naira-rate-limited": { screen: "fail", fail: { kind: "RATE_LIMITED", route: "naira" } },
  "naira-not-confirmed": {
    screen: "fail",
    fail: { kind: "NOT_CONFIRMED", route: "naira", hash: HASH, explorer: EXPLORER },
  },
  "naira-lost-connection": { screen: "fail", fail: { kind: "NETWORK", route: "naira" } },
  "naira-not-sent": { screen: "fail", fail: { kind: "TX_FAILED", route: "naira" } },
  // Phase 9: a counter charge (the shop set the amount).
  charge: { screen: "pay" },
  "charge-naira": { screen: "pay" },
  "charge-paid": { screen: "fail", fail: { kind: "CHARGE_PAID" } },
  "charge-expired": { screen: "fail", fail: { kind: "CHARGE_EXPIRED" } },
};

/** The counter charge each "charge" state pays: over the naira cap, and under it. */
const CHARGE_FOR: Record<string, PayCharge> = {
  charge: {
    id: "6b1d2f0e-6a43-4c1b-9b8e-2f0d8c7a5e11",
    reference: "X7K2",
    amount: "2350",
    units: "2350000137",
    expiresAt: "2026-12-12T12:00:00.000Z",
  },
  "charge-naira": {
    id: "0c9e7d1a-3b2f-4e6d-8a1c-5f4e3d2c1b0a",
    reference: "H3PD",
    amount: "350",
    units: "350004211",
    expiresAt: "2026-12-12T12:00:00.000Z",
  },
};
// "live": the real flow with no preview prop: it really talks to a wallet and POSTs /api/pay/wallet or /api/pay.
// For checking the client by hand (stub fetch in the console); never in production.
// "charge-live": the same, paying the counter charge "charge-naira" (₦350, No. H3PD).
const OTHER = ["live", "charge-live", "receipt", "receipt-missing", "not-found", "no-wallet", "unavailable", "loading"] as const;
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
        <PayWalletProviders>
          <PayFlow
            key={state}
            merchant={MERCHANT}
            token={TOKEN}
            naira={NAIRA}
            charge={CHARGE_FOR[state] ?? null}
            preview={FLOW[state]}
          />
        </PayWalletProviders>
      </CustomerFrame>
    );
  }
  switch (state) {
    case "live":
      return (
        <CustomerFrame>
          <PayWalletProviders>
            <PayFlow merchant={MERCHANT} token={TOKEN} naira={NAIRA} />
          </PayWalletProviders>
        </CustomerFrame>
      );
    case "charge-live":
      return (
        <CustomerFrame>
          <PayWalletProviders>
            <PayFlow merchant={MERCHANT} token={TOKEN} naira={NAIRA} charge={CHARGE_FOR["charge-naira"]} />
          </PayWalletProviders>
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
