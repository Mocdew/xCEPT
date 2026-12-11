import { connection } from "next/server";

import { ConfigError, readCngnBalance } from "@/lib/chain";
import { getDemoMerchant } from "@/lib/merchant";
import { SupabaseConfigError } from "@/lib/supabase/env";
import { parseWalletAddress } from "@/lib/wallet";

/**
 * GET /api/balance: the demo shop's test cNGN balance, read on-chain for the
 * address saved on its row. The dashboard polls it every few seconds, so it
 * works without MetaMask in the browser.
 *
 * 200 { address, balance, decimals, blockNumber } (balance and blockNumber are
 * decimal strings: bigints don't survive JSON). 409 no wallet saved yet,
 * 500 server misconfigured, 502 the database or chain didn't answer.
 */

export type BalanceResponse = {
  address: string;
  balance: string;
  decimals: number;
  blockNumber: string;
};

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  // Never prerender: the balance is read live, per request.
  await connection();
  let merchant;
  try {
    merchant = await getDemoMerchant();
  } catch (err) {
    if (err instanceof SupabaseConfigError) return json({ error: "Server is misconfigured" }, 500);
    return json({ error: "Couldn't reach the database" }, 502);
  }

  const address = parseWalletAddress(merchant?.walletAddress);
  if (!address) return json({ error: "No wallet saved" }, 409);

  try {
    const { balance, decimals, blockNumber } = await readCngnBalance(address);
    const body: BalanceResponse = {
      address,
      balance: balance.toString(),
      decimals,
      blockNumber: blockNumber.toString(),
    };
    return json(body);
  } catch (err) {
    if (err instanceof ConfigError) {
      console.error(`[api/balance] config: ${err.message}`);
      return json({ error: "Server is misconfigured" }, 500);
    }
    console.error(`[api/balance] read failed: ${err instanceof Error ? err.name : "unknown"}`);
    return json({ error: "Couldn't read BSC Testnet" }, 502);
  }
}
