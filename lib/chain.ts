import "server-only";

import {
  createPublicClient,
  createWalletClient,
  fallback,
  http,
  isAddress,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

import { erc20Abi } from "./chain-abi";

/**
 * Server-only chain setup for the Demo payer wallet on BNB Smart Chain Testnet.
 *
 * Everything is built lazily on first use, so `next build` never needs the
 * secret, and a missing or malformed env var fails the request, not the build.
 * Error messages name the variable but never echo its value.
 */

export { EXPLORER_TX_URL } from "./explorer";
export { erc20Abi };

/** Public BSC Testnet RPCs tried after RPC_URL, in order. */
const BACKUP_RPC_URLS = [
  "https://data-seed-prebsc-2-s1.bnbchain.org:8545",
  "https://bsc-testnet-rpc.publicnode.com",
];

/**
 * For searching Transfer logs. The bnbchain.org nodes refuse log searches
 * ("limit exceeded"); publicnode answers up to 50,000 blocks at a time.
 */
const LOG_RPC_URL = "https://bsc-testnet-rpc.publicnode.com";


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

function createReadChain() {
  const rpcUrls = [process.env.RPC_URL?.trim(), ...BACKUP_RPC_URLS].filter(
    (url, i, all): url is string => !!url && all.indexOf(url) === i,
  );
  const transport = fallback(rpcUrls.map((url) => http(url, { timeout: 10_000 })));

  const decimalsRaw = requireEnv("CNGN_DECIMALS");
  if (!/^\d{1,2}$/.test(decimalsRaw)) {
    throw new ConfigError("CNGN_DECIMALS", "must be a small whole number");
  }

  return {
    token: requireAddress("CNGN_TOKEN_ADDRESS"),
    // Safe: a validated 1–2 digit integer, not a money amount.
    decimals: Number(decimalsRaw),
    transport,
    publicClient: createPublicClient({ chain: bscTestnet, transport }),
  };
}

function createChain() {
  const read = getReadChain();
  const account = privateKeyToAccount(readPrivateKey());

  return {
    account,
    token: read.token,
    decimals: read.decimals,
    publicClient: read.publicClient,
    walletClient: createWalletClient({ account, chain: bscTestnet, transport: read.transport }),
  };
}

let readChain: ReturnType<typeof createReadChain> | undefined;

/**
 * Public reads only (balances, blocks): no private key needed. Throws
 * `ConfigError` if the token settings are missing.
 */
export function getReadChain() {
  readChain ??= createReadChain();
  return readChain;
}

/**
 * The test cNGN balance of `owner`, read at a known block so the block shown
 * beside the figure is the one the figure came from.
 */
export async function readCngnBalance(owner: Address) {
  const { publicClient, token, decimals } = getReadChain();
  const blockNumber = await publicClient.getBlockNumber({ cacheTime: 0 });
  const balance = await publicClient.readContract({
    address: token,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [owner],
    blockNumber,
  });
  return { balance, decimals, blockNumber };
}

let logClient: ReturnType<typeof createLogClient> | undefined;

function createLogClient() {
  const { token, decimals } = getReadChain();
  const urls = [LOG_RPC_URL, process.env.RPC_URL?.trim(), ...BACKUP_RPC_URLS].filter(
    (url, i, all): url is string => !!url && all.indexOf(url) === i,
  );
  const transport = fallback(urls.map((url) => http(url, { timeout: 15_000 })));
  return { token, decimals, publicClient: createPublicClient({ chain: bscTestnet, transport }) };
}

/** A read client for log searches (publicnode first). Throws `ConfigError` if the token settings are missing. */
export function getLogChain() {
  logClient ??= createLogClient();
  return logClient;
}

let chain: ReturnType<typeof createChain> | undefined;

/** The shared clients, account and token config. Throws `ConfigError` if env is incomplete. */
export function getChain() {
  chain ??= createChain();
  return chain;
}
