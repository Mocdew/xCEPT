import Link from "next/link";
import type { Ref } from "react";

import { shortHex } from "@/lib/format";

import { CheckIcon, WalletIcon } from "../../ui/icons";
import { QrCode } from "./qr";

/** What the counter display shows for 6s after a payment lands there. */
export type CounterPaid = { amount: string; proof: string; seq: number };

/**
 * The counter display: the shop's name and a large QR code to turn toward the
 * customer or put on a till screen. Locked until a wallet is saved. When a
 * payment lands, "₦500.00 received" and its proof take the code's place.
 */
export function CounterView({
  merchantName,
  payUrl,
  walletAddress,
  paymentsHref = "/dashboard",
  paid = null,
  targetRef,
}: {
  merchantName: string;
  payUrl: string | null;
  walletAddress: string | null;
  paymentsHref?: string;
  paid?: CounterPaid | null;
  /** Where the live feed checks the merchant is looking. */
  targetRef?: Ref<HTMLElement>;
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

  if (paid) {
    return (
      <main className="counter" ref={targetRef}>
        <div className="counter__paid" key={paid.seq}>
          <span className="counter__badge" aria-hidden="true">
            <CheckIcon />
          </span>
          <p className="counter__claim rise">
            <span>{paid.amount}</span> received
          </p>
          <p className="proof rise rise--late">{paid.proof}</p>
        </div>
      </main>
    );
  }

  return (
    <main className="counter" ref={targetRef}>
      <div className="counter__idle">
        <h1 className="counter__name">{merchantName}</h1>
        <p className="counter__ask">Scan to pay with your phone camera</p>
        <div className="counter__code">
          <QrCode value={payUrl} label={`QR code for ${merchantName}'s pay page`} />
        </div>
        <p className="proof">pays test cNGN to {shortHex(walletAddress)} · BNB Smart Chain Testnet</p>
      </div>
    </main>
  );
}
