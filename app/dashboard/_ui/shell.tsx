import type { ReactNode } from "react";

import { ScanIcon } from "../../ui/icons";
import { BudgetSkeleton } from "./budget";
import { Topbar, type Tab } from "./topbar";

/**
 * The Payments screen's frame: a main column (name, balance, latest pair,
 * ledger) and a side column (QR card, demo wallet). Under 820px the two fold
 * into one, QR card second; see the container queries in globals.css.
 */
export function PaymentsFrame({
  topbar,
  name,
  area,
  balance,
  payments,
  qr,
  budget,
}: {
  topbar: ReactNode;
  name: string;
  area: string | null;
  balance: ReactNode;
  payments: ReactNode;
  qr: ReactNode;
  budget: ReactNode;
}) {
  return (
    <div className="app">
      {topbar}
      <main className="dash">
        <div className="dash__main">
          <section className="head" aria-labelledby="m-name">
            <h1 className="head__name" id="m-name">
              {name}
            </h1>
            {area && <p className="head__sub">{area}</p>}
            {balance}
          </section>
          {payments}
        </div>
        <aside className="dash__side" aria-label="Your QR code and the demo wallet">
          {qr}
          {budget}
        </aside>
      </main>
    </div>
  );
}

/** While the merchant's row loads: the frame with quiet placeholders. */
export function PaymentsSkeleton() {
  return (
    <div className="app">
      <Topbar tab="payments" />
      <main className="dash" aria-busy="true">
        <div className="dash__main">
          <section className="head" aria-label="Loading your shop">
            <span className="skel skel--title" />
            <span className="skel skel--sub" />
            <div className="balance">
              <span className="skel skel--line" style={{ width: 140 }} />
              <span className="skel skel--figure" />
            </div>
          </section>
          <LedgerSkeleton />
        </div>
        <aside className="dash__side">
          <section className="qr-card qr-card--skel" aria-hidden="true">
            <span className="skel skel--line" style={{ width: 120, height: 24 }} />
            <div className="qr-card__stage">
              <span className="skel skel--qr" />
            </div>
            <span className="skel skel--line" style={{ width: 200 }} />
          </section>
          <BudgetSkeleton />
        </aside>
      </main>
    </div>
  );
}

export function LedgerSkeleton() {
  return (
    <section className="ledger" aria-busy="true" aria-label="Loading today's payments">
      <div className="ledger__head">
        <h2 className="ledger__title">Today&apos;s payments</h2>
      </div>
      <div className="tablewrap tablewrap--skel">
        {[0, 1, 2].map((i) => (
          <span key={i} className="skel skel--row" />
        ))}
      </div>
    </section>
  );
}

export function CounterSkeleton() {
  return (
    <div className="app">
      <Topbar tab="counter" />
      <main className="counter" aria-busy="true" aria-label="Loading the counter display">
        <div className="counter__idle">
          <span className="skel skel--title" />
          <span className="skel skel--line" style={{ width: 260 }} />
          <span className="skel skel--counter" />
        </div>
      </main>
    </div>
  );
}

/** Signed in, but there's no merchant row for this account. */
export function NoShop({ tab }: { tab: Tab }) {
  return (
    <div className="app">
      <Topbar tab={tab} />
      <main className="dash dash--solo">
        <div className="dash__main">
          <div className="empty">
            <ScanIcon className="ic empty__icon" />
            <h1 className="empty__title">Your shop isn&apos;t set up yet</h1>
            <p className="empty__text">
              You&apos;re signed in, but there&apos;s no shop for this account. Ask whoever runs the demo
              to run the database setup again.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
