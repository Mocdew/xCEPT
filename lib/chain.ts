import "server-only";

import {
  createPublicClient,
  createWalletClient,
  fallback,
  http,
  isAddress,
  parseAbi,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

/**
 * Server-only chain setup for the Demo payer wallet on BNB Smart Chain Testnet.
 *
 * Everything is built lazily on first use, so `next build` never needs the
 * secret, and a missing or malformed env var fails the request, not the build.
 * Error messages name the variable but never echo its value.
 */

export const EXPLORER_TX_URL = "https://testnet.bscscan.com/tx/";

/** Public BSC Testnet RPCs tried after RPC_URL, in order. */
const BACKUP_RPC_URLS = [
  "https://data-seed-prebsc-2-s1.bnbchain.org:8545",
  "https://bsc-testnet-rpc.publicnode.com",
];

export const erc20Abi = parseAbi([
  "function transfer(address to, uint256 amount) returns (bool)",
  "function balanceOf(address owner) view returns (uint256)",
  "event Transfer(address indexed from, address indexed to, uint256 value)",
]);

export class ConfigError extends Error {
  constructor(variable: string, problem: string) {
    super(`${variable} ${problem}`);
    this.name = "ConfigError";
  }
}

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new ConfigError(name, "is not set");
  return value;
}

function requireAddress(name: string): Address {
  const value = requireEnv(name);
  if (!isAddress(value)) throw new ConfigError(name, "is not a valid 0x address");
  return value;
}

function readPrivateKey(): Hex {
  const raw = requireEnv("PAYER_PRIVATE_KEY");
  // MetaMask exports the key without the 0x prefix; accept both.
  const key = raw.startsWith("0x") ? raw : `0x${raw}`;
  if (!/^0x[0-9a-fA-F]{64}$/.test(key)) {
    throw new ConfigError("PAYER_PRIVATE_KEY", "is not a 32-byte hex private key");
  }
  return key as Hex;
}

function createChain() {
  const rpcUrls = [process.env.RPC_URL?.trim(), ...BACKUP_RPC_URLS].filter(
    (url, i, all): url is string => !!url && all.indexOf(url) === i,
  );
  const transport = fallback(rpcUrls.map((url) => http(url, { timeout: 10_000 })));

  const decimalsRaw = requireEnv("CNGN_DECIMALS");
  if (!/^\d{1,2}$/.test(decimalsRaw)) {
    throw new ConfigError("CNGN_DECIMALS", "must be a small whole number");
  }

  const account = privateKeyToAccount(readPrivateKey());

  return {
    account,
    token: requireAddress("CNGN_TOKEN_ADDRESS"),
    // Safe: a validated 1–2 digit integer, not a money amount.
    decimals: Number(decimalsRaw),
    publicClient: createPublicClient({ chain: bscTestnet, transport }),
    walletClient: createWalletClient({ account, chain: bscTestnet, transport }),
  };
}

let chain: ReturnType<typeof createChain> | undefined;

/** The shared clients, account and token config. Throws `ConfigError` if env is incomplete. */
export function getChain() {
  chain ??= createChain();
  return chain;
}

/** Stand-in for the Supabase merchant lookup that arrives in phase 3. */
export function getDemoMerchantAddress(): Address {
  return requireAddress("DEMO_MERCHANT_ADDRESS");
}
