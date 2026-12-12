import type { SupabaseClient } from "@supabase/supabase-js";
import { getAddress, isAddress, type Address } from "viem";

import type { Database } from "@/lib/supabase/database.types";

/**
 * A Supabase client typed for our tables. In the app this is the admin client
 * (secret key): the payer is an anonymous customer, and RLS would rightly hide
 * a merchant's wallet from them. Tests pass a stub.
 */
export type MerchantLookupClient = SupabaseClient<Database>;

export type PayeeLookup =
  | { kind: "found"; merchantId: string; name: string; area: string | null; walletAddress: Address }
  | { kind: "not_found" }
  | { kind: "no_wallet"; merchantId: string; name: string; area: string | null };

export class PayeeLookupError extends Error {
  constructor(code: string | undefined) {
    super(`merchant lookup failed: ${code ?? "unknown"}`);
    this.name = "PayeeLookupError";
  }
}

/**
 * A shop and the wallet it takes payments in: for the pay page (where the
 * customer's wallet sends to it), `POST /api/pay/wallet` (which checks a
 * payment arrived there) and `POST /api/pay` (the naira route).
 * `merchantId` must already be a validated UUID. Throws PayeeLookupError if
 * the database can't be read.
 */
export async function findPayee(
  client: MerchantLookupClient,
  merchantId: string,
): Promise<PayeeLookup> {
  const { data, error } = await client
    .from("merchants")
    .select("id, name, area, wallet_address")
    .eq("id", merchantId)
    .maybeSingle();
  if (error) throw new PayeeLookupError(error.code);

  const merchant = data;
  if (!merchant) return { kind: "not_found" };

  // The table's check constraint already enforces the format; stay defensive.
  const wallet = merchant.wallet_address?.trim();
  if (!wallet || !isAddress(wallet, { strict: false })) {
    return { kind: "no_wallet", merchantId: merchant.id, name: merchant.name, area: merchant.area };
  }
  return {
    kind: "found",
    merchantId: merchant.id,
    name: merchant.name,
    area: merchant.area,
    walletAddress: getAddress(wallet),
  };
}
