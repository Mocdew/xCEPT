"use client";

import type { ReactNode } from "react";

import { payUrl } from "@/lib/site-url";

import { LiveCounter, LivePayments } from "../_live/landing-ui";
import { PaymentsFrame } from "../_ui/shell";
import { LiveBalance, LiveQrCard, LiveTopbar } from "./live";
import { useShopSession } from "./session";
import { SignInScreen } from "./sign-in";

/**
 * The Payments screen for the shop signed in on this page, or the sign-in
 * screen when there isn't one. `budget` (the demo wallet meter) is rendered on
 * the server and handed in.
 */
export function PaymentsScreen({ siteUrl, budget }: { siteUrl: string | null; budget: ReactNode }) {
  const { shop } = useShopSession();
  if (!shop) return <SignInScreen tab="payments" />;

  const saved = shop.walletAddress;
  return (
    <PaymentsFrame
      topbar={<LiveTopbar tab="payments" saved={saved} />}
      name={shop.name}
      area={shop.area}
      balance={<LiveBalance saved={saved} />}
      payments={<LivePayments merchantId={shop.id} walletSaved />}
      qr={
        <LiveQrCard saved={saved} merchantName={shop.name} payUrl={siteUrl ? payUrl(siteUrl, shop.id) : null} />
      }
      budget={budget}
    />
  );
}

/** The counter display for the signed-in shop, or the sign-in screen. */
export function CounterScreen({ siteUrl }: { siteUrl: string | null }) {
  const { shop } = useShopSession();
  if (!shop) return <SignInScreen tab="counter" />;

  return (
    <div className="app">
      <LiveTopbar tab="counter" saved={shop.walletAddress} />
      <LiveCounter
        merchantId={shop.id}
        merchantName={shop.name}
        payUrl={siteUrl ? payUrl(siteUrl, shop.id) : null}
        walletAddress={shop.walletAddress}
      />
    </div>
  );
}
