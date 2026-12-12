import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { lookUpReceipt } from "@/lib/public-pages";
import { getAdminClient } from "@/lib/supabase/admin";

import { CustomerFrame, NoticeScreen } from "../../pay/_ui/frame";
import { Receipt } from "../../pay/_ui/receipt";

export const metadata: Metadata = {
  title: "Receipt · xCEPT",
  description: "A confirmed test cNGN payment on BNB Smart Chain Testnet. Demo only: test tokens, no real money.",
  robots: { index: false },
};

/**
 * A payment's receipt, at its own address so a refresh or a shared link shows
 * it again. Only confirmed payments have one; pending, failed and unknown
 * ids show "not found". Read on the server (lib/public-pages.ts).
 */
export default function ReceiptPage({ params }: PageProps<"/r/[paymentId]">) {
  return (
    <Suspense fallback={<ReceiptSkeleton />}>
      {params.then(({ paymentId }) => (
        <ReceiptLoader paymentId={paymentId} />
      ))}
    </Suspense>
  );
}

async function ReceiptLoader({ paymentId }: { paymentId: string }) {
  await connection();
  let lookup;
  try {
    lookup = await lookUpReceipt(getAdminClient(), paymentId);
  } catch (err) {
    console.error(`[receipt] ${err instanceof Error ? err.message : "lookup failed"}`);
    lookup = { kind: "unavailable" as const };
  }

  if (lookup.kind === "found") {
    return (
      <CustomerFrame>
        <Receipt receipt={lookup.receipt} />
      </CustomerFrame>
    );
  }
  if (lookup.kind === "unavailable") {
    return (
      <CustomerFrame>
        <NoticeScreen
          icon="alert"
          title="Couldn't load this receipt"
          actions={
            <a className="btn btn--ghost btn--md" href={`/r/${encodeURIComponent(paymentId)}`}>
              Try again
            </a>
          }
        >
          <p>The payment itself isn&apos;t affected. Try again in a moment.</p>
        </NoticeScreen>
      </CustomerFrame>
    );
  }
  return (
    <CustomerFrame>
      <NoticeScreen icon="scan" tone="quiet" title="No receipt here">
        <p>
          This link doesn&apos;t match a confirmed payment. A receipt appears here once a payment is confirmed on BNB
          Smart Chain Testnet.
        </p>
      </NoticeScreen>
    </CustomerFrame>
  );
}

function ReceiptSkeleton() {
  return (
    <CustomerFrame>
      <div className="cscreen done" aria-busy="true" aria-label="Loading the receipt">
        <div className="receipt receipt--skel">
          <span className="skel skel--figure" aria-hidden="true" />
          <span className="skel skel--line" aria-hidden="true" />
          <span className="skel skel--line" aria-hidden="true" />
          <span className="skel skel--line" aria-hidden="true" />
        </div>
      </div>
    </CustomerFrame>
  );
}
