"use client";

import {
  createContext,
  use,
  useCallback,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { useConnect, useConnection, useConnectors, useSwitchChain, type Connector } from "wagmi";

import { BSC_TESTNET_ID } from "@/lib/wallet";
import { NO_METAMASK, connectErrorMessage, type FlowMessage } from "@/lib/wallet-errors";
import { deriveWalletView, type ConnectSteps, type WalletView } from "@/lib/wallet-view";

type Flow = {
  phase: "idle" | "connecting";
  steps: ConnectSteps;
  /** Result of the last connect, shown beside the Connect or Switch button. */
  message: FlowMessage | null;
};

const IDLE_STEPS: ConnectSteps = { add: "pending", switch: "pending", read: "pending" };
const INITIAL: Flow = { phase: "idle", steps: IDLE_STEPS, message: null };

const FlowContext = createContext<{ flow: Flow; setFlow: Dispatch<SetStateAction<Flow>> } | null>(null);

/** Holds a connect in progress, so the sign-in screen, chip and balance agree on it. */
export function ConnectFlowProvider({ children }: { children: ReactNode }) {
  const [flow, setFlow] = useState<Flow>(INITIAL);
  const value = useMemo(() => ({ flow, setFlow }), [flow]);
  return <FlowContext value={value}>{children}</FlowContext>;
}

class NoMetaMaskError extends Error {}

/** MetaMask's EIP-6963 connector if it announced itself, else the injected fallback. */
function pickMetaMask(connectors: readonly Connector[]): Connector | undefined {
  return (
    connectors.find((c) => c.id === "io.metamask" || c.id === "io.metamask.flask") ??
    connectors.find((c) => c.id === "metaMask")
  );
}

export type MerchantWallet = {
  view: WalletView;
  steps: ConnectSteps;
  message: FlowMessage | null;
  /** Connect MetaMask and put it on BSC Testnet (up to two pop-ups). */
  connect: () => void;
  /** Already connected, on another network: switch to BSC Testnet. */
  switchNetwork: () => void;
};

/**
 * The merchant's wallet as the merchant screens see it. `signedIn` is the
 * address of the shop signed in this session (null on the sign-in screen).
 * Connecting only connects and switches networks: signing in is a separate
 * step (see sign-in.tsx), so nothing here talks to the server.
 */
export function useMerchantWallet(signedIn: string | null): MerchantWallet {
  const ctx = use(FlowContext);
  if (!ctx) throw new Error("useMerchantWallet must be used inside <Providers>");
  const { flow, setFlow } = ctx;

  const connection = useConnection();
  const connectors = useConnectors();
  const { mutateAsync: connectAsync } = useConnect();
  const { mutateAsync: switchChainAsync } = useSwitchChain();

  const view = deriveWalletView({
    saved: signedIn,
    metamask: { status: connection.status, address: connection.address, chainId: connection.chainId },
    connecting: flow.phase === "connecting",
  });

  /** Connect MetaMask if needed, without asking for anything else. */
  const ensureConnected = useCallback(async () => {
    if (connection.status === "connected" && connection.address) {
      return { address: connection.address, chainId: connection.chainId };
    }
    const connector = pickMetaMask(connectors);
    const provider = connector ? await connector.getProvider().catch(() => undefined) : undefined;
    if (!connector || !provider) throw new NoMetaMaskError();
    const result = await connectAsync({ connector });
    return { address: result.accounts[0], chainId: result.chainId };
  }, [connection.status, connection.address, connection.chainId, connectors, connectAsync]);

  const run = useCallback(
    async (fromSwitch: boolean) => {
      if (flow.phase === "connecting") return;
      setFlow((f) => ({
        ...f,
        phase: "connecting",
        message: null,
        steps: fromSwitch
          ? { add: "done", switch: "active", read: "pending" }
          : { add: "active", switch: "pending", read: "pending" },
      }));
      try {
        // Pop-up 1: let xCEPT see the account.
        const { chainId } = await ensureConnected();
        if (chainId !== BSC_TESTNET_ID) {
          // Pop-up 2: MetaMask adds BSC Testnet if it doesn't have it, then switches.
          await switchChainAsync({ chainId: BSC_TESTNET_ID });
        }
        setFlow((f) => ({ ...f, phase: "idle", steps: IDLE_STEPS, message: null }));
      } catch (err) {
        const message = err instanceof NoMetaMaskError ? NO_METAMASK : connectErrorMessage(err);
        setFlow((f) => ({ ...f, phase: "idle", steps: IDLE_STEPS, message }));
      }
    },
    [flow.phase, setFlow, ensureConnected, switchChainAsync],
  );

  return {
    view,
    steps: flow.steps,
    message: flow.message,
    connect: () => void run(false),
    switchNetwork: () => void run(true),
  };
}
