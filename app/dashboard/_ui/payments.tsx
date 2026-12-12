import Link from "next/link";

import type { PaymentView } from "@/lib/payment-view";

import { AlertIcon, CheckIcon, DisplayIcon, ExternalIcon, ScanIcon } from "../../ui/icons";

/**
 * The claim-and-proof pair for the latest confirmed payment: the claim on the
 * left ("+₦500.00 received"), its on-chain proof on the right.
 *
 * When a payment lands (`seq` moves on), the claim rises first while the proof
 * reads "Finding its record…"; a beat later the proof resolves and rises. The
 * ledger's new row reads the same `finding` flag, so the two never disagree.
 */
export function PairView({
  payment,
  finding = false,
  seq = 0,
}: {
  payment: PaymentView;
  finding?: boolean;
  /** The landing that put this payment here; 0 for a plain render (no motion). */
  seq?: number;
}) {
  const rise = seq > 0 ? "rise" : undefined;
  return (
    <section className="pair" aria-label="Latest payment">
      <div className={rise ? "pair__claim rise" : "pair__claim"} key={`claim-${seq}`}>
        <h2 className="pair__title">
          <span className="pair__amt">+{payment.amount}</span> received
        </h2>
        <p className="pair__meta">
          No. {payment.no} · from a customer · {payment.time}
        </p>
      </div>
      <div className="pair__proof" data-state={finding ? "finding" : "done"}>
        {finding ? (
          <>
            <h2 className="pair__title">
              <span className="pair__finding--title">Finding its record…</span>
            </h2>
            <p className="pair__meta">Looking up the transfer on-chain</p>
          </>
        ) : (
          <div className={rise} key={`proof-${seq}`}>
            <h2 className="pair__title">{payment.confirmIn ? `Confirmed in ${payment.confirmIn}` : "Confirmed"}</h2>
            <p className="pair__meta">
              {payment.hashShort && <code>{payment.hashShort}</code>}
              {payment.block && (
                <>
                  {payment.hashShort && " · "}block <span className="mono">{payment.block}</span>
                </>
              )}
              {payment.explorerUrl && (
                <>
                  {" · "}
                  <a href={payment.explorerUrl} target="_blank" rel="noopener noreferrer">
                    View on BscScan
                    <ExternalIcon className="ic ic--sm" />
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </>
              )}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

/** A ledger row, and where it is in a landing (all optional: a plain render has neither). */
export type LedgerPayment = PaymentView & { finding?: boolean; isNew?: boolean };

/** "Today's payments": a table, a two-line list on narrow screens, or the empty state. */
export function LedgerView({
  payments,
  summary,
  walletSaved,
  counterHref = "/dashboard/counter",
}: {
  payments: LedgerPayment[];
  summary: string;
  walletSaved: boolean;
  counterHref?: string;
}) {
  return (
    <section className="ledger" aria-labelledby="ledger-title">
      <div className="ledger__head">
        <h2 className="ledger__title" id="ledger-title">
          Today&apos;s payments
        </h2>
        {summary && <p className="ledger__sum">{summary}</p>}
      </div>
      {payments.length > 0 ? (
        <div className="tablewrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">No.</th>
                <th scope="col">Amount</th>
                <th scope="col">Time</th>
                <th scope="col">Status</th>
                <th scope="col">Transaction</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <LedgerRow key={p.id} payment={p} />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty">
          <ScanIcon className="ic empty__icon" />
          <h3 className="empty__title">No payments yet</h3>
          <p className="empty__text">
            {walletSaved
              ? "Turn your screen toward the customer, or open the counter display. When they scan and pay, the payment appears here with its BscScan link."
              : "Connect your wallet above, then show customers your QR code. Each payment appears here with its BscScan link."}
          </p>
          {walletSaved && (
            <Link className="btn btn--ghost btn--sm" href={counterHref}>
              <DisplayIcon />
              Open counter display
            </Link>
          )}
        </div>
      )}
    </section>
  );
}

function LedgerRow({ payment: p }: { payment: LedgerPayment }) {
  // While the proof is found, the row shows its claim (amount, time) and waits;
  // when it resolves, the status and the link rise into place.
  const resolved = p.isNew && !p.finding ? "rise" : undefined;
  return (
    <tr data-status={p.status} className={p.isNew ? "is-new" : undefined}>
      <td className="c-no">
        <span className="c-lbl">No. </span>
        {p.no}
      </td>
      <td className="c-amt">{p.amount}</td>
      <td className="c-time">{p.time}</td>
      <td className="c-status">
        {p.finding ? (
          <span className="status status--finding">Finding…</span>
        ) : (
          <>
            <Status status={p.status} className={resolved} />
            {p.note ? <span className="status__note">{p.note}</span> : null}
          </>
        )}
      </td>
      <td className="c-tx">
        {p.finding ? (
          <>
            <span className="tx-finding" aria-hidden="true">
              —
            </span>
            <span className="sr-only">Looking up the transfer</span>
          </>
        ) : p.explorerUrl && p.hashShort ? (
          <a className={resolved} href={p.explorerUrl} target="_blank" rel="noopener noreferrer">
            <span>{p.hashShort}</span>
            <ExternalIcon className="ic ic--sm" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        ) : (
          <>
            <span className="tx-finding" aria-hidden="true">
              —
            </span>
            <span className="sr-only">
              {p.status === "pending" ? "Waiting for the transfer" : "No transfer was sent"}
            </span>
          </>
        )}
      </td>
    </tr>
  );
}

function Status({ status, className }: { status: PaymentView["status"]; className?: string }) {
  const cls = (base: string) => (className ? `${base} ${className}` : base);
  if (status === "confirmed") {
    return (
      <span className={cls("status")}>
        <CheckIcon />
        Confirmed
      </span>
    );
  }
  if (status === "pending") {
    return <span className={cls("status status--pending")}>Sending…</span>;
  }
  return (
    <span className={cls("status status--failed")}>
      <AlertIcon />
      Not sent
    </span>
  );
}
