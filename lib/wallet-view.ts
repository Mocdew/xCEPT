import { BSC_TESTNET_ID, networkName, sameAddress } from "./wallet";

/**
 * What the dashboard shows about the merchant's wallet, worked out from three
 * sources: the address saved on their row (the truth for balance and QR code),
 * what MetaMask reports right now, and the connect flow in progress.
 *
 * MetaMask is only needed to save (and so prove) the address. Once one is
 * saved, the balance and QR code work without MetaMask in the browser.
 */

export type StepStatus = "pending" | "active" | "done";
export type ConnectSteps = { add: StepStatus; switch: StepStatus; read: StepStatus };

export type MetaMaskState = {
  status: "connected" | "connecting" | "reconnecting" | "disconnected";
  address?: string;
  chainId?: number;
};

export type BalanceState = "disconnected" | "wrongnet" | "connecting" | "ready";

export type WalletView = {
  balance: BalanceState;
  /** The topbar chip, or null when it's hidden. */
  chip: { state: "ready" | "wrongnet"; address: string; network: string } | null;
  /** MetaMask is on a different account from the saved one. */
  mismatch: { metamaskAddress: string; savedAddress: string } | null;
  qrLocked: boolean;
  /** The QR card's line while locked; the normal hint when not. */
  qrHint: string;
  /** Name of the network MetaMask is on, for the wrong-network prompt. */
  wrongNetwork: string;
};

export const QR_HINT = "Your phone camera is all you need.";

const LOCK_HINT: Record<Exclude<BalanceState, "ready">, string> = {
  disconnected: "Connect a wallet first, so payments have somewhere to land.",
  wrongnet: "Switch your wallet to BSC Testnet first, so you can watch payments land.",
  connecting: "Connecting your wallet…",
};

export function deriveWalletView({
  saved,
  metamask,
  connecting,
}: {
  saved: string | null;
  metamask: MetaMaskState;
  connecting: boolean;
}): WalletView {
  const connected = metamask.status === "connected" && !!metamask.address;
  const onTestnet = metamask.chainId === BSC_TESTNET_ID;

  let balance: BalanceState;
  if (connecting) balance = "connecting";
  else if (saved) balance = "ready";
  else if (connected && !onTestnet) balance = "wrongnet";
  else balance = "disconnected";

  let chip: WalletView["chip"] = null;
  if (balance === "ready" && saved) {
    chip = { state: "ready", address: saved, network: networkName(BSC_TESTNET_ID) };
  } else if (balance === "wrongnet" && metamask.address) {
    chip = { state: "wrongnet", address: metamask.address, network: networkName(metamask.chainId) };
  }

  const mismatch =
    !connecting && saved && connected && !sameAddress(saved, metamask.address)
      ? { metamaskAddress: metamask.address as string, savedAddress: saved }
      : null;

  return {
    balance,
    chip,
    mismatch,
    qrLocked: balance !== "ready",
    qrHint: balance === "ready" ? QR_HINT : LOCK_HINT[balance],
    wrongNetwork: networkName(metamask.chainId),
  };
}
