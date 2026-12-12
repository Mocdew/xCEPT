"use server";

import { isHex, recoverMessageAddress } from "viem";

import { openShopForWallet, type Shop } from "@/lib/merchant";
import { getAdminClient } from "@/lib/supabase/admin";
import { parseWalletAddress, sameAddress } from "@/lib/wallet";
import type { OpenShopError } from "@/lib/wallet-errors";
import { issuedRecently, shopFieldsSchema, signInMessage } from "@/lib/wallet-login";

export type OpenShopResult = { ok: true; shop: Shop } | { ok: false; error: OpenShopError };

/**
 * Sign in with a wallet and open its shop.
 *
 * Input: `{ address, name, area, issuedAt, signature }`, where `signature` is
 * MetaMask's personal_sign of signInMessage(...) over those same fields. The
 * signature is checked here (no RPC: it's recovered locally), so only the
 * wallet's owner can open or rename its shop.
 *
 * Nothing is set in the browser: no cookie, no session. The dashboard keeps the
 * returned shop in memory until the page is left.
 */
export async function openShop(input: unknown): Promise<OpenShopResult> {
  if (!input || typeof input !== "object") return { ok: false, error: "invalid" };
  const { address: rawAddress, name, area, issuedAt, signature } = input as Record<string, unknown>;

  const address = parseWalletAddress(rawAddress);
  const fields = shopFieldsSchema.safeParse({ name, area: area ?? undefined });
  if (!address || !fields.success || typeof issuedAt !== "string" || !isHex(signature)) {
    return { ok: false, error: "invalid" };
  }
  if (!issuedRecently(issuedAt, Date.now())) return { ok: false, error: "expired" };

  // The message is rebuilt from the raw fields the merchant saw in MetaMask.
  let signer;
  try {
    signer = await recoverMessageAddress({
      message: signInMessage({
        address: rawAddress as string,
        name: fields.data.name,
        area: fields.data.area,
        issuedAt,
      }),
      signature,
    });
  } catch {
    return { ok: false, error: "signature" };
  }
  if (!sameAddress(signer, address)) return { ok: false, error: "signature" };

  try {
    const shop = await openShopForWallet(getAdminClient(), address, fields.data);
    return { ok: true, shop };
  } catch (err) {
    console.error(`[dashboard] ${err instanceof Error ? err.message : "open shop failed"}`);
    return { ok: false, error: "failed" };
  }
}
