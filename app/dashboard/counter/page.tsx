import type { Metadata } from "next";
import { Suspense } from "react";

import { getSignedInMerchant } from "@/lib/merchant";
import { getSiteUrl, payUrl } from "@/lib/site-url";

import { LiveCounter } from "../_live/landing-ui";
import { CounterSkeleton, NoShop } from "../_ui/shell";
import { LiveTopbar } from "../_wallet/live";

export const metadata: Metadata = {
  title: "Counter display · xCEPT",
};

/**
 * The counter display: the shop's QR code, large, for a till screen or to turn
 * toward the customer. When a payment lands, "₦500.00 received" and its proof
 * take the code's place for 6 seconds.
 */
export default function CounterPage() {
  return (
    <Suspense fallback={<CounterSkeleton />}>
      <Counter />
    </Suspense>
  );
}

async function Counter() {
  const merchant = await getSignedInMerchant();
  if (!merchant) return <NoShop tab="counter" />;
  const siteUrl = getSiteUrl();
  return (
    <div className="app">
      <LiveTopbar tab="counter" saved={merchant.walletAddress} />
      <LiveCounter
        merchantId={merchant.id}
        merchantName={merchant.name}
        payUrl={siteUrl ? payUrl(siteUrl, merchant.id) : null}
        walletAddress={merchant.walletAddress}
      />
    </div>
  );
}
