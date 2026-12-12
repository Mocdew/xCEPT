import { getAbiItem, isAddressEqual, zeroAddress, type Address, type Hash, type PublicClient } from "viem";

import { erc20Abi } from "./chain-abi";
import { lagosDayStart } from "./format";
import { unitsToKobo, type WalletTransfer } from "./wallet-payment";

/**
 * Reading payments from the chain: every test cNGN transfer into a shop's
 * wallet becomes a payment, however it was sent: from the pay page, the
 * naira route, or straight from any wallet app to the shop's address.
 *
 * The dashboard's poll asks for a sync; this searches the token's Transfer
 * logs from where the last search stopped, and hands each new transfer to
 * `record`. Recording is keyed by the transaction hash, so a transfer the pay
 * page or the naira route already saved is found, not saved twice, and a
 * search that runs again (a restart, a second server) changes nothing.
 *
 * Pure apart from the injected client and callbacks, so it's tested on its own.
 */

const TRANSFER = getAbiItem({ abi: erc20Abi, name: "Transfer" });

/** Most blocks one log search may cover (publicnode's limit; about 6 hours of BSC Testnet). */
export const LOG_SPAN = BigInt(50_000);
/** Never look back further than this on a first search: about a day. */
export const MAX_BACKFILL = BigInt(200_000);

export type LogReader = Pick<PublicClient, "getLogs" | "getBlock" | "getBlockNumber">;

/**
 * Test cNGN transfers into `to` between two blocks, oldest first, one per
 * transaction (several Transfers in one transaction are added up). Minted
 * tokens (from the zero address, e.g. a faucet) and transfers from the wallet
 * to itself aren't payments, and neither is anything under one kobo.
 */
export async function findTransfersTo(
  client: LogReader,
  args: { token: Address; to: Address; decimals: number; fromBlock: bigint; toBlock: bigint },
): Promise<WalletTransfer[]> {
  const logs = await client.getLogs({
    address: args.token,
    event: TRANSFER,
    args: { to: args.to },
    fromBlock: args.fromBlock,
    toBlock: args.toBlock,
    strict: true,
  });

  const byTx = new Map<Hash, { from: Address; value: bigint; blockNumber: bigint; order: number }>();
  for (const log of logs) {
    if (log.removed || log.transactionHash === null || log.blockNumber === null) continue;
    // A node may ignore the topic filter; check the log is really ours.
    if (!isAddressEqual(log.address, args.token) || !isAddressEqual(log.args.to, args.to)) continue;
    if (isAddressEqual(log.args.from, zeroAddress) || isAddressEqual(log.args.from, args.to)) continue;
    const hash = log.transactionHash.toLowerCase() as Hash;
    const seen = byTx.get(hash);
    if (seen) seen.value += log.args.value;
    else
      byTx.set(hash, {
        from: log.args.from,
        value: log.args.value,
        blockNumber: log.blockNumber,
        order: Number(log.blockNumber) * 100_000 + (log.logIndex ?? 0),
      });
  }

  const found = [...byTx]
    .map(([hash, t]) => ({ hash, ...t, amountKobo: unitsToKobo(t.value, args.decimals) }))
    .filter((t) => t.amountKobo > BigInt(0))
    .sort((a, b) => a.order - b.order);

  const times = new Map<bigint, Date>();
  for (const blockNumber of new Set(found.map((t) => t.blockNumber))) {
    const block = await client.getBlock({ blockNumber });
    times.set(blockNumber, new Date(Number(block.timestamp) * 1000));
  }

  return found.map((t) => ({
    hash: t.hash,
    from: t.from,
    value: t.value,
    amountKobo: t.amountKobo,
    blockNumber: t.blockNumber,
    blockTime: times.get(t.blockNumber)!,
  }));
}

/**
 * About where today (Lagos) began on the chain: the first search starts
 * there. Estimated from the recent block rate, with a little margin before
 * midnight rather than after it, and never more than MAX_BACKFILL back.
 */
export async function dayStartBlock(client: LogReader, latest: bigint, now: Date): Promise<bigint> {
  const sample = latest > BigInt(10_000) ? BigInt(10_000) : latest;
  if (sample === BigInt(0)) return BigInt(0);
  const [head, past] = await Promise.all([
    client.getBlock({ blockNumber: latest }),
    client.getBlock({ blockNumber: latest - sample }),
  ]);
  const msPerBlock = (Number(head.timestamp - past.timestamp) * 1000) / Number(sample);
  const sinceMidnight = Number(head.timestamp) * 1000 - Date.parse(lagosDayStart(now));
  if (!(msPerBlock > 0) || sinceMidnight <= 0) return latest;
  let back = BigInt(Math.ceil((sinceMidnight / msPerBlock) * 1.02));
  if (back > MAX_BACKFILL) back = MAX_BACKFILL;
  return back >= latest ? BigInt(0) : latest - back;
}

export type SyncResult =
  /** Ran too recently, or the shop has no wallet: nothing searched. */
  | { kind: "skipped" }
  /** Searched up to (but not including) `next`; `recorded` transfers were new payments. */
  | { kind: "synced"; recorded: number; next: bigint };

export type ChainSyncDeps = {
  client: LogReader;
  token: Address;
  decimals: number;
  /** The wallet the shop takes payments in, or null if it has none (or doesn't exist). */
  findWallet: (merchantId: string) => Promise<Address | null>;
  /**
   * Save one transfer as the shop's payment; must be safe to call twice for
   * the same hash. True if it was new, false if it was already saved.
   */
  record: (merchantId: string, transfer: WalletTransfer) => Promise<boolean>;
  now?: () => number;
};

export type ChainSyncOptions = {
  /** At most one search per shop in this window; polls in between share the last one. */
  minIntervalMs: number;
  /**
   * A transfer this recent is left for the next search, so the pay page (which
   * knows when the customer pressed Pay) gets to record it first.
   */
  graceMs: number;
  /** Log searches per sync; a long catch-up continues on the next one. */
  maxSpans: number;
  span: bigint;
};

export const DEFAULT_SYNC_OPTIONS: ChainSyncOptions = {
  minIntervalMs: 3000,
  graceMs: 6000,
  maxSpans: 4,
  span: LOG_SPAN,
};

/** Where each shop's search got to. Kept in memory: a restart searches today again, which is harmless. */
export class ChainSync {
  private cursors = new Map<string, { wallet: Address; next: bigint }>();
  private running = new Map<string, Promise<SyncResult>>();
  private lastRun = new Map<string, number>();
  private readonly opts: ChainSyncOptions;

  constructor(
    private readonly deps: ChainSyncDeps,
    opts: Partial<ChainSyncOptions> = {},
  ) {
    this.opts = { ...DEFAULT_SYNC_OPTIONS, ...opts };
  }

  private now() {
    return this.deps.now?.() ?? Date.now();
  }

  /** Search for this shop's new transfers, unless one ran moments ago. Rejects if the chain or database fails. */
  sync(merchantId: string): Promise<SyncResult> {
    const inflight = this.running.get(merchantId);
    if (inflight) return inflight;
    const now = this.now();
    const last = this.lastRun.get(merchantId);
    if (last !== undefined && now - last < this.opts.minIntervalMs) return Promise.resolve({ kind: "skipped" });
    this.lastRun.set(merchantId, now);
    const run = this.run(merchantId).finally(() => this.running.delete(merchantId));
    this.running.set(merchantId, run);
    return run;
  }

  private async run(merchantId: string): Promise<SyncResult> {
    const { client, token, decimals } = this.deps;
    const wallet = await this.deps.findWallet(merchantId);
    if (!wallet) {
      this.cursors.delete(merchantId);
      return { kind: "skipped" };
    }
    const latest = await client.getBlockNumber({ cacheTime: 0 });

    let cursor = this.cursors.get(merchantId);
    if (!cursor || !isAddressEqual(cursor.wallet, wallet)) {
      // First search for this shop (or it changed wallet): start at today's first block.
      cursor = { wallet, next: await dayStartBlock(client, latest, new Date(this.now())) };
      this.cursors.set(merchantId, cursor);
    }

    const cutoff = this.now() - this.opts.graceMs;
    let recorded = 0;
    for (let i = 0; i < this.opts.maxSpans && cursor.next <= latest; i++) {
      const fromBlock: bigint = cursor.next;
      const last: bigint = fromBlock + this.opts.span - BigInt(1);
      const toBlock: bigint = last < latest ? last : latest;
      const transfers = await findTransfersTo(client, { token, to: wallet, decimals, fromBlock, toBlock });

      let resumeAt: bigint = toBlock + BigInt(1);
      for (const transfer of transfers) {
        if (transfer.blockTime.getTime() > cutoff) {
          resumeAt = transfer.blockNumber;
          break;
        }
        if (await this.deps.record(merchantId, transfer)) recorded++;
      }
      // Only past what was searched and saved: a failure above searches this span again.
      cursor = { wallet, next: resumeAt };
      this.cursors.set(merchantId, cursor);
      if (resumeAt <= toBlock) break;
    }
    return { kind: "synced", recorded, next: cursor.next };
  }
}
