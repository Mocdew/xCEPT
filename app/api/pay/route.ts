import { BaseError, parseUnits, WaitForTransactionReceiptTimeoutError } from "viem";

import { payBodySchema } from "@/lib/amount";
import { ConfigError, EXPLORER_TX_URL, erc20Abi, getChain } from "@/lib/chain";
import { findPayee, type PayeeLookup } from "@/lib/payee";
import { getAdminClient } from "@/lib/supabase/admin";
import { SupabaseConfigError } from "@/lib/supabase/env";

// Sending plus waiting for one BSC Testnet block normally takes a few seconds;
// leave room for a slow RPC before the platform cuts the request off.
export const maxDuration = 60;

const RECEIPT_TIMEOUT_MS = 45_000;

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Log an error by name and short message only: never the request body, env or key. */
function logError(stage: string, err: unknown) {
  if (err instanceof BaseError) {
    console.error(`[api/pay] ${stage}: ${err.name}: ${err.shortMessage}`);
  } else if (err instanceof Error) {
    console.error(`[api/pay] ${stage}: ${err.name}: ${err.message}`);
  } else {
    console.error(`[api/pay] ${stage}: unknown error`);
  }
}

/**
 * Send `amount` naira of test cNGN from the Demo payer wallet to the wallet
 * the merchant `merchantId` saved, and answer only once the transfer is
 * confirmed on chain.
 *
 * 400 bad body · 404 unknown merchant · 409 merchant has no wallet yet ·
 * 500 server misconfigured · 502/503/504 chain or database trouble.
 *
 * TODO(phase 5): before anything else, check the customer's PIN against
 * DEMO_PIN, rate-limit per IP with Upstash, insert a `pending` payment row
 * first, and take a single-flight lock so two requests can't spend the same
 * balance or nonce at once. Then update the row to `confirmed` / `failed`.
 */
export async function POST(request: Request) {
  // 1. Parse and validate the body. Never log it.
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Body must be JSON like {"merchantId":"…","amount":"100"}' }, 400);
  }

  const maxNaira = process.env.MAX_AMOUNT_NAIRA?.trim() || "500";
  let parsed;
  try {
    parsed = payBodySchema(maxNaira).safeParse(body);
  } catch (err) {
    logError("config", err);
    return json({ error: "Server is misconfigured" }, 500);
  }
  if (!parsed.success) {
    return json({ error: parsed.error.issues[0]?.message ?? "Invalid request" }, 400);
  }
  const { merchantId, amount } = parsed.data;

  // 2. The merchant to pay: their saved wallet, read with the secret key.
  let payee: PayeeLookup;
  try {
    payee = await findPayee(getAdminClient(), merchantId);
  } catch (err) {
    logError("merchant", err);
    if (err instanceof SupabaseConfigError) {
      return json({ error: "Server is misconfigured" }, 500);
    }
    return json({ error: "Could not look up the merchant, try again" }, 502);
  }
  if (payee.kind === "not_found") {
    return json({ error: "Unknown merchant" }, 404);
  }
  if (payee.kind === "no_wallet") {
    return json({ error: "This merchant hasn't connected a wallet yet" }, 409);
  }
  const merchant = payee.walletAddress;

  // 3. Chain setup.
  let chain: ReturnType<typeof getChain>;
  try {
    chain = getChain();
  } catch (err) {
    if (err instanceof ConfigError) logError("config", err);
    else logError("config", new Error("chain setup failed"));
    return json({ error: "Server is misconfigured" }, 500);
  }
  const { account, token, decimals, publicClient, walletClient } = chain;
  const value = parseUnits(amount, decimals);

  // 4. Make sure the demo wallet can pay: enough cNGN and enough tBNB for gas.
  let gas: bigint;
  try {
    const [cngn, tbnb] = await Promise.all([
      publicClient.readContract({
        address: token,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [account.address],
      }),
      publicClient.getBalance({ address: account.address }),
    ]);
    if (cngn < value || tbnb === BigInt(0)) {
      return json({ error: "Demo wallet empty" }, 503);
    }

    const { request: simulated } = await publicClient.simulateContract({
      account,
      address: token,
      abi: erc20Abi,
      functionName: "transfer",
      args: [merchant, value],
    });
    const [estimate, gasPrice] = await Promise.all([
      publicClient.estimateContractGas(simulated),
      publicClient.getGasPrice(),
    ]);
    if (tbnb < estimate * gasPrice) {
      return json({ error: "Demo wallet empty" }, 503);
    }
    gas = estimate;
  } catch (err) {
    logError("preflight", err);
    return json({ error: "Could not reach BSC Testnet, try again" }, 502);
  }

  // 5. Send, then wait for the receipt. Success only after it confirms.
  let hash: `0x${string}`;
  try {
    hash = await walletClient.writeContract({
      address: token,
      abi: erc20Abi,
      functionName: "transfer",
      args: [merchant, value],
      gas,
    });
  } catch (err) {
    logError("send", err);
    return json({ error: "Transfer could not be sent" }, 502);
  }
  const explorer = `${EXPLORER_TX_URL}${hash}`;

  try {
    const receipt = await publicClient.waitForTransactionReceipt({
      hash,
      timeout: RECEIPT_TIMEOUT_MS,
    });
    if (receipt.status !== "success") {
      return json({ error: "Transfer reverted on chain", hash, explorer }, 502);
    }
    return json({ hash, blockNumber: receipt.blockNumber.toString(), explorer });
  } catch (err) {
    logError("receipt", err);
    if (err instanceof WaitForTransactionReceiptTimeoutError) {
      // Sent but not confirmed yet: not a success. The hash lets someone check.
      return json({ error: "Transfer not confirmed yet", hash, explorer }, 504);
    }
    return json({ error: "Could not confirm transfer", hash, explorer }, 502);
  }
}
