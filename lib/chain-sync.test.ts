import { describe, expect, it, vi } from "vitest";
import { zeroAddress, type Address, type Hash } from "viem";

import { ChainSync, dayStartBlock, findTransfersTo, MAX_BACKFILL, type LogReader } from "./chain-sync";
import type { WalletTransfer } from "./wallet-payment";

const TOKEN = "0x9538F41EE9f9d5B5A9f3154f355B88f4B1372E89" as Address;
const SHOP = "0x0293a30d9d0a1bE5C2B8e9cB0aF4a6Df1fA6Fae9" as Address;
const OTHER_SHOP = "0x1111111111111111111111111111111111111111" as Address;
const CUSTOMER = "0x2222222222222222222222222222222222222222" as Address;
const MERCHANT = "c91068db-7ec1-43a8-81e2-2245c211cf59";

const hash = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as Hash;
/** One block every 0.5 s; block 0 at this time. */
const GENESIS_MS = Date.parse("2026-12-12T00:00:00Z");
const blockTime = (n: bigint) => BigInt(Math.floor((GENESIS_MS + Number(n) * 500) / 1000));

type FakeLog = { tx: number; block: number; index?: number; from?: Address; to?: Address; value: bigint; address?: Address; removed?: boolean };

function fakeChain(logs: FakeLog[], latest: bigint) {
  const calls: { fromBlock: bigint; toBlock: bigint }[] = [];
  const client = {
    getBlockNumber: vi.fn(async () => latest),
    getBlock: vi.fn(async ({ blockNumber }: { blockNumber: bigint }) => ({ number: blockNumber, timestamp: blockTime(blockNumber) })),
    getLogs: vi.fn(async ({ fromBlock, toBlock, args }: { fromBlock: bigint; toBlock: bigint; args: { to: Address } }) => {
      calls.push({ fromBlock, toBlock });
      return logs
        .filter((l) => BigInt(l.block) >= fromBlock && BigInt(l.block) <= toBlock && (l.to ?? SHOP) === args.to)
        .map((l) => ({
          address: l.address ?? TOKEN,
          transactionHash: hash(l.tx),
          blockNumber: BigInt(l.block),
          logIndex: l.index ?? 0,
          removed: l.removed ?? false,
          args: { from: l.from ?? CUSTOMER, to: l.to ?? SHOP, value: l.value },
        }));
    }),
  };
  return { client: client as unknown as LogReader, calls, raw: client };
}

const NGN = (naira: number) => BigInt(naira) * BigInt(1_000_000); // 6 decimals

describe("findTransfersTo", () => {
  it("returns one payment per transaction, oldest first, with the block's time", async () => {
    const { client } = fakeChain(
      [
        { tx: 2, block: 20, value: NGN(300) },
        { tx: 1, block: 10, value: NGN(100) },
        { tx: 1, block: 10, index: 1, value: NGN(50) },
      ],
      BigInt(100),
    );
    const found = await findTransfersTo(client, { token: TOKEN, to: SHOP, decimals: 6, fromBlock: BigInt(0), toBlock: BigInt(100) });
    expect(found.map((t) => [t.hash, t.amountKobo, t.blockNumber])).toEqual([
      [hash(1), BigInt(15_000), BigInt(10)],
      [hash(2), BigInt(30_000), BigInt(20)],
    ]);
    expect(found[0].from).toBe(CUSTOMER);
    expect(found[0].blockTime.getTime()).toBe(GENESIS_MS + 5000);
  });

  it("skips minted tokens, the wallet paying itself, dust, removed logs and other tokens", async () => {
    const { client } = fakeChain(
      [
        { tx: 1, block: 1, from: zeroAddress, value: NGN(1000) },
        { tx: 2, block: 2, from: SHOP, value: NGN(10) },
        { tx: 3, block: 3, value: BigInt(9_999) }, // under one kobo
        { tx: 4, block: 4, value: NGN(5), removed: true },
        { tx: 5, block: 5, value: NGN(5), address: OTHER_SHOP },
        { tx: 6, block: 6, value: NGN(7) },
      ],
      BigInt(10),
    );
    const found = await findTransfersTo(client, { token: TOKEN, to: SHOP, decimals: 6, fromBlock: BigInt(0), toBlock: BigInt(10) });
    expect(found.map((t) => t.hash)).toEqual([hash(6)]);
  });
});

describe("dayStartBlock", () => {
  it("estimates the block at midnight in Lagos, a little early", async () => {
    // Lagos midnight on 12 Dec is 23:00 UTC on the 11th: before block 0 here, so use a later day.
    const latest = BigInt(200_000); // 100,000 s after GENESIS: 2026-12-13T03:46:40Z
    const { client } = fakeChain([], latest);
    const start = await dayStartBlock(client, latest, new Date(GENESIS_MS + 100_000_000));
    // Lagos midnight = 2026-12-12T23:00:00Z = block 165,600; 2% margin earlier.
    expect(start).toBeLessThan(BigInt(165_600));
    expect(start).toBeGreaterThan(BigInt(165_600 - 1500));
  });

  it("never looks back more than MAX_BACKFILL", async () => {
    // Blocks every 5 s: a day is far fewer blocks, so make the chain slow and old.
    const latest = BigInt(1_000_000);
    const { client } = fakeChain([], latest);
    const start = await dayStartBlock(client, latest, new Date(GENESIS_MS + 500_000_000));
    expect(start).toBeGreaterThanOrEqual(latest - MAX_BACKFILL);
  });
});

function makeSync(logs: FakeLog[], latest: bigint, opts: { now: number; wallet?: Address | null; span?: bigint; maxSpans?: number }) {
  const chain = fakeChain(logs, latest);
  const recorded: WalletTransfer[] = [];
  let now = opts.now;
  let wallet: Address | null = opts.wallet === undefined ? SHOP : opts.wallet;
  const sync = new ChainSync(
    {
      client: chain.client,
      token: TOKEN,
      decimals: 6,
      findWallet: async () => wallet,
      record: async (_merchant, t) => {
        if (recorded.some((r) => r.hash === t.hash)) return false;
        recorded.push(t);
        return true;
      },
      now: () => now,
    },
    { minIntervalMs: 3000, graceMs: 6000, span: opts.span ?? BigInt(50_000), maxSpans: opts.maxSpans ?? 4 },
  );
  return {
    sync,
    chain,
    recorded,
    advance: (ms: number) => {
      now += ms;
    },
    setWallet: (w: Address | null) => {
      wallet = w;
    },
  };
}

describe("ChainSync", () => {
  // Block 20,000 is 10,000 s after genesis; "now" is 30 s later.
  const LATEST = BigInt(20_000);
  const NOW = GENESIS_MS + 10_030_000;

  it("records today's transfers to the shop, then only new ones", async () => {
    const logs: FakeLog[] = [{ tx: 1, block: 19_000, value: NGN(100) }];
    const s = makeSync(logs, LATEST, { now: NOW });
    expect(await s.sync.sync(MERCHANT)).toMatchObject({ kind: "synced", recorded: 1, next: LATEST + BigInt(1) });
    expect(s.recorded.map((t) => t.hash)).toEqual([hash(1)]);

    // A new block with a new transfer: the next sync searches only past the last one.
    logs.push({ tx: 2, block: 20_010, value: NGN(200) });
    s.chain.raw.getBlockNumber.mockResolvedValue(BigInt(20_040));
    s.advance(60_000);
    expect(await s.sync.sync(MERCHANT)).toMatchObject({ kind: "synced", recorded: 1 });
    expect(s.recorded.map((t) => t.hash)).toEqual([hash(1), hash(2)]);
    expect(s.chain.calls.at(-1)).toEqual({ fromBlock: LATEST + BigInt(1), toBlock: BigInt(20_040) });
  });

  it("waits a few seconds before recording a brand-new transfer, so the pay page gets there first", async () => {
    // Block 20,050 is 5 s before NOW + 0: inside the 6 s grace.
    const logs: FakeLog[] = [
      { tx: 1, block: 19_000, value: NGN(100) },
      { tx: 2, block: 20_050, value: NGN(200) },
    ];
    const now = GENESIS_MS + 20_060 * 500;
    const s = makeSync(logs, BigInt(20_060), { now });
    expect(await s.sync.sync(MERCHANT)).toMatchObject({ kind: "synced", recorded: 1, next: BigInt(20_050) });

    s.advance(10_000);
    expect(await s.sync.sync(MERCHANT)).toMatchObject({ kind: "synced", recorded: 1 });
    expect(s.recorded.map((t) => t.hash)).toEqual([hash(1), hash(2)]);
  });

  it("searches at most once every few seconds per shop", async () => {
    const s = makeSync([], LATEST, { now: NOW });
    await s.sync.sync(MERCHANT);
    expect(await s.sync.sync(MERCHANT)).toEqual({ kind: "skipped" });
    s.advance(3000);
    expect(await s.sync.sync(MERCHANT)).toMatchObject({ kind: "synced" });
  });

  it("shares one search between polls that arrive together", async () => {
    const s = makeSync([], LATEST, { now: NOW });
    const [a, b] = [s.sync.sync(MERCHANT), s.sync.sync(MERCHANT)];
    expect(a).toBe(b);
    await a;
  });

  it("splits a long catch-up into spans and continues it on the next sync", async () => {
    const logs: FakeLog[] = [{ tx: 1, block: 19_990, value: NGN(100) }];
    const s = makeSync(logs, LATEST, { now: NOW, span: BigInt(1000), maxSpans: 2 });
    const first = await s.sync.sync(MERCHANT);
    expect(s.chain.calls).toHaveLength(2);
    expect(first.kind === "synced" && first.next).toBe(s.chain.calls[1].toBlock + BigInt(1));
    expect(s.recorded).toHaveLength(0);

    for (let i = 0; i < 20 && s.recorded.length === 0; i++) {
      s.advance(3000);
      await s.sync.sync(MERCHANT);
    }
    expect(s.recorded.map((t) => t.hash)).toEqual([hash(1)]);
  });

  it("does nothing for a shop without a wallet", async () => {
    const s = makeSync([{ tx: 1, block: 19_000, value: NGN(100) }], LATEST, { now: NOW, wallet: null });
    expect(await s.sync.sync(MERCHANT)).toEqual({ kind: "skipped" });
    expect(s.chain.raw.getLogs).not.toHaveBeenCalled();
  });

  it("starts over for a new wallet", async () => {
    const logs: FakeLog[] = [
      { tx: 1, block: 19_000, value: NGN(100) },
      { tx: 2, block: 19_500, to: OTHER_SHOP, value: NGN(400) },
    ];
    const s = makeSync(logs, LATEST, { now: NOW });
    await s.sync.sync(MERCHANT);
    s.setWallet(OTHER_SHOP);
    s.advance(3000);
    await s.sync.sync(MERCHANT);
    expect(s.recorded.map((t) => t.hash)).toEqual([hash(1), hash(2)]);
  });

  it("counts only transfers that weren't saved already", async () => {
    const logs: FakeLog[] = [
      { tx: 1, block: 19_000, value: NGN(100) },
      { tx: 2, block: 19_100, value: NGN(200) },
    ];
    const chain = fakeChain(logs, LATEST);
    const record = vi.fn(async (_m: string, t: WalletTransfer) => t.hash === hash(2));
    const sync = new ChainSync({ client: chain.client, token: TOKEN, decimals: 6, findWallet: async () => SHOP, record, now: () => NOW });
    expect(await sync.sync(MERCHANT)).toMatchObject({ kind: "synced", recorded: 1 });
    expect(record).toHaveBeenCalledTimes(2);
  });

  it("searches a span again when saving fails", async () => {
    const logs: FakeLog[] = [{ tx: 1, block: 19_000, value: NGN(100) }];
    const chain = fakeChain(logs, LATEST);
    let now = NOW;
    const record = vi.fn().mockRejectedValueOnce(new Error("db down")).mockResolvedValue(true);
    const sync = new ChainSync(
      { client: chain.client, token: TOKEN, decimals: 6, findWallet: async () => SHOP, record, now: () => now },
      { minIntervalMs: 3000, graceMs: 6000 },
    );
    await expect(sync.sync(MERCHANT)).rejects.toThrow("db down");
    now += 3000;
    expect(await sync.sync(MERCHANT)).toMatchObject({ kind: "synced", recorded: 1 });
    expect(record).toHaveBeenCalledTimes(2);
  });
});
