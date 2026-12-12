"use server";

import { headers } from "next/headers";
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
 * Input: `{ address, name, area, issuedAt, domain, uri, nonce, signature }`,
 * where `signature` is MetaMask's personal_sign of signInMessage(...) (a SIWE
 * message) over those same fields. The signature is checked here (no RPC: it's
 * recovered locally), so only the wallet's owner can open or rename its shop.
 * The message must name this site: one signed for another site is refused.
 *
 * Nothing is set in the browser: no cookie, no session. The dashboard keeps the
 * returned shop in memory until the page is left.
 */
export async function openShop(input: unknown): Promise<OpenShopResult> {
  if (!input || typeof input !== "object") return { ok: false, error: "invalid" };
  const { address: rawAddress, name, area, issuedAt, domain, uri, nonce, signature } = input as Record<
    string,
    unknown
  >;

  const address = parseWalletAddress(rawAddress);
  const fields = shopFieldsSchema.safeParse({ name, area: area ?? undefined });
  if (
    !address ||
    !fields.success ||
    typeof issuedAt !== "string" ||
    typeof domain !== "string" ||
    typeof uri !== "string" ||
    typeof nonce !== "string" ||
    !isHex(signature)
  ) {
    return { ok: false, error: "invalid" };
  }
  if (!(await isThisSite(domain, uri))) return { ok: false, error: "invalid" };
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
        domain,
        uri,
        nonce,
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

/** Does the signed message name the site this request came to? */
async function isThisSite(domain: string, uri: string): Promise<boolean> {
  const h = await headers();
  // Behind a proxy the first forwarded host is the one the browser used.
  const host = (h.get("x-forwarded-host") ?? h.get("host"))?.split(",")[0].trim();
  if (!host || domain !== host) return false;
  try {
    const url = new URL(uri);
    return url.host === host && (url.protocol === "https:" || url.protocol === "http:");
  } catch {
    return false;
  }
}
