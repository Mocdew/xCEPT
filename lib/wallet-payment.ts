import {
  isAddressEqual,
  parseEventLogs,
  TransactionReceiptNotFoundError,
  WaitForTransactionReceiptTimeoutError,
  type Address,
  type Hash,
  type PublicClient,
} from "viem";

import { erc20Abi } from "@/lib/chain-abi";

/**
 * Checking a payment the customer sent from their own wallet.
 *
 * The pay page only reports a transaction hash. The truth comes from the
 * chain: the transaction must have succeeded, and its logs must hold a test
 * cNGN Transfer into the shop's wallet. The amount recorded is what the chain
 * says arrived, never what the page claims.
 */

export type WalletTransfer = {
  hash: Hash;
  from: Address;
  /** Test cNGN that reached the shop, in token base units (all matching Transfers added up). */
  value: bigint;
  /** In kobo (naira × 100), truncated below one kobo. */
  amountKobo: bigint;
  blockNumber: bigint;
  /** When the block was made, from the chain. */
  blockTime: Date;
};

export type TransferCheck =
  | { kind: "ok"; transfer: WalletTransfer }
  /** Not mined yet, or not seen by this node within the wait. */
  | { kind: "pending" }
  /** Mined, but reverted: nothing moved. */
  | { kind: "reverted" }
  /** Mined and fine, but it isn't (enough) test cNGN to this shop. */
  | { kind: "not_a_payment" };

type Reader = Pick<PublicClient, "waitForTransactionReceipt" | "getBlock">;

/** Base units → kobo, dropping anything below one kobo. */
export function unitsToKobo(value: bigint, decimals: number): bigint {
  return decimals >= 2 ? value / BigInt(10) ** BigInt(decimals - 2) : value * BigInt(10) ** BigInt(2 - decimals);
}

export async function checkWalletTransfer(
  client: Reader,
  args: { hash: Hash; token: Address; to: Address; decimals: number; waitMs: number },
): Promise<TransferCheck> {
  let receipt;
  try {
    receipt = await client.waitForTransactionReceipt({
      hash: args.hash,
      timeout: args.waitMs,
      pollingInterval: 500,
    });
  } catch (err) {
    if (err instanceof WaitForTransactionReceiptTimeoutError || err instanceof TransactionReceiptNotFoundError) {
      return { kind: "pending" };
    }
    throw err;
  }
  if (receipt.status !== "success") return { kind: "reverted" };

  const transfers = parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: receipt.logs, strict: true }).filter(
    (log) => isAddressEqual(log.address, args.token) && isAddressEqual(log.args.to, args.to),
  );
  const value = transfers.reduce((sum, log) => sum + log.args.value, BigInt(0));
  const amountKobo = unitsToKobo(value, args.decimals);
  if (transfers.length === 0 || amountKobo <= BigInt(0)) return { kind: "not_a_payment" };

  const block = await client.getBlock({ blockNumber: receipt.blockNumber });
  return {
    kind: "ok",
    transfer: {
      hash: receipt.transactionHash,
      from: transfers[0].args.from,
      value,
      amountKobo,
      blockNumber: receipt.blockNumber,
      blockTime: new Date(Number(block.timestamp) * 1000),
    },
  };
}

/** Earliest the payment can be said to have started: the page's word, kept within two minutes of the block. */
export function startedAt(reported: unknown, blockTime: Date): Date {
  const block = blockTime.getTime();
  const n = typeof reported === "number" && Number.isFinite(reported) ? reported : block;
  return new Date(Math.min(block, Math.max(block - 120_000, n)));
}
