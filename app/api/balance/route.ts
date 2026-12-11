import { isAuthRetryableFetchError } from "@supabase/supabase-js";

import { ConfigError, readCngnBalance } from "@/lib/chain";
import { SupabaseConfigError } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { parseWalletAddress } from "@/lib/wallet";

/**
 * GET /api/balance: the signed-in merchant's test cNGN balance, read on-chain
 * for the address saved on their own row. The dashboard polls it every few
 * seconds, so it works without MetaMask in the browser.
 *
 * 200 { address, balance, decimals, blockNumber } (balance and blockNumber are
 * decimal strings: bigints don't survive JSON). 401 signed out, 409 no wallet
 * saved yet, 500 server misconfigured, 502 the database or chain didn't answer.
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
  let supabase;
  try {
    supabase = await createClient();
  } catch (err) {
    if (err instanceof SupabaseConfigError) return json({ error: "Server is misconfigured" }, 500);
    throw err;
  }

  const { data: claims, error: claimsError } = await supabase.auth.getClaims();
  if (claimsError && isAuthRetryableFetchError(claimsError)) {
    return json({ error: "Couldn't reach the database" }, 502);
  }
  const userId = claims?.claims?.sub;
  if (!userId) return json({ error: "Signed out" }, 401);

  // RLS limits this to the user's own row; the filter makes it explicit.
  const { data: merchant, error } = await supabase
    .from("merchants")
    .select("wallet_address")
    .eq("owner", userId)
    .maybeSingle();
  if (error) return json({ error: "Couldn't reach the database" }, 502);

  const address = parseWalletAddress(merchant?.wallet_address);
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
