"use client";

import { useState } from "react";

import { shortHex } from "@/lib/format";

import { QrCode } from "./qr";

/** Which code the counter shows: the pay page (any phone camera), or the shop's wallet address (any wallet app). */
export type CounterCodeMode = "page" | "wallet";

/** "0x0293 A30d 9d0A …": the address in groups of four, easier to check by eye across a counter. */
export function groupAddress(address: string): string {
  const body = address.replace(/^0x/, "");
  return ["0x", ...(body.match(/.{1,4}/g) ?? [])].join(" ").replace("0x ", "0x");
}

/**
 * The counter's idle screen: the shop's name, a switch between the two codes,
 * and the code itself.
 *
 * - Pay page: the phone camera opens the pay page, which fills in the
 *   transfer (or takes the naira route).
 * - Any wallet app: a plain wallet address, the one thing every wallet
 *   scanner reads. The customer picks test cNGN and the amount in their own
 *   wallet; the dashboard finds the transfer on the chain and it lands here.
 *
 * Goes back to the pay page after each payment (this unmounts while the
 * payment shows), since that suits most customers.
 */
export function CounterCode({
  merchantName,
  payUrl,
  walletAddress,
  initialMode = "page",
}: {
  merchantName: string;
  payUrl: string;
  walletAddress: string;
  initialMode?: CounterCodeMode;
}) {
  const [mode, setMode] = useState<CounterCodeMode>(initialMode);
  const wallet = mode === "wallet";
  return (
    <div className="counter__idle">
      <h1 className="counter__name">{merchantName}</h1>
      <p className="counter__ask">
        {wallet ? "Scan with your wallet app to send test cNGN" : "Scan to pay with your phone camera"}
      </p>
      <div className="counter__modes" role="group" aria-label="Which code">
        <button className="chip" type="button" aria-pressed={!wallet} onClick={() => setMode("page")}>
          Pay page
        </button>
        <button className="chip" type="button" aria-pressed={wallet} onClick={() => setMode("wallet")}>
          Any wallet app
        </button>
      </div>
      <div className="counter__code" data-mode={mode}>
        {wallet ? (
          <QrCode value={walletAddress} label={`QR code of ${merchantName}'s wallet address`} />
        ) : (
          <QrCode value={payUrl} label={`QR code for ${merchantName}'s pay page`} />
        )}
      </div>
      {wallet ? (
        <>
          <p className="counter__address">{groupAddress(walletAddress)}</p>
          <p className="proof">Test cNGN on BNB Smart Chain Testnet only · other tokens aren&apos;t counted</p>
        </>
      ) : (
        <p className="proof">pays test cNGN to {shortHex(walletAddress)} · BNB Smart Chain Testnet</p>
      )}
    </div>
  );
}
