import type { Metadata } from "next";
import { Suspense } from "react";

import { readDemoWallet } from "@/lib/demo-wallet-balance";
import { getSignedInMerchant } from "@/lib/merchant";
import { latestConfirmed, ledgerSummary } from "@/lib/payment-view";
import { getTodaysPayments } from "@/lib/payments";
import { getSiteUrl, payUrl } from "@/lib/site-url";

import { BudgetUnavailable, BudgetSkeleton, BudgetView } from "./_ui/budget";
import { LedgerError } from "./_ui/ledger-error";
import { LedgerView, PairView } from "./_ui/payments";
import { LedgerSkeleton, NoShop, PaymentsFrame, PaymentsSkeleton } from "./_ui/shell";
import { LiveBalance, LiveQrCard, LiveTopbar } from "./_wallet/live";

export const metadata: Metadata = {
  title: "Payments · xCEPT",
};

/**
 * The merchant's Payments screen. proxy.ts sends signed-out visitors to /login
 * first; getSignedInMerchant() checks again, close to the data.
 *
 * Everything here reads the session, so it streams in behind <Suspense>: the
 * merchant's row first, then today's payments and the demo wallet in their own
 * boundaries, so a slow chain read never holds up the rest.
 */
export default function DashboardPage() {
  return (
    <Suspense fallback={<PaymentsSkeleton />}>
      <Payments />
    </Suspense>
  );
}

async function Payments() {
  const merchant = await getSignedInMerchant();
  if (!merchant) return <NoShop tab="payments" />;

  const siteUrl = getSiteUrl();
  const saved = merchant.walletAddress;

  return (
    <PaymentsFrame
      topbar={<LiveTopbar tab="payments" saved={saved} />}
      name={merchant.name}
      area={merchant.area}
      balance={<LiveBalance saved={saved} />}
      payments={
        <Suspense fallback={<LedgerSkeleton />}>
          <TodaysPayments merchantId={merchant.id} walletSaved={!!saved} />
        </Suspense>
      }
      qr={
        <LiveQrCard
          saved={saved}
          merchantName={merchant.name}
          payUrl={siteUrl ? payUrl(siteUrl, merchant.id) : null}
        />
      }
      budget={
        <Suspense fallback={<BudgetSkeleton />}>
          <DemoWallet />
        </Suspense>
      }
    />
  );
}

async function TodaysPayments({ merchantId, walletSaved }: { merchantId: string; walletSaved: boolean }) {
  let payments;
  try {
    payments = await getTodaysPayments(merchantId);
  } catch (err) {
    console.error(`[dashboard] ${err instanceof Error ? err.message : "payments read failed"}`);
    return <LedgerError />;
  }
  const latest = latestConfirmed(payments);
  return (
    <>
      {latest && <PairView payment={latest} />}
      <LedgerView payments={payments} summary={ledgerSummary(payments)} walletSaved={walletSaved} />
    </>
  );
}

async function DemoWallet() {
  const result = await readDemoWallet();
  if (result.kind !== "ok") return <BudgetUnavailable reason={result.kind} />;
  return <BudgetView meter={result.meter} />;
}
