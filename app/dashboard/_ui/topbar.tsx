import Link from "next/link";
import type { ReactNode } from "react";

import { shortHex } from "@/lib/format";

import { BrandMark } from "../../ui/icons";
import { SignOutButton } from "../sign-out-button";

export type Tab = "payments" | "counter";

export const TAB_HREFS: Record<Tab, string> = {
  payments: "/dashboard",
  counter: "/dashboard/counter",
};

/** The 60px merchant topbar: brand, the two tabs, the wallet chip and Sign out. */
export function Topbar({
  tab,
  chip,
  hrefs = TAB_HREFS,
}: {
  tab: Tab;
  chip?: ReactNode;
  hrefs?: Record<Tab, string>;
}) {
  return (
    <header className="topbar">
      <span className="brand">
        <BrandMark className="brand__mark" />
        <span className="brand__word">xCEPT</span>
      </span>
      <nav className="tabs" aria-label="Merchant">
        <Link className="tabs__tab" href={hrefs.payments} aria-current={tab === "payments" ? "page" : undefined}>
          Payments
        </Link>
        <Link className="tabs__tab" href={hrefs.counter} aria-current={tab === "counter" ? "page" : undefined}>
          <span className="long">Counter display</span>
          <span className="short">Counter</span>
        </Link>
      </nav>
      <div className="topbar__end">
        {chip}
        <SignOutButton />
      </div>
    </header>
  );
}

/** The connected wallet, in mono, with a status dot: green ready, amber wrong network. */
export function WalletChip({
  state,
  address,
  network,
}: {
  state: "ready" | "wrongnet";
  address: string;
  network: string;
}) {
  return (
    <p className="wallet-chip" data-state={state}>
      <span className="wallet-chip__dot" aria-hidden="true" />
      <span>
        <span className="sr-only">{state === "ready" ? "Wallet: " : "MetaMask is on another network: "}</span>
        {shortHex(address)} · {network}
      </span>
    </p>
  );
}
