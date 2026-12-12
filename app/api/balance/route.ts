import { connection } from "next/server";

import { ConfigError, readCngnBalance } from "@/lib/chain";
import { parseWalletAddress } from "@/lib/wallet";

/**
 * GET /api/balance?address=0x…: a wallet's test cNGN balance, read on-chain.
 * The dashboard polls it every few seconds for the wallet the merchant signed
 * in with. A balance on a public chain is public, so this reads any address.
 *
 * 200 { address, balance, decimals, blockNumber } (balance and blockNumber are
 * decimal strings: bigints don't survive JSON). 400 no valid address,
 * 500 server misconfigured, 502 the chain didn't answer.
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

export async function GET(request: Request) {
  // Never prerender: the balance is read live, per request.
  await connection();
  const address = parseWalletAddress(new URL(request.url).searchParams.get("address"));
  if (!address) return json({ error: "Which wallet? Pass ?address=0x…" }, 400);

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
