/**
 * Plain-language messages for what can go wrong while connecting MetaMask or
 * saving the address. `tone` picks the styling: "calm" for the merchant simply
 * closing a pop-up, "error" for something that needs fixing.
 */

export type FlowMessage = { tone: "calm" | "error"; text: string; installLink?: boolean };

type ErrorLike = { name?: unknown; code?: unknown; cause?: unknown; message?: unknown };

/** Walk an error and its causes (viem and wagmi wrap MetaMask's error). */
function chain(err: unknown): ErrorLike[] {
  const out: ErrorLike[] = [];
  let cur: unknown = err;
  for (let i = 0; i < 8 && cur && typeof cur === "object"; i++) {
    out.push(cur as ErrorLike);
    cur = (cur as ErrorLike).cause;
  }
  return out;
}

export const NO_METAMASK: FlowMessage = {
  tone: "error",
  text: "MetaMask isn't in this browser. Install it, then reload this page.",
  installLink: true,
};

export function connectErrorMessage(err: unknown): FlowMessage {
  const links = chain(err);
  const has = (test: (e: ErrorLike) => boolean) => links.some(test);

  if (has((e) => e.code === 4001 || e.name === "UserRejectedRequestError")) {
    return { tone: "calm", text: "You closed the MetaMask pop-up, so nothing changed. Try again when you're ready." };
  }
  if (has((e) => e.code === -32002 || e.name === "ResourceUnavailableRpcError")) {
    return { tone: "error", text: "MetaMask is already showing a request. Open MetaMask to finish it, then try again." };
  }
  if (has((e) => e.name === "ProviderNotFoundError" || e.name === "ConnectorNotFoundError")) {
    return NO_METAMASK;
  }
  return { tone: "error", text: "MetaMask didn't finish connecting. Try again." };
}

export type SaveError = "invalid" | "locked" | "no-shop" | "failed";

export function saveErrorMessage(error: SaveError): FlowMessage {
  switch (error) {
    case "invalid":
      return { tone: "error", text: "MetaMask gave an address xCEPT can't use. Pick another account and try again." };
    case "locked":
      return {
        tone: "error",
        text: "This demo shop already has a wallet saved, and it can't be changed from here. To change it, clear wallet_address on the merchant in Supabase.",
      };
    case "no-shop":
      return { tone: "error", text: "There's no shop to save the wallet to. Run the database setup first." };
    default:
      return { tone: "error", text: "Couldn't save your wallet. Check your connection and try again." };
  }
}
