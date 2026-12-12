import type { DemoWalletMeter } from "@/lib/demo-wallet";
import { formatInteger } from "@/lib/format";

/**
 * The naira route's wallet (the Demo payer, standing in for an on-ramp
 * partner): how much test cNGN is left for naira payments, against what it's
 * topped up to. Wallet payments don't touch it.
 */
export function BudgetView({ meter }: { meter: DemoWalletMeter }) {
  return (
    <section className="budget" data-low={meter.low} aria-labelledby="budget-title">
      <div className="budget__row">
        <h2 className="budget__title" id="budget-title">
          Naira route (demo)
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
        <span>Max per naira payment</span>
        <span>₦{formatInteger(meter.capNaira)}</span>
      </div>
      {meter.note && <p className="budget__note">{meter.note}</p>}
    </section>
  );
}

/** The naira route card when its balance can't be shown. */
export function BudgetUnavailable({ reason }: { reason: "not-configured" | "unreachable" }) {
  return (
    <section className="budget" aria-labelledby="budget-title">
      <div className="budget__row">
        <h2 className="budget__title" id="budget-title">
          Naira route (demo)
        </h2>
      </div>
      <p className="budget__msg">
        {reason === "not-configured"
          ? "The naira route isn't set up on this server, so customers can only pay from their own wallets. Add PAYER_PRIVATE_KEY."
          : "Couldn't read the naira route's wallet from BSC Testnet just now. Reload to try again."}
      </p>
    </section>
  );
}

export function BudgetSkeleton() {
  return (
    <section className="budget" aria-busy="true" aria-label="Loading the naira route">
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
