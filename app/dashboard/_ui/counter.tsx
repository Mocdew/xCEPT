import Link from "next/link";

import { shortHex } from "@/lib/format";

import { WalletIcon } from "../../ui/icons";
import { QrCode } from "./qr";

/**
 * The counter display: the shop's name and a large QR code to turn toward the
 * customer or put on a till screen. Locked until a wallet is saved.
 */
export function CounterView({
  merchantName,
  payUrl,
  walletAddress,
  paymentsHref = "/dashboard",
}: {
  merchantName: string;
  payUrl: string | null;
  walletAddress: string | null;
  paymentsHref?: string;
}) {
  if (!walletAddress) {
    return (
      <main className="counter">
        <div className="counter__lock">
          <WalletIcon className="ic empty__icon" />
          <h1 className="counter__locktitle">No wallet connected yet</h1>
          <p>
            Connect MetaMask on the Payments tab, and your QR code shows up here, large enough to scan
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
      <main className="counter">
        <div className="counter__lock">
          <h1 className="counter__locktitle">The pay link isn&apos;t set up yet</h1>
          <p>Set NEXT_PUBLIC_SITE_URL on the server, so the QR code opens your pay page.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="counter">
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
