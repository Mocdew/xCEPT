"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { AlertIcon } from "../../ui/icons";

/** Today's payments couldn't be read; the rest of the dashboard still works. */
export function LedgerError() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <section className="ledger" aria-labelledby="ledger-title">
      <div className="ledger__head">
        <h2 className="ledger__title" id="ledger-title">
          Today&apos;s payments
        </h2>
      </div>
      <div className="empty empty--error" role="alert">
        <AlertIcon className="ic empty__icon" />
        <h3 className="empty__title">Couldn&apos;t load today&apos;s payments</h3>
        <p className="empty__text">
          The database didn&apos;t answer. Your balance above is read straight from BSC Testnet, so it&apos;s
          still current.
        </p>
        <button
          className="btn btn--ghost btn--sm"
          type="button"
          disabled={pending}
          aria-busy={pending || undefined}
          onClick={() => startTransition(() => router.refresh())}
        >
          <span className="btn__spinner btn__spinner--ink" aria-hidden="true" />
          <span className="btn__label">Try again</span>
        </button>
      </div>
    </section>
  );
}
