import "server-only";

import { getChain, readCngnBalance } from "@/lib/chain";
import { capNairaFromEnv, demoWalletMeter, type DemoWalletMeter } from "@/lib/demo-wallet";

export type DemoWalletResult =
  | { kind: "ok"; meter: DemoWalletMeter }
  | { kind: "not-configured" }
  | { kind: "unreachable" };

/**
 * How much test cNGN the server-only Demo payer wallet has left. The private
 * key is only used to derive the wallet's address; nothing is signed.
 */
export async function readDemoWallet(): Promise<DemoWalletResult> {
  let payer;
  try {
    payer = getChain().account.address;
  } catch {
    return { kind: "not-configured" };
  }
  try {
    const { balance, decimals } = await readCngnBalance(payer);
    const wholeNaira = Number(balance / BigInt(10) ** BigInt(decimals));
    return { kind: "ok", meter: demoWalletMeter(wholeNaira, capNairaFromEnv(process.env.MAX_AMOUNT_NAIRA)) };
  } catch {
    return { kind: "unreachable" };
  }
}
