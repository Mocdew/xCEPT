import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { capNairaFromEnv } from "@/lib/demo-wallet";
import { readDemoPin } from "@/lib/pin";
import { lookUpPublicMerchant } from "@/lib/public-pages";
import { getPublicClient } from "@/lib/supabase/public";

import { CustomerFrame, NoticeScreen, PaySkeleton } from "../_ui/frame";
import { NoWalletScreen, PayFlow, UnknownMerchantScreen } from "../_ui/pay-flow";

export const metadata: Metadata = {
  title: "Pay · xCEPT",
  description: "Pay this shop in test cNGN on BNB Smart Chain Testnet. Demo only: test tokens, no real money.",
  robots: { index: false },
};

/**
 * The page a merchant's QR code opens. Public: no sign-in. The merchant is
 * read through get_public_merchant (name, area, whether a wallet is saved),
 * never the wallet itself.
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

  let lookup;
  try {
    lookup = await lookUpPublicMerchant(getPublicClient(), merchantId);
  } catch (err) {
    console.error(`[pay] ${err instanceof Error ? err.message : "merchant lookup failed"}`);
    lookup = { kind: "unavailable" as const };
  }

  if (lookup.kind === "not_found") {
    return (
      <CustomerFrame>
        <UnknownMerchantScreen />
      </CustomerFrame>
    );
  }

  let demoPin: string | null = null;
  try {
    demoPin = readDemoPin();
  } catch (err) {
    console.error(`[pay] ${err instanceof Error ? err.message : "DEMO_PIN unreadable"}`);
  }
  if (lookup.kind === "unavailable" || !demoPin) {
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

  const { merchant } = lookup;
  if (!merchant.hasWallet) {
    return (
      <CustomerFrame>
        <NoWalletScreen name={merchant.name} />
      </CustomerFrame>
    );
  }

  return (
    <CustomerFrame>
      <PayFlow
        merchant={{ id: merchant.id, name: merchant.name, area: merchant.area }}
        cap={capNairaFromEnv(process.env.MAX_AMOUNT_NAIRA)}
        demoPin={demoPin}
      />
    </CustomerFrame>
  );
}
