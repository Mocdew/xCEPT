import type { Metadata } from "next";
import { Suspense } from "react";

import { getSignedInMerchant } from "@/lib/merchant";

import { BrandMark, ScanIcon } from "../ui/icons";
import { SignOutButton } from "./sign-out-button";

export const metadata: Metadata = {
  title: "Payments · xCEPT",
};

/**
 * The merchant's dashboard. proxy.ts redirects signed-out visitors to /login
 * before this renders, and getSignedInMerchant() checks again, close to the data.
 *
 * Everything but the merchant's own name and area is static, so it prerenders
 * into the shell; the name streams in behind <Suspense> because it reads the
 * session cookie. Wallet, QR code and balance arrive in phase 4.
 */
export default function DashboardPage() {
  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">
          <BrandMark className="brand__mark" />
          <span className="brand__word">xCEPT</span>
        </span>
        <div className="topbar__end">
          <SignOutButton />
        </div>
      </header>

      <main className="dash dash--solo">
        <div className="dash__main">
          <Suspense fallback={<MerchantHeadSkeleton />}>
            <MerchantHead />
          </Suspense>

          <section className="ledger" aria-labelledby="ledger-title">
            <div className="ledger__head">
              <h2 className="ledger__title" id="ledger-title">
                Today&apos;s payments
              </h2>
            </div>
            <div className="empty">
              <ScanIcon className="ic empty__icon" />
              <h3 className="empty__title">No payments yet</h3>
              <p className="empty__text">
                When a customer scans your code and pays, the payment appears here with its BscScan
                link.
              </p>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

async function MerchantHead() {
  const merchant = await getSignedInMerchant();

  if (!merchant) {
    return (
      <section className="head" aria-labelledby="m-name">
        <h1 className="head__name" id="m-name">
          Your shop isn&apos;t set up yet
        </h1>
        <p className="head__sub">
          You&apos;re signed in, but there&apos;s no shop for this account. Ask whoever runs the
          demo to run the database setup again.
        </p>
      </section>
    );
  }

  return (
    <section className="head rise" aria-labelledby="m-name">
      <h1 className="head__name" id="m-name">
        {merchant.name}
      </h1>
      {merchant.area && <p className="head__sub">{merchant.area}</p>}
    </section>
  );
}

function MerchantHeadSkeleton() {
  return (
    <section className="head" aria-busy="true" aria-label="Loading your shop">
      <span className="skel skel--title" />
      <span className="skel skel--sub" />
    </section>
  );
}
