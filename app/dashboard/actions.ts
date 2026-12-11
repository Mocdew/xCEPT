"use server";

import { refresh } from "next/cache";

import { getDemoMerchant } from "@/lib/merchant";
import { getAdminClient } from "@/lib/supabase/admin";
import { parseWalletAddress } from "@/lib/wallet";
import type { SaveError } from "@/lib/wallet-errors";

export type SaveWalletResult = { ok: true; address: string } | { ok: false; error: SaveError };

/**
 * Save the MetaMask account as the demo shop's payout address.
 *
 * There's no sign-in, so anyone with the link can reach this. It therefore only
 * fills an empty wallet: once one is saved, it can't be changed from the
 * dashboard (clear wallet_address on the merchant in Supabase to set a new
 * one). The address is validated here and again by the table's check
 * constraint. On success the dashboard re-renders with the new address.
 */
export async function saveWalletAddress(input: unknown): Promise<SaveWalletResult> {
  const address = parseWalletAddress(input);
  if (!address) return { ok: false, error: "invalid" };

  let merchant;
  try {
    merchant = await getDemoMerchant();
  } catch {
    return { ok: false, error: "failed" };
  }
  if (!merchant) return { ok: false, error: "no-shop" };
  if (merchant.walletAddress) {
    return merchant.walletAddress.toLowerCase() === address.toLowerCase()
      ? { ok: true, address }
      : { ok: false, error: "locked" };
  }

  let data, error;
  try {
    // Only while still empty: two tabs saving at once can't overwrite each other.
    ({ data, error } = await getAdminClient()
      .from("merchants")
      .update({ wallet_address: address })
      .eq("id", merchant.id)
      .is("wallet_address", null)
      .select("id"));
  } catch {
    return { ok: false, error: "failed" };
  }
  if (error) return { ok: false, error: "failed" };
  if (!data || data.length === 0) return { ok: false, error: "locked" };

  // Re-render the dashboard in this same response: balance, QR code and chip
  // all read the saved address.
  refresh();
  return { ok: true, address };
}
