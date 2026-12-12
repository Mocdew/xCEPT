import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { merchantIdSchema } from "@/lib/amount";
import { ConfigError, getReadChain } from "@/lib/chain";
import { findPayee, type PayeeLookup } from "@/lib/payee";
import { getAdminClient } from "@/lib/supabase/admin";

import { CustomerFrame, NoticeScreen, PaySkeleton } from "../_ui/frame";
import { NoWalletScreen, PayFlow, UnknownMerchantScreen } from "../_ui/pay-flow";
import { PayWalletProviders } from "../_ui/wallet-providers";

export const metadata: Metadata = {
  title: "Pay · xCEPT",
  description:
    "Pay this shop from your own wallet, or with naira (simulated), in test cNGN on BNB Smart Chain Testnet. Demo only: test tokens, no real money.",
  robots: { index: false },
};

/**
 * The page a merchant's QR code opens. Public. The shop and the wallet it
 * takes payments in are read on the server; the customer's own wallet then
 * sends test cNGN straight to that wallet, or the customer takes the naira
 * route (simulated) and the demo's own wallet sends it. The wallet address
 * isn't a secret: it's on every payment on the chain.
 */
export default function PayPage({ params }: PageProps<"/pay/[merchantId]">) {
  return (
    <Suspense fallback={<PaySkeleton />}>
      {params.then(({ merchantId }) => (
        <Pay merchantId={merchantId} />
      ))}
    </Suspense>
  );
}

async function Pay({ merchantId }: { merchantId: string }) {
  await connection();

  const id = merchantIdSchema.safeParse(merchantId);
  let lookup: PayeeLookup | { kind: "unavailable" };
  if (!id.success) lookup = { kind: "not_found" };
  else {
    try {
      lookup = await findPayee(getAdminClient(), id.data);
    } catch (err) {
      console.error(`[pay] ${err instanceof Error ? err.message : "merchant lookup failed"}`);
      lookup = { kind: "unavailable" };
    }
  }

  let token: { address: `0x${string}`; decimals: number } | null = null;
  try {
    const chain = getReadChain();
    token = { address: chain.token, decimals: chain.decimals };
  } catch (err) {
    console.error(`[pay] ${err instanceof ConfigError ? err.message : "token config unreadable"}`);
  }

  // The naira route needs the demo's own wallet (PAYER_PRIVATE_KEY) to send from.
  const naira = process.env.PAYER_PRIVATE_KEY?.trim()
    ? { cap: process.env.MAX_AMOUNT_NAIRA?.trim() || "500" }
    : null;

  if (lookup.kind === "not_found") {
    return (
      <CustomerFrame>
        <UnknownMerchantScreen />
      </CustomerFrame>
    );
  }
  if (lookup.kind === "unavailable" || !token) {
    return (
      <CustomerFrame>
        <NoticeScreen
          icon="alert"
          title="Payments aren't working right now"
          actions={
            <a className="btn btn--ghost btn--md" href={`/pay/${encodeURIComponent(merchantId)}`}>
              Try again
            </a>
          }
        >
          <p>Nothing was sent. Try again in a moment, or ask the shop to check their xCEPT setup.</p>
        </NoticeScreen>
      </CustomerFrame>
    );
  }
  if (lookup.kind === "no_wallet") {
    return (
      <CustomerFrame>
        <NoWalletScreen name={lookup.name} />
      </CustomerFrame>
    );
  }

  return (
    <CustomerFrame>
      <PayWalletProviders>
        <PayFlow
          merchant={{ id: lookup.merchantId, name: lookup.name, area: lookup.area, walletAddress: lookup.walletAddress }}
          token={token}
          naira={naira}
        />
      </PayWalletProviders>
    </CustomerFrame>
  );
}
