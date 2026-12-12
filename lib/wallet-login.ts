import { keccak256, stringToHex } from "viem";
import { createSiweMessage } from "viem/siwe";
import { z } from "zod";

import { BSC_TESTNET_ID } from "./wallet";

/**
 * Sign in with a wallet. There are no passwords: the merchant connects
 * MetaMask, types their shop's name, and signs one Sign-In with Ethereum
 * message (free, no gas) to prove the address is theirs. The dashboard keeps the shop in memory only, so
 * leaving or reloading the page signs them out.
 *
 * Used on both sides: the browser builds the message, the server rebuilds it
 * from the same fields and checks the signature.
 */

/** How long a signed sign-in message stays good for. */
export const SIGN_IN_TTL_MS = 10 * 60 * 1000;
/** How far ahead of the server's clock a message may be dated (a fast laptop clock). */
export const SIGN_IN_SKEW_MS = 2 * 60 * 1000;

export const shopFieldsSchema = z.object({
  name: z
    .string()
    .transform((s) => s.trim().replace(/\s+/g, " "))
    .pipe(z.string().min(1, "Enter your shop's name").max(80, "Keep it under 80 characters")),
  area: z
    .string()
    .optional()
    .transform((s) => s?.trim().replace(/\s+/g, " ") || null)
    .pipe(z.string().max(80, "Keep it under 80 characters").nullable()),
});

export type ShopFields = z.output<typeof shopFieldsSchema>;

/**
 * The sign-in message: Sign-In with Ethereum (EIP-4361), so MetaMask shows its
 * own "Sign-in request" screen and checks the site asking matches `domain`.
 * Every field the server trusts is in it; the shop's name and area sit in the
 * statement, which SIWE allows on one line only (the schema above removes any
 * line breaks).
 */
export function signInMessage({
  address,
  name,
  area,
  issuedAt,
  domain,
  uri,
  nonce,
}: {
  address: string;
  name: string;
  area: string | null;
  issuedAt: string;
  /** The site's host, e.g. xcept-eight.vercel.app or localhost:3000. */
  domain: string;
  /** The site's origin, e.g. https://xcept-eight.vercel.app. */
  uri: string;
  /** At least 8 letters or digits, fresh for each sign-in. */
  nonce: string;
}): string {
  const issued = new Date(issuedAt);
  const shop = area ? `"${name}" in ${area}` : `"${name}"`;
  return createSiweMessage({
    address: address as `0x${string}`,
    chainId: BSC_TESTNET_ID,
    domain,
    uri,
    nonce,
    version: "1",
    statement: `Sign in to xCEPT as the shop ${shop}. Demo with test tokens, no real money. Free: this sends nothing.`,
    issuedAt: issued,
    expirationTime: new Date(issued.getTime() + SIGN_IN_TTL_MS),
  });
}

/** Is `issuedAt` an ISO time within the sign-in window of `now`? */
export function issuedRecently(issuedAt: string, now: number): boolean {
  const t = Date.parse(issuedAt);
  if (Number.isNaN(t)) return false;
  return t <= now + SIGN_IN_SKEW_MS && now - t <= SIGN_IN_TTL_MS;
}

/**
 * The auth user id behind a wallet's shop: the same UUID for the same address
 * every time, whatever its letter case. So a wallet always gets back the same
 * shop, and the same QR code, without anything stored in the browser.
 */
export function ownerIdForWallet(address: string): string {
  const h = keccak256(stringToHex(`xcept:wallet:${address.toLowerCase()}`)).slice(2, 34);
  // Shape it as an RFC 4122 UUID (version 5 nibble, variant 10xx).
  const variant = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** The placeholder email on a wallet's auth user. `.invalid` never receives mail. */
export function walletEmail(address: string): string {
  return `${address.toLowerCase()}@wallet.xcept.invalid`;
}
