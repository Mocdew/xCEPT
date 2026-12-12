/**
 * Plain-language messages for what can go wrong while connecting MetaMask or
 * saving the address. `tone` picks the styling: "calm" for the merchant simply
 * closing a pop-up, "error" for something that needs fixing.
 */

export type FlowMessage = { tone: "calm" | "error"; text: string; installLink?: boolean };

type ErrorLike = { name?: unknown; code?: unknown; cause?: unknown; message?: unknown };

/** Walk an error and its causes (viem and wagmi wrap the wallet's error). */
function chain(err: unknown): ErrorLike[] {
  const out: ErrorLike[] = [];
  let cur: unknown = err;
  for (let i = 0; i < 8 && cur && typeof cur === "object"; i++) {
    out.push(cur as ErrorLike);
    cur = (cur as ErrorLike).cause;
  }
  return out;
}

/** The person said no in their wallet (closed the pop-up, pressed Reject). */
export function isUserRejection(err: unknown): boolean {
  return chain(err).some((e) => e.code === 4001 || e.name === "UserRejectedRequestError");
}

/** The wallet doesn't know BSC Testnet and couldn't add it (some mobile wallets). */
export function isUnknownChain(err: unknown): boolean {
  return chain(err).some((e) => e.code === 4902 || e.name === "SwitchChainNotSupportedError" || e.name === "ChainNotConfiguredError");
}

export const NO_WALLET: FlowMessage = {
  tone: "error",
  text: "There's no wallet in this browser. Install Rabby or MetaMask, then reload this page.",
  installLink: true,
};

export function connectErrorMessage(err: unknown): FlowMessage {
  const links = chain(err);
  const has = (test: (e: ErrorLike) => boolean) => links.some(test);

  if (has((e) => e.code === 4001 || e.name === "UserRejectedRequestError")) {
    return { tone: "calm", text: "You closed the wallet pop-up, so nothing changed. Try again when you're ready." };
  }
  if (has((e) => e.code === -32002 || e.name === "ResourceUnavailableRpcError")) {
    return { tone: "error", text: "Your wallet is already showing a request. Open your wallet to finish it, then try again." };
  }
  if (has((e) => e.name === "ProviderNotFoundError" || e.name === "ConnectorNotFoundError")) {
    return NO_WALLET;
  }
  return { tone: "error", text: "Your wallet didn't finish connecting. Try again." };
}

export type OpenShopError = "invalid" | "expired" | "signature" | "failed";

export function openShopErrorMessage(error: OpenShopError): FlowMessage {
  switch (error) {
    case "invalid":
      return { tone: "error", text: "Something in the form didn't come through. Check your shop's name and try again." };
    case "expired":
      return { tone: "error", text: "That sign-in took too long, or your computer's clock is off. Try again." };
    case "signature":
      return { tone: "error", text: "Your wallet signed with a different account. Pick the account you connected and try again." };
    default:
      return { tone: "error", text: "Couldn't open your shop. Check your connection and try again." };
  }
}
