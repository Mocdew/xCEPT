import Link from "next/link";

import type { PaymentView } from "@/lib/payment-view";

import { AlertIcon, CheckIcon, DisplayIcon, ExternalIcon, ScanIcon } from "../../ui/icons";

/**
 * The claim-and-proof pair for the latest confirmed payment: the claim on the
 * left ("+₦500.00 received"), its on-chain proof on the right.
 */
export function PairView({ payment }: { payment: PaymentView }) {
  return (
    <section className="pair" aria-label="Latest payment">
      <div className="pair__claim">
        <h2 className="pair__title">
          <span className="pair__amt">+{payment.amount}</span> received
        </h2>
        <p className="pair__meta">
          No. {payment.no} · from a customer · {payment.time}
        </p>
      </div>
      <div className="pair__proof">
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
    </section>
  );
}

/** "Today's payments": a table, a two-line list on narrow screens, or the empty state. */
export function LedgerView({
  payments,
  summary,
  walletSaved,
  counterHref = "/dashboard/counter",
}: {
  payments: PaymentView[];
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
              : "Connect MetaMask above, then show customers your QR code. Each payment appears here with its BscScan link."}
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

function LedgerRow({ payment: p }: { payment: PaymentView }) {
  return (
    <tr data-status={p.status}>
      <td className="c-no">
        <span className="c-lbl">No. </span>
        {p.no}
      </td>
      <td className="c-amt">{p.amount}</td>
      <td className="c-time">{p.time}</td>
      <td className="c-status">
        <Status status={p.status} />
      </td>
      <td className="c-tx">
        {p.explorerUrl && p.hashShort ? (
          <a href={p.explorerUrl} target="_blank" rel="noopener noreferrer">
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

function Status({ status }: { status: PaymentView["status"] }) {
  if (status === "confirmed") {
    return (
      <span className="status">
        <CheckIcon />
        Confirmed
      </span>
    );
  }
  if (status === "pending") {
    return <span className="status status--pending">Sending…</span>;
  }
  return (
    <span className="status status--failed">
      <AlertIcon />
      Not sent
    </span>
  );
}
