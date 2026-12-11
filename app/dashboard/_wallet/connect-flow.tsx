"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  use,
  useCallback,
  useMemo,
  useState,
  useTransition,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { useConnect, useConnection, useConnectors, useSwitchChain, type Connector } from "wagmi";

import { BSC_TESTNET_ID } from "@/lib/wallet";
import {
  NO_METAMASK,
  connectErrorMessage,
  saveErrorMessage,
  type FlowMessage,
  type SaveError,
} from "@/lib/wallet-errors";
import { deriveWalletView, type ConnectSteps, type WalletView } from "@/lib/wallet-view";

import { saveWalletAddress, type SaveWalletResult } from "../actions";
import { balanceQuery } from "./balance-query";

type Flow = {
  phase: "idle" | "connecting";
  steps: ConnectSteps;
  /** Result of the last connect, shown beside the Connect or Switch button. */
  message: FlowMessage | null;
  /** "Use this account instead" in progress, and its outcome. */
  adopting: boolean;
  adoptMessage: FlowMessage | null;
  /** "Check it in MetaMask" (connect without saving) in progress, and its outcome. */
  checking: boolean;
  checkMessage: FlowMessage | null;
};

const IDLE_STEPS: ConnectSteps = { add: "pending", switch: "pending", read: "pending" };
const INITIAL: Flow = {
  phase: "idle",
  steps: IDLE_STEPS,
  message: null,
  adopting: false,
  adoptMessage: null,
  checking: false,
  checkMessage: null,
};

const FlowContext = createContext<{ flow: Flow; setFlow: Dispatch<SetStateAction<Flow>> } | null>(null);

/** Holds a connect in progress, so the balance, QR card and chip agree on it. */
export function ConnectFlowProvider({ children }: { children: ReactNode }) {
  const [flow, setFlow] = useState<Flow>(INITIAL);
  const value = useMemo(() => ({ flow, setFlow }), [flow]);
  return <FlowContext value={value}>{children}</FlowContext>;
}

class NoMetaMaskError extends Error {}
class SaveFailedError extends Error {
  constructor(readonly code: SaveError) {
    super(code);
  }
}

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
  adopting: boolean;
  adoptMessage: FlowMessage | null;
  checking: boolean;
  checkMessage: FlowMessage | null;
  /** MetaMask isn't connected in this browser right now. */
  metamaskAway: boolean;
  connect: () => void;
  switchNetwork: () => void;
  adoptAccount: () => void;
  checkInMetaMask: () => void;
};

/**
 * The merchant's wallet as the dashboard sees it, plus the three things the
 * merchant can do: connect (and save), switch networks, or adopt the account
 * MetaMask is on now. `saved` is the address on their row, from the server.
 */
export function useMerchantWallet(saved: string | null): MerchantWallet {
  const ctx = use(FlowContext);
  if (!ctx) throw new Error("useMerchantWallet must be used inside <Providers>");
  const { flow, setFlow } = ctx;

  const connection = useConnection();
  const connectors = useConnectors();
  const { mutateAsync: connectAsync } = useConnect();
  const { mutateAsync: switchChainAsync } = useSwitchChain();
  const queryClient = useQueryClient();
  const [, startTransition] = useTransition();

  const view = deriveWalletView({
    saved,
    metamask: { status: connection.status, address: connection.address, chainId: connection.chainId },
    connecting: flow.phase === "connecting",
  });

  // Server actions that re-render the page run inside a transition.
  const save = useCallback(
    (address: string) =>
      new Promise<SaveWalletResult>((resolve, reject) => {
        startTransition(async () => {
          try {
            resolve(await saveWalletAddress(address));
          } catch (err) {
            reject(err);
          }
        });
      }),
    [],
  );

  const setSteps = useCallback(
    (steps: ConnectSteps) => setFlow((f) => ({ ...f, steps })),
    [setFlow],
  );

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
        adoptMessage: null,
        steps: fromSwitch
          ? { add: "done", switch: "active", read: "pending" }
          : { add: "active", switch: "pending", read: "pending" },
      }));
      try {
        // Pop-up 1: let xCEPT see the account.
        const { address, chainId } = await ensureConnected();
        if (chainId !== BSC_TESTNET_ID) {
          // Pop-up 2: MetaMask adds BSC Testnet if it doesn't have it, then switches.
          if (!fromSwitch) setSteps({ add: "active", switch: "pending", read: "pending" });
          await switchChainAsync({ chainId: BSC_TESTNET_ID });
        }
        setSteps({ add: "done", switch: "done", read: "active" });

        const result = await save(address);
        if (!result.ok) throw new SaveFailedError(result.error);
        // Hold the steps until the first balance read, so the figure lands complete.
        await queryClient.fetchQuery(balanceQuery(result.address)).catch(() => undefined);
        setFlow((f) => ({ ...f, phase: "idle", steps: IDLE_STEPS, message: null }));
      } catch (err) {
        const message =
          err instanceof SaveFailedError
            ? saveErrorMessage(err.code)
            : err instanceof NoMetaMaskError
              ? NO_METAMASK
              : connectErrorMessage(err);
        setFlow((f) => ({ ...f, phase: "idle", steps: IDLE_STEPS, message }));
      }
    },
    [flow.phase, setFlow, setSteps, ensureConnected, switchChainAsync, save, queryClient],
  );

  const adoptAccount = useCallback(async () => {
    const address = connection.address;
    if (!address || flow.adopting) return;
    setFlow((f) => ({ ...f, adopting: true, adoptMessage: null }));
    try {
      const result = await save(address);
      if (!result.ok) {
        setFlow((f) => ({ ...f, adopting: false, adoptMessage: saveErrorMessage(result.error) }));
        return;
      }
      await queryClient.fetchQuery(balanceQuery(result.address)).catch(() => undefined);
      setFlow((f) => ({ ...f, adopting: false, adoptMessage: null }));
    } catch {
      setFlow((f) => ({ ...f, adopting: false, adoptMessage: saveErrorMessage("failed") }));
    }
  }, [connection.address, flow.adopting, setFlow, save, queryClient]);

  const checkInMetaMask = useCallback(async () => {
    if (flow.checking) return;
    setFlow((f) => ({ ...f, checking: true, checkMessage: null }));
    try {
      await ensureConnected();
      setFlow((f) => ({ ...f, checking: false }));
    } catch (err) {
      const checkMessage = err instanceof NoMetaMaskError ? NO_METAMASK : connectErrorMessage(err);
      setFlow((f) => ({ ...f, checking: false, checkMessage }));
    }
  }, [flow.checking, setFlow, ensureConnected]);

  return {
    view,
    steps: flow.steps,
    message: flow.message,
    adopting: flow.adopting,
    adoptMessage: flow.adoptMessage,
    checking: flow.checking,
    checkMessage: flow.checkMessage,
    metamaskAway: connection.status === "disconnected",
    connect: () => void run(false),
    switchNetwork: () => void run(true),
    adoptAccount: () => void adoptAccount(),
    checkInMetaMask: () => void checkInMetaMask(),
  };
}
