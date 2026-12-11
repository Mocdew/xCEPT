// Prints the Demo payer wallet's address and its cNGN and tBNB balances on
// BSC Testnet. Reads env from .env.local (see `npm run wallet`).
// Never prints the private key.

import { createPublicClient, fallback, formatUnits, http, isAddress, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

const rawKey = process.env.PAYER_PRIVATE_KEY?.trim();
if (!rawKey) fail("PAYER_PRIVATE_KEY is not set in .env.local");
const key = rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`;
if (!/^0x[0-9a-fA-F]{64}$/.test(key)) fail("PAYER_PRIVATE_KEY is not a 32-byte hex private key");

const token = process.env.CNGN_TOKEN_ADDRESS?.trim();
if (!token || !isAddress(token)) fail("CNGN_TOKEN_ADDRESS is missing or not a 0x address");

const decimalsRaw = process.env.CNGN_DECIMALS?.trim() || "6";
if (!/^\d{1,2}$/.test(decimalsRaw)) fail("CNGN_DECIMALS must be a small whole number");
const decimals = Number(decimalsRaw);

const rpcUrls = [
  process.env.RPC_URL?.trim(),
  "https://data-seed-prebsc-2-s1.bnbchain.org:8545",
  "https://bsc-testnet-rpc.publicnode.com",
].filter((url, i, all) => url && all.indexOf(url) === i);

const client = createPublicClient({
  chain: bscTestnet,
  transport: fallback(rpcUrls.map((url) => http(url, { timeout: 10_000 }))),
});

const { address } = privateKeyToAccount(key);
const abi = parseAbi(["function balanceOf(address owner) view returns (uint256)"]);

try {
  const [cngn, tbnb] = await Promise.all([
    client.readContract({ address: token, abi, functionName: "balanceOf", args: [address] }),
    client.getBalance({ address }),
  ]);

  console.log(`Demo payer  ${address}`);
  console.log(`cNGN        ${formatUnits(cngn, decimals)}`);
  console.log(`tBNB        ${formatUnits(tbnb, 18)}`);

  const merchant = process.env.DEMO_MERCHANT_ADDRESS?.trim();
  if (!merchant) console.log("Merchant    DEMO_MERCHANT_ADDRESS is not set");
  else if (!isAddress(merchant)) console.log("Merchant    DEMO_MERCHANT_ADDRESS is not a valid 0x address");
  else console.log(`Merchant    ${merchant}`);

  const ready = cngn > 0n && tbnb > 0n;
  console.log(ready ? "✓ Wallet can pay" : "✗ Wallet needs cNGN and tBNB from the faucets (see SETUP.md)");
  process.exit(ready ? 0 : 2);
} catch (err) {
  fail(`Could not read balances from BSC Testnet: ${err?.shortMessage ?? err?.message ?? "unknown error"}`);
}
