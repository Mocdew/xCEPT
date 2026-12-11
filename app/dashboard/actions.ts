"use server";

import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { refresh } from "next/cache";

import { createClient } from "@/lib/supabase/server";
import { parseWalletAddress } from "@/lib/wallet";
import type { SaveError } from "@/lib/wallet-errors";

export type SaveWalletResult = { ok: true; address: string } | { ok: false; error: SaveError };

/**
 * Save the MetaMask account as the signed-in merchant's payout address.
 *
 * Runs as the user (publishable key + session cookie), so row-level security
 * and the column grants allow exactly one thing: changing wallet_address on
 * their own row. The address is validated here and again by the table's check
 * constraint. On success the dashboard re-renders with the new address.
 */
export async function saveWalletAddress(input: unknown): Promise<SaveWalletResult> {
  const address = parseWalletAddress(input);
  if (!address) return { ok: false, error: "invalid" };

  let supabase;
  try {
    supabase = await createClient();
  } catch {
    return { ok: false, error: "failed" };
  }

  const { data: claims, error: claimsError } = await supabase.auth.getClaims();
  if (claimsError && isAuthRetryableFetchError(claimsError)) return { ok: false, error: "failed" };
  const userId = claims?.claims?.sub;
  if (!userId) return { ok: false, error: "signed-out" };

  const { data, error } = await supabase
    .from("merchants")
    .update({ wallet_address: address })
    .eq("owner", userId)
    .select("id");
  if (error) return { ok: false, error: "failed" };
  if (!data || data.length === 0) return { ok: false, error: "no-shop" };

  // Re-render the dashboard in this same response: balance, QR code and chip
  // all read the saved address.
  refresh();
  return { ok: true, address };
}
