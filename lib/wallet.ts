import { getAddress, isAddress, zeroAddress, type Address } from "viem";

/** BNB Smart Chain Testnet: the only chain xCEPT reads or pays on. */
export const BSC_TESTNET_ID = 97;

/**
 * A merchant's payout address from untrusted input (a server action argument,
 * a MetaMask account). Accepts any letter case, returns the EIP-55 checksum
 * form, or null if it isn't a usable address. The zero address is refused:
 * tokens sent there are gone.
 */
export function parseWalletAddress(input: unknown): Address | null {
  if (typeof input !== "string") return null;
  const value = input.trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(value)) return null;
  // A mixed-case address must carry a valid checksum; all-lower or all-upper may not.
  if (!isAddress(value, { strict: /[a-f]/.test(value.slice(2)) && /[A-F]/.test(value.slice(2)) })) {
    return null;
  }
  const address = getAddress(value);
  return address === zeroAddress ? null : address;
}

/** Addresses compare without regard to letter case. */
export function sameAddress(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase();
}

const NETWORK_NAMES: Record<number, string> = {
  1: "Ethereum Mainnet",
  10: "OP Mainnet",
  56: "BNB Smart Chain",
  97: "BSC Testnet",
  137: "Polygon",
  8453: "Base",
  42161: "Arbitrum One",
  43114: "Avalanche",
  59144: "Linea",
  11155111: "Sepolia",
};

/** A friendly name for the network MetaMask is on, for the wrong-network copy. */
export function networkName(chainId: number | undefined): string {
  if (chainId === undefined) return "another network";
  return NETWORK_NAMES[chainId] ?? `chain ${chainId}`;
}
