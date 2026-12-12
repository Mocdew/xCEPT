import { keccak256, stringToHex } from "viem";
import { z } from "zod";

/**
 * Sign in with a wallet. There are no passwords: the merchant connects
 * MetaMask, types their shop's name, and signs one message (free, no gas) to
 * prove the address is theirs. The dashboard keeps the shop in memory only, so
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

/** The text MetaMask shows the merchant. Every field the server trusts is in it. */
export function signInMessage({
  address,
  name,
  area,
  issuedAt,
}: {
  address: string;
  name: string;
  area: string | null;
  issuedAt: string;
}): string {
  return [
    "Sign in to xCEPT (demo: test tokens, no real money).",
    "",
    "This proves the wallet is yours. It costs nothing and sends nothing.",
    "",
    `Wallet: ${address}`,
    `Shop: ${name}`,
    `Area: ${area ?? "-"}`,
    `Issued: ${issuedAt}`,
  ].join("\n");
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
