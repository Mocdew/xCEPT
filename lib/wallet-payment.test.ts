import {
  encodeAbiParameters,
  encodeEventTopics,
  TransactionReceiptNotFoundError,
  WaitForTransactionReceiptTimeoutError,
  type Address,
  type Hash,
} from "viem";
import { describe, expect, it, vi } from "vitest";

import { erc20Abi } from "./chain-abi";
import { checkWalletTransfer, startedAt, unitsToKobo } from "./wallet-payment";

const TOKEN: Address = "0x9538F41EE9f9d5B5A9f3154f355B88f4B1372E89";
const OTHER_TOKEN: Address = "0x1111111111111111111111111111111111111111";
const SHOP: Address = "0xf3f4a6b1c2d3e4f5a6b7c8d9e0f1a2b3c4d58c96";
const CUSTOMER: Address = "0x0293dC38fAb846F4BA5Ff9203dF641d4E6DaFae9";
const SOMEONE: Address = "0x2222222222222222222222222222222222222222";
const HASH = `0x${"ab".repeat(32)}` as Hash;
const BLOCK = BigInt(147805431);
const BLOCK_TIME = 1797000000; // seconds

function transferLog(token: Address, from: Address, to: Address, value: bigint) {
  return {
    address: token,
    topics: encodeEventTopics({ abi: erc20Abi, eventName: "Transfer", args: { from, to } }),
    data: encodeAbiParameters([{ type: "uint256" }], [value]),
    blockNumber: BLOCK,
    transactionHash: HASH,
    logIndex: 0,
    blockHash: `0x${"cd".repeat(32)}`,
    transactionIndex: 0,
    removed: false,
  };
}

function reader(receipt: unknown) {
  return {
    waitForTransactionReceipt: vi.fn(async () => {
      if (receipt instanceof Error) throw receipt;
      return receipt;
    }),
    getBlock: vi.fn(async () => ({ timestamp: BigInt(BLOCK_TIME) })),
  } as never;
}

const receipt = (status: "success" | "reverted", logs: unknown[]) => ({
  status,
  logs,
  blockNumber: BLOCK,
  transactionHash: HASH,
});

const args = { hash: HASH, token: TOKEN, to: SHOP, decimals: 6, waitMs: 1000 };

describe("checkWalletTransfer", () => {
  it("reads a test cNGN transfer into the shop's wallet", async () => {
    const r = reader(receipt("success", [transferLog(TOKEN, CUSTOMER, SHOP, BigInt(500_000_000))]));
    expect(await checkWalletTransfer(r, args)).toEqual({
      kind: "ok",
      transfer: {
        hash: HASH,
        from: CUSTOMER,
        value: BigInt(500_000_000),
        amountKobo: BigInt(50_000),
        blockNumber: BLOCK,
        blockTime: new Date(BLOCK_TIME * 1000),
      },
    });
  });

  it("matches the shop's address in any letter case", async () => {
    const r = reader(receipt("success", [transferLog(TOKEN, CUSTOMER, SHOP, BigInt(1_000_000))]));
    const result = await checkWalletTransfer(r, { ...args, to: SHOP.toUpperCase().replace("0X", "0x") as Address });
    expect(result.kind).toBe("ok");
  });

  it("ignores other tokens and other recipients", async () => {
    const r = reader(
      receipt("success", [
        transferLog(OTHER_TOKEN, CUSTOMER, SHOP, BigInt(500_000_000)),
        transferLog(TOKEN, CUSTOMER, SOMEONE, BigInt(500_000_000)),
      ]),
    );
    expect(await checkWalletTransfer(r, args)).toEqual({ kind: "not_a_payment" });
  });

  it("is not a payment below one kobo", async () => {
    const r = reader(receipt("success", [transferLog(TOKEN, CUSTOMER, SHOP, BigInt(9_999))]));
    expect(await checkWalletTransfer(r, args)).toEqual({ kind: "not_a_payment" });
  });

  it("reports a reverted transaction", async () => {
    expect(await checkWalletTransfer(reader(receipt("reverted", [])), args)).toEqual({ kind: "reverted" });
  });

  it("is pending when the transaction isn't mined within the wait", async () => {
    const timeout = new WaitForTransactionReceiptTimeoutError({ hash: HASH });
    expect(await checkWalletTransfer(reader(timeout), args)).toEqual({ kind: "pending" });
    const missing = new TransactionReceiptNotFoundError({ hash: HASH });
    expect(await checkWalletTransfer(reader(missing), args)).toEqual({ kind: "pending" });
  });

  it("lets other chain errors through", async () => {
    await expect(checkWalletTransfer(reader(new Error("rpc down")), args)).rejects.toThrow("rpc down");
  });
});

describe("unitsToKobo", () => {
  it("drops anything below one kobo", () => {
    expect(unitsToKobo(BigInt(500_123_456), 6)).toBe(BigInt(50_012));
    expect(unitsToKobo(BigInt(5), 2)).toBe(BigInt(5));
    expect(unitsToKobo(BigInt(5), 0)).toBe(BigInt(500));
  });
});

describe("startedAt", () => {
  const block = new Date("2026-12-12T10:00:10Z");
  it("uses the page's time when it's within two minutes before the block", () => {
    expect(startedAt(Date.parse("2026-12-12T10:00:06Z"), block).toISOString()).toBe("2026-12-12T10:00:06.000Z");
  });
  it("never starts after the block or more than two minutes before it", () => {
    expect(startedAt(Date.parse("2026-12-12T10:05:00Z"), block)).toEqual(block);
    expect(startedAt(0, block).toISOString()).toBe("2026-12-12T09:58:10.000Z");
    expect(startedAt("soon", block)).toEqual(block);
  });
});
