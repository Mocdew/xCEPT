import "server-only";

import { getLogChain } from "@/lib/chain";
import { linkTransfer } from "@/lib/charges";
import { ChainSync, type SyncResult } from "@/lib/chain-sync";
import { findPayee } from "@/lib/payee";
import { recordWalletPayment } from "@/lib/payment-record";
import { getAdminClient } from "@/lib/supabase/admin";

/**
 * The app's one ChainSync: the token and log client from the env, the shop's
 * wallet from `merchants`, and each transfer saved into `payments` as a
 * confirmed payment (see lib/chain-sync.ts).
 */

let sync: ChainSync | undefined;

function getSync(): ChainSync {
  if (sync) return sync;
  const { publicClient, token, decimals } = getLogChain();
  sync = new ChainSync({
    client: publicClient,
    token,
    decimals,
    findWallet: async (merchantId) => {
      const payee = await findPayee(getAdminClient(), merchantId);
      return payee.kind === "found" ? payee.walletAddress : null;
    },
    record: async (merchantId, transfer) => {
      // A hash another shop already has (two shops on one wallet) stays with that shop.
      const result = await recordWalletPayment(getAdminClient(), {
        merchantId,
        amountKobo: Number(transfer.amountKobo),
        hash: transfer.hash,
        blockNumber: transfer.blockNumber,
        // Found on the chain: only the block's time is known, so no "confirmed in".
        startedAt: transfer.blockTime,
        confirmedAt: transfer.blockTime,
        via: "chain",
      });
      // A transfer from any wallet app pays the shop's open counter charge for
      // exactly that amount. Also for one already saved but not linked (a link
      // that failed before is caught up on the next search).
      if (!result.payment.charge_id) {
        await linkTransfer(getAdminClient(), {
          payment: result.payment,
          merchantId,
          units: transfer.value,
          at: transfer.blockTime,
        });
      }
      return result.kind === "created";
    },
  });
  return sync;
}

/**
 * Bring a shop's payments up to date with the chain. Never rejects: a chain or
 * database hiccup is logged, and the next poll tries again.
 */
export async function syncChainPayments(merchantId: string): Promise<SyncResult | null> {
  try {
    const result = await getSync().sync(merchantId);
    if (result.kind === "synced" && result.recorded > 0) {
      console.info(`[chain sync] saved ${result.recorded} new payment${result.recorded === 1 ? "" : "s"} found on the chain`);
    }
    return result;
  } catch (err) {
    const name = err instanceof Error ? err.name : "unknown";
    const message = err instanceof Error ? (("shortMessage" in err && String(err.shortMessage)) || err.message) : "";
    console.warn(`[chain sync] ${name}${message ? `: ${message.slice(0, 160)}` : ""}`);
    return null;
  }
}
