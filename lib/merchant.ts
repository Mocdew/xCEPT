import "server-only";

import type { Address } from "viem";

import type { AdminClient } from "@/lib/supabase/admin";
import { ownerIdForWallet, walletEmail, type ShopFields } from "@/lib/wallet-login";

/** A signed-in merchant's shop, as the dashboard holds it for the session. */
export type Shop = {
  id: string;
  name: string;
  area: string | null;
  walletAddress: Address;
};

export class ShopError extends Error {
  constructor(stage: string, code: string | undefined) {
    super(`Could not open the shop (${stage}): ${code ?? "unknown"}`);
    this.name = "ShopError";
  }
}

/**
 * Open the shop for a wallet that has just signed in: create it the first time
 * that wallet signs in, otherwise give it the name and area typed this time.
 *
 * Why anything is kept on the server at all: the customer pays from their own
 * phone, and /api/pay must know where to send test cNGN and what to call the
 * shop. So each wallet has one merchant row (owned by an auth user whose id is
 * derived from the address, see ownerIdForWallet), and the QR code points at
 * it. The browser keeps nothing; the merchant signs in again on each visit.
 *
 * `address` must already be proven (a checked signature). Throws ShopError.
 */
export async function openShopForWallet(
  admin: AdminClient,
  address: Address,
  fields: ShopFields,
): Promise<Shop> {
  const owner = ownerIdForWallet(address);

  // The auth user the merchants row belongs to. It may exist from an earlier visit.
  const created = await admin.auth.admin.createUser({
    id: owner,
    email: walletEmail(address),
    email_confirm: true,
    user_metadata: { name: fields.name, area: fields.area, wallet: address },
  });
  if (created.error) {
    const exists = created.error.code === "email_exists" || created.error.code === "user_already_exists";
    if (!exists) throw new ShopError("account", created.error.code ?? String(created.error.status ?? ""));
  }

  // The sign-up trigger usually made the row already; either way, write this visit's details.
  const { data, error } = await admin
    .from("merchants")
    .upsert({ owner, name: fields.name, area: fields.area, wallet_address: address }, { onConflict: "owner" })
    .select("id, name, area")
    .single();
  if (error || !data) throw new ShopError("save", error?.code);

  return { id: data.id, name: data.name, area: data.area, walletAddress: address };
}
