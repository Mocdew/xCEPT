import Link from "next/link";
import type { Ref } from "react";

import { CheckIcon, WalletIcon } from "../../ui/icons";
import { CounterCode, type CounterCodeMode, type CounterPreview } from "./counter-code";

/** What the counter display shows for 6s after a payment lands there. */
export type CounterPaid = { amount: string; proof: string; seq: number; reference?: string | null };

/**
 * The counter display: the shop's name and a large QR code to turn toward the
 * customer or put on a till screen: the pay page's, or (switched) the shop's
 * wallet address for any wallet app. Locked until a wallet is saved. When a
 * payment lands, "₦500.00 received" and its proof take the code's place.
 */
export function CounterView({
  merchantId,
  merchantName,
  payUrl,
  walletAddress,
  paymentsHref = "/dashboard",
  paid = null,
  targetRef,
  initialCodeMode,
  preview,
}: {
  merchantId: string;
  merchantName: string;
  payUrl: string | null;
  walletAddress: string | null;
  paymentsHref?: string;
  paid?: CounterPaid | null;
  /** Where the live feed checks the merchant is looking. */
  targetRef?: Ref<HTMLElement>;
  /** Dev preview: start on the wallet-address code. */
  initialCodeMode?: CounterCodeMode;
  /** Dev preview: a fixed checkout state. */
  preview?: CounterPreview;
}) {
  if (!walletAddress) {
    return (
      <main className="counter" ref={targetRef}>
        <div className="counter__lock">
          <WalletIcon className="ic empty__icon" />
          <h1 className="counter__locktitle">No wallet connected yet</h1>
          <p>
            Connect your wallet on the Payments tab, and your QR code shows up here, large enough to scan
            across the counter.
          </p>
          <Link className="btn btn--ghost btn--sm" href={paymentsHref}>
            Go to Payments
          </Link>
        </div>
      </main>
    );
  }

  if (!payUrl) {
    return (
      <main className="counter" ref={targetRef}>
        <div className="counter__lock">
          <h1 className="counter__locktitle">The pay link isn&apos;t set up yet</h1>
          <p>Set NEXT_PUBLIC_SITE_URL on the server, so the QR code opens your pay page.</p>
        </div>
      </main>
    );
  }

  // The checkout stays mounted under a payment, so a charge in progress isn't lost.
  return (
    <main className="counter" ref={targetRef}>
      {paid && (
        <div className="counter__paid" key={paid.seq}>
          <span className="counter__badge" aria-hidden="true">
            <CheckIcon />
          </span>
          <p className="counter__claim rise">
            <span>{paid.amount}</span> received
          </p>
          {paid.reference ? <p className="counter__ref rise">No. {paid.reference}</p> : null}
          <p className="proof rise rise--late">{paid.proof}</p>
        </div>
      )}
      <CounterCode
        merchantId={merchantId}
        merchantName={merchantName}
        payUrl={payUrl}
        walletAddress={walletAddress}
        hidden={!!paid}
        paidReference={paid?.reference ?? null}
        initialMode={initialCodeMode}
        preview={preview}
      />
    </main>
  );
}
