import { formatInteger } from "./format";

/**
 * The Demo payer wallet's meter: how much test cNGN is left of the float it's
 * topped up to between demos. Whole naira only.
 */

/** What the wallet is topped up to from the cNGN faucet. The meter's full mark. */
export const DEMO_WALLET_FLOAT_NAIRA = 5000;

export type DemoWalletMeter = {
  value: number;
  max: number;
  /** 0–100, for the bar's width. */
  percent: number;
  /** "3,850 of 5,000 test cNGN" */
  text: string;
  low: boolean;
  /** The running-low line, or null when there's plenty. */
  note: string | null;
  capNaira: number;
};

export function demoWalletMeter(
  wholeNaira: number,
  capNaira: number,
  float = DEMO_WALLET_FLOAT_NAIRA,
): DemoWalletMeter {
  const value = Math.max(0, Math.floor(wholeNaira));
  const max = Math.max(float, value);
  const cap = capNaira > 0 ? capNaira : 500;
  // Low once fewer than two full-size payments are left.
  const low = value < cap * 2;
  const capText = `₦${formatInteger(cap)}`;
  let note: string | null = null;
  if (low) {
    note =
      value < cap
        ? `Not enough for a ${capText} payment. Top it up from the cNGN faucet before the next demo.`
        : `Running low: enough for one more ${capText} payment. Top it up from the cNGN faucet.`;
  }
  return {
    value,
    max,
    percent: max > 0 ? Math.min(100, (value / max) * 100) : 0,
    text: `${formatInteger(value)} of ${formatInteger(max)} test cNGN`,
    low,
    note,
    capNaira: cap,
  };
}

/** MAX_AMOUNT_NAIRA as a whole number for display; 500 if unset or odd. */
export function capNairaFromEnv(raw: string | undefined): number {
  const n = Number(raw?.trim());
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 500;
}
