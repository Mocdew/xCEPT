import type { Metadata } from "next";

import { getSiteUrl } from "@/lib/site-url";

import { CounterScreen } from "../_wallet/screens";

export const metadata: Metadata = {
  title: "Counter display · xCEPT",
};

/**
 * The counter display: the shop's QR code, large, for a till screen or to turn
 * toward the customer. When a payment lands, "₦500.00 received" and its proof
 * take the code's place for 6 seconds. Shows the sign-in screen until the
 * merchant has signed in with their wallet on this page.
 */
export default function CounterPage() {
  return <CounterScreen siteUrl={getSiteUrl()} />;
}
