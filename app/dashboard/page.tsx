import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { readDemoWallet } from "@/lib/demo-wallet-balance";
import { getSiteUrl } from "@/lib/site-url";

import { BudgetSkeleton, BudgetUnavailable, BudgetView } from "./_ui/budget";
import { PaymentsScreen } from "./_wallet/screens";

export const metadata: Metadata = {
  title: "Payments · xCEPT",
};

/**
 * The merchant's Payments screen. The wallet is the login: until the merchant
 * connects MetaMask, names their shop and signs in, this shows the sign-in
 * screen. The sign-in lives in the page's memory only (see _wallet/session.tsx).
 *
 * The demo wallet meter doesn't depend on who's signed in, so it's read here on
 * the server, in its own boundary, and handed to the client screen.
 */
export default function DashboardPage() {
  return (
    <PaymentsScreen
      siteUrl={getSiteUrl()}
      budget={
        <Suspense fallback={<BudgetSkeleton />}>
          <DemoWallet />
        </Suspense>
      }
    />
  );
}

async function DemoWallet() {
  // Read per request, never prerendered.
  await connection();
  const result = await readDemoWallet();
  if (result.kind !== "ok") return <BudgetUnavailable reason={result.kind} />;
  return <BudgetView meter={result.meter} />;
}
