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
import { NO_WALLET, connectErrorMessage, type FlowMessage } from "@/lib/wallet-errors";
import { findWallets } from "@/lib/wallet-list";
import { deriveWalletView, type ConnectSteps, type WalletView } from "@/lib/wallet-view";

type Flow = {
  phase: "idle" | "connecting";
  steps: ConnectSteps;
  /** Result of the last connect, shown beside the Connect or Switch button. */
  message: FlowMessage | null;
  /** More than one wallet in this browser: the ones to choose from. */
  choices: Connector[] | null;
};

const IDLE_STEPS: ConnectSteps = { add: "pending", switch: "pending", read: "pending" };
const INITIAL: Flow = { phase: "idle", steps: IDLE_STEPS, message: null, choices: null };

const FlowContext = createContext<{ flow: Flow; setFlow: Dispatch<SetStateAction<Flow>> } | null>(null);

/** Holds a connect in progress, so the sign-in screen, chip and balance agree on it. */
export function ConnectFlowProvider({ children }: { children: ReactNode }) {
  const [flow, setFlow] = useState<Flow>(INITIAL);
  const value = useMemo(() => ({ flow, setFlow }), [flow]);
  return <FlowContext value={value}>{children}</FlowContext>;
}

class NoWalletError extends Error {}
class ChooseWallet extends Error {
  constructor(readonly wallets: Connector[]) {
    super("choose a wallet");
  }
}

export type MerchantWallet = {
  view: WalletView;
  steps: ConnectSteps;
  message: FlowMessage | null;
  /** Several wallets in this browser and none picked yet: list them, Rabby first. */
  choices: Connector[] | null;
  /**
   * Connect a wallet and put it on BSC Testnet (up to two pop-ups). With no
   * wallet named and more than one in the browser, it fills `choices` instead.
   */
  connect: (wallet?: Connector) => void;
  /** Close the wallet list without connecting. */
  cancelChoice: () => void;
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

  /** Connect the wallet if needed, without asking for anything else. */
  const ensureConnected = useCallback(
    async (picked?: Connector) => {
      if (connection.status === "connected" && connection.address) {
        return { address: connection.address, chainId: connection.chainId };
      }
      let connector = picked;
      if (!connector) {
        const wallets = await findWallets(connectors);
        if (wallets.length === 0) throw new NoWalletError();
        if (wallets.length > 1) throw new ChooseWallet(wallets);
        connector = wallets[0];
      }
      const result = await connectAsync({ connector });
      return { address: result.accounts[0], chainId: result.chainId };
    },
    [connection.status, connection.address, connection.chainId, connectors, connectAsync],
  );

  const run = useCallback(
    async (fromSwitch: boolean, picked?: Connector) => {
      if (flow.phase === "connecting") return;
      setFlow((f) => ({
        ...f,
        phase: "connecting",
        message: null,
        choices: null,
        steps: fromSwitch
          ? { add: "done", switch: "active", read: "pending" }
          : { add: "active", switch: "pending", read: "pending" },
      }));
      try {
        // Pop-up 1: let xCEPT see the account.
        const { chainId } = await ensureConnected(picked);
        if (chainId !== BSC_TESTNET_ID) {
          // Pop-up 2: the wallet adds BSC Testnet if it doesn't have it, then switches.
          await switchChainAsync({ chainId: BSC_TESTNET_ID });
        }
        setFlow((f) => ({ ...f, phase: "idle", steps: IDLE_STEPS, message: null }));
      } catch (err) {
        if (err instanceof ChooseWallet) {
          setFlow((f) => ({ ...f, phase: "idle", steps: IDLE_STEPS, choices: err.wallets }));
          return;
        }
        const message = err instanceof NoWalletError ? NO_WALLET : connectErrorMessage(err);
        setFlow((f) => ({ ...f, phase: "idle", steps: IDLE_STEPS, message }));
      }
    },
    [flow.phase, setFlow, ensureConnected, switchChainAsync],
  );

  return {
    view,
    steps: flow.steps,
    message: flow.message,
    choices: flow.choices,
    connect: (wallet?: Connector) => void run(false, wallet),
    cancelChoice: () => setFlow((f) => ({ ...f, choices: null })),
    switchNetwork: () => void run(true),
  };
}
