"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import type { ReceiptView } from "@/lib/public-pages";

import { copyText } from "../../ui/copy";
import { CheckIcon, CopyIcon, ExternalIcon } from "../../ui/icons";
import { shortHex } from "@/lib/format";

/**
 * The receipt: a confirmed payment's claim (the amount, paid to whom) above
 * its proof (payment number, time, confirmation time, block, network and the
 * transaction hash), with the BscScan link. Rendered at /r/{paymentId}, so a
 * refresh or a shared link shows the same thing.
 */
export function Receipt({ receipt }: { receipt: ReceiptView }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  return (
    <div className="cscreen done">
      <article className="receipt" aria-labelledby="r-amt">
        <div className="receipt__claim">
          <span className="receipt__badge" aria-hidden="true">
            <CheckIcon />
          </span>
          <h1 className="cscreen__title receipt__amt" id="r-amt" tabIndex={-1} ref={heading}>
            {receipt.amount}
          </h1>
          <p className="receipt__to">
            paid to <strong>{receipt.merchantName}</strong>
          </p>
        </div>
        <dl className="receipt__proof">
          <div>
            <dt>Payment</dt>
            <dd>No. {receipt.number}</dd>
          </div>
          <div>
            <dt>Time</dt>
            <dd>{receipt.time}</dd>
          </div>
          {receipt.confirmedIn ? (
            <div>
              <dt>Confirmed</dt>
              <dd>in {receipt.confirmedIn}</dd>
            </div>
          ) : null}
          <div>
            <dt>Block</dt>
            <dd className="mono">{receipt.block}</dd>
          </div>
          <div>
            <dt>Network</dt>
            <dd>BNB Smart Chain Testnet</dd>
          </div>
          <div>
            <dt>Transaction</dt>
            <dd className="mono">
              <code title={receipt.hash}>{shortHex(receipt.hash)}</code>
              <CopyHashButton hash={receipt.hash} />
            </dd>
          </div>
        </dl>
        <a className="btn btn--ghost btn--block btn--md" href={receipt.explorer} target="_blank" rel="noopener noreferrer">
          <span>View on BscScan</span>
          <ExternalIcon />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </article>
      <div className="cfoot">
        <Link className="btn btn--primary btn--block btn--lg" href={`/pay/${receipt.merchantId}`}>
          Done
        </Link>
      </div>
    </div>
  );
}

function CopyHashButton({ hash }: { hash: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    const ok = await copyText(hash);
    setState(ok ? "copied" : "failed");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), ok ? 1600 : 4000);
  }

  return (
    <>
      <button
        className="iconbtn iconbtn--sm"
        type="button"
        onClick={copy}
        aria-label={state === "copied" ? "Copied" : "Copy the transaction hash"}
        data-copied={state === "copied" || undefined}
      >
        {state === "copied" ? <CheckIcon /> : <CopyIcon />}
      </button>
      <span className="sr-only" role="status">
        {state === "copied" ? "Copied." : state === "failed" ? "Couldn't copy here. Select the hash and copy it instead." : ""}
      </span>
    </>
  );
}
