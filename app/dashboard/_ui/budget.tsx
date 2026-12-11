import type { DemoWalletMeter } from "@/lib/demo-wallet";
import { formatInteger } from "@/lib/format";

/**
 * The Demo payer wallet: how much test cNGN is left to pay customers' demo
 * payments with, against what it's topped up to.
 */
export function BudgetView({ meter }: { meter: DemoWalletMeter }) {
  return (
    <section className="budget" data-low={meter.low} aria-labelledby="budget-title">
      <div className="budget__row">
        <h2 className="budget__title" id="budget-title">
          Demo wallet
        </h2>
        <p className="budget__value">{meter.text}</p>
      </div>
      <div
        className="meter"
        role="meter"
        aria-labelledby="budget-title"
        aria-valuemin={0}
        aria-valuemax={meter.max}
        aria-valuenow={meter.value}
        aria-valuetext={meter.text}
      >
        <span className="meter__bar" style={{ width: `${meter.percent}%` }} />
      </div>
      <div className="budget__row budget__row--mute">
        <span>Max per payment</span>
        <span>₦{formatInteger(meter.capNaira)}</span>
      </div>
      {meter.note && <p className="budget__note">{meter.note}</p>}
    </section>
  );
}

/** The demo wallet card when its balance can't be shown. */
export function BudgetUnavailable({ reason }: { reason: "not-configured" | "unreachable" }) {
  return (
    <section className="budget" aria-labelledby="budget-title">
      <div className="budget__row">
        <h2 className="budget__title" id="budget-title">
          Demo wallet
        </h2>
      </div>
      <p className="budget__msg">
        {reason === "not-configured"
          ? "The demo wallet isn't set up on this server yet, so customers can't pay. Add PAYER_PRIVATE_KEY."
          : "Couldn't read the demo wallet from BSC Testnet just now. Reload to try again."}
      </p>
    </section>
  );
}

export function BudgetSkeleton() {
  return (
    <section className="budget" aria-busy="true" aria-label="Loading the demo wallet">
      <div className="budget__row">
        <span className="skel skel--line" style={{ width: 96 }} />
        <span className="skel skel--line" style={{ width: 150 }} />
      </div>
      <span className="skel skel--meter" />
      <div className="budget__row">
        <span className="skel skel--line" style={{ width: 110 }} />
        <span className="skel skel--line" style={{ width: 40 }} />
      </div>
    </section>
  );
}
