import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { chargeIdSchema, merchantIdSchema } from "@/lib/amount";
import { ConfigError, getReadChain } from "@/lib/chain";
import { findCharge, findChargePayment, isPayable } from "@/lib/charges";
import { formatClock } from "@/lib/format";
import { findPayee, type PayeeLookup } from "@/lib/payee";
import { getAdminClient } from "@/lib/supabase/admin";

import { CustomerFrame, NoticeScreen, PaySkeleton } from "../_ui/frame";
import { NoWalletScreen, PayFlow, UnknownMerchantScreen, type PayCharge } from "../_ui/pay-flow";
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
 *
 * `?c={chargeId}`: a counter charge (phase 9). The shop set the amount, so the
 * page opens with it locked and shows the charge's reference. A charge that
 * was already paid, or ran out, gets its own screen before anything is sent.
 */
export default function PayPage({ params, searchParams }: PageProps<"/pay/[merchantId]">) {
  return (
    <Suspense fallback={<PaySkeleton />}>
      {Promise.all([params, searchParams]).then(([{ merchantId }, query]) => (
        <Pay merchantId={merchantId} chargeId={typeof query.c === "string" ? query.c : null} />
      ))}
    </Suspense>
  );
}

type ChargeLookup =
  | { kind: "none" }
  | { kind: "open"; charge: PayCharge }
  | { kind: "invalid" }
  | { kind: "paid"; reference: string; paidAt: string | null; paymentId: string | null }
  | { kind: "expired"; reference: string }
  | { kind: "unavailable" };

async function lookUpCharge(merchantId: string, rawId: string | null): Promise<ChargeLookup> {
  if (rawId === null) return { kind: "none" };
  const id = chargeIdSchema.safeParse(rawId);
  if (!id.success) return { kind: "invalid" };
  try {
    const admin = getAdminClient();
    const charge = await findCharge(admin, id.data);
    if (!charge || charge.merchant_id !== merchantId) return { kind: "invalid" };
    if (isPayable(charge, Date.now())) {
      return {
        kind: "open",
        charge: {
          id: charge.id,
          reference: charge.reference,
          // Counter amounts are whole naira.
          amount: String(Math.trunc(charge.amount_kobo / 100)),
          units: String(charge.amount_units),
          expiresAt: charge.expires_at,
        },
      };
    }
    if (charge.status === "open" || charge.status === "expired") return { kind: "expired", reference: charge.reference };
    const payment = await findChargePayment(admin, charge.id);
    return { kind: "paid", reference: charge.reference, paidAt: charge.paid_at, paymentId: payment?.id ?? null };
  } catch (err) {
    console.error(`[pay] ${err instanceof Error ? err.message : "charge lookup failed"}`);
    return { kind: "unavailable" };
  }
}

async function Pay({ merchantId, chargeId }: { merchantId: string; chargeId: string | null }) {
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

  const found = await lookUpCharge(lookup.merchantId, chargeId);
  const openPage = `/pay/${encodeURIComponent(lookup.merchantId)}`;
  if (found.kind === "invalid" || found.kind === "unavailable") {
    return (
      <CustomerFrame>
        <NoticeScreen
          icon={found.kind === "invalid" ? "scan" : "alert"}
          tone="quiet"
          title={found.kind === "invalid" ? "This code isn't valid" : "Payments aren't working right now"}
          actions={
            <Link className="btn btn--ghost btn--md" href={openPage}>
              Pay {lookup.name} another amount
            </Link>
          }
        >
          <p>
            {found.kind === "invalid"
              ? `Nothing was sent. Ask ${lookup.name} to show their code again, and scan that.`
              : "Nothing was sent. Try again in a moment."}
          </p>
        </NoticeScreen>
      </CustomerFrame>
    );
  }
  if (found.kind === "expired") {
    return (
      <CustomerFrame>
        <NoticeScreen icon="scan" tone="quiet" title="This code expired">
          <p>
            Nothing was sent. Counter codes last 15 minutes: ask {lookup.name} to show No. {found.reference} again, and
            scan the new one.
          </p>
        </NoticeScreen>
      </CustomerFrame>
    );
  }
  if (found.kind === "paid") {
    return (
      <CustomerFrame>
        <NoticeScreen
          icon="check"
          tone="quiet"
          title={`No. ${found.reference} is already paid`}
          actions={
            found.paymentId ? (
              <Link className="btn btn--ghost btn--md" href={`/r/${found.paymentId}`}>
                See the receipt
              </Link>
            ) : undefined
          }
        >
          <p>
            {found.paidAt ? `It was paid at ${formatClock(found.paidAt)}. ` : ""}Nothing more is needed, and nothing was
            sent now.
          </p>
        </NoticeScreen>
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
          charge={found.kind === "open" ? found.charge : null}
        />
      </PayWalletProviders>
    </CustomerFrame>
  );
}
