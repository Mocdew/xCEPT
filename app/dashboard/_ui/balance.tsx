"use client";

import { useEffect, useState, type ReactNode, type Ref } from "react";

import { formatAge, shortHex } from "@/lib/format";
import type { FlowMessage } from "@/lib/wallet-errors";
import type { BalanceState, ConnectSteps, StepStatus } from "@/lib/wallet-view";

import { CheckIcon, InfoIcon, WalletIcon } from "../../ui/icons";

export type BalanceReading =
  | { status: "loading" }
  | { status: "error"; signedOut?: boolean }
  | { status: "ok"; figure: string; block: string; readAt: number };

/**
 * The balance block under the merchant's name: the prompt to connect, the
 * wrong-network prompt, the connect steps, or the display figure with its
 * on-chain proof line.
 */
export function BalanceView({
  state,
  steps,
  message,
  wrongNetwork,
  reading,
  busy = false,
  onConnect,
  onSwitch,
  targetRef,
  children,
}: {
  state: BalanceState;
  steps: ConnectSteps;
  message: FlowMessage | null;
  wrongNetwork: string;
  reading: BalanceReading;
  busy?: boolean;
  onConnect?: () => void;
  onSwitch?: () => void;
  /** Where the live feed checks the merchant can see a payment land. */
  targetRef?: Ref<HTMLDivElement>;
  /** Notes under the figure: the account-mismatch warning, the MetaMask check. */
  children?: ReactNode;
}) {
  return (
    <div className="balance" data-wallet={state} ref={targetRef}>
      <p className="balance__label">Test cNGN balance</p>

      {state === "disconnected" && (
        <div className="balance__state">
          <p className="balance__prompt">
            Connect MetaMask to see your balance and start taking payments.
          </p>
          <div className="balance__actions">
            <button className="btn btn--primary btn--md" type="button" onClick={onConnect} disabled={busy}>
              <WalletIcon />
              Connect MetaMask
            </button>
          </div>
          <FlowNote message={message} fallback="Connecting costs nothing. xCEPT only reads your balance." />
        </div>
      )}

      {state === "wrongnet" && (
        <div className="balance__state">
          <p className="balance__prompt">
            <strong>MetaMask is on {wrongNetwork}.</strong> Your test cNGN lives on BNB Smart Chain
            Testnet, so switch networks to see it.
          </p>
          <div className="balance__actions">
            <button className="btn btn--primary btn--md" type="button" onClick={onSwitch} disabled={busy}>
              Switch to BSC Testnet
            </button>
          </div>
          <FlowNote
            message={message}
            fallback={
              <>
                Approve the switch in the MetaMask pop-up. BSC Testnet is chain <code>97</code>.
              </>
            }
          />
        </div>
      )}

      {state === "connecting" && (
        <div className="balance__state">
          <ol className="steps" aria-live="polite">
            <Step status={steps.add}>Add BNB Smart Chain Testnet to MetaMask</Step>
            <Step status={steps.switch}>Switch MetaMask to it</Step>
            <Step status={steps.read}>Read your test cNGN balance</Step>
          </ol>
          {steps.read === "active" && <span className="skel skel--figure" aria-hidden="true" />}
          <p className="helper">Approve both pop-ups in MetaMask.</p>
        </div>
      )}

      {state === "ready" && (
        <div className="balance__state">
          {reading.status === "ok" && (
            <>
              <p className="figure rise">{reading.figure}</p>
              <p className="proof rise rise--late">
                read on-chain · BSC Testnet block {reading.block} · <ReadAge since={reading.readAt} />
              </p>
            </>
          )}
          {reading.status === "loading" && (
            <span className="skel skel--figure" role="status" aria-label="Reading your balance" />
          )}
          {reading.status === "error" && (
            <p className="balance__prompt balance__prompt--quiet" role="status">
              {reading.signedOut ? (
                <>
                  You&apos;ve been signed out, so xCEPT can&apos;t read your balance.{" "}
                  <a href="/login">Sign in again</a>
                </>
              ) : (
                "Couldn't read your balance from BSC Testnet just now. Trying again every few seconds."
              )}
            </p>
          )}
          {children}
        </div>
      )}
    </div>
  );
}

function Step({ status, children }: { status: StepStatus; children: ReactNode }) {
  return (
    <li data-status={status}>
      <span className="steps__icon">
        <CheckIcon />
      </span>
      <span>
        {children}
        {status !== "pending" && <span className="sr-only">{status === "done" ? " (done)" : " (in progress)"}</span>}
      </span>
    </li>
  );
}

/** The helper line under an action, or what happened on the last try. */
function FlowNote({ message, fallback }: { message: FlowMessage | null; fallback: ReactNode }) {
  if (!message) return <p className="helper">{fallback}</p>;
  return (
    <p className={message.tone === "error" ? "helper helper--error" : "helper"} role="status">
      {message.text}
      {message.installLink && (
        <>
          {" "}
          <a href="https://metamask.io/download/" target="_blank" rel="noopener noreferrer">
            Get MetaMask<span className="sr-only"> (opens in a new tab)</span>
          </a>
        </>
      )}
    </p>
  );
}

/** "just now", then "3s ago", ticking each second. */
function ReadAge({ since }: { since: number }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return <span>{formatAge(now - since)}</span>;
}

/**
 * The calm note when MetaMask's active account isn't the saved one. Payments
 * keep going to the saved address until the merchant chooses otherwise.
 */
export function MismatchNotice({
  metamaskAddress,
  savedAddress,
  busy = false,
  message,
  onAdopt,
}: {
  metamaskAddress: string;
  savedAddress: string;
  busy?: boolean;
  message?: FlowMessage | null;
  onAdopt?: () => void;
}) {
  return (
    <div className="notice" role="status">
      <InfoIcon />
      <div className="notice__body">
        <p className="notice__title">MetaMask is on a different account</p>
        <p className="notice__text">
          MetaMask shows <code>{shortHex(metamaskAddress)}</code>. Payments still land in{" "}
          <code>{shortHex(savedAddress)}</code>.
        </p>
        {message && <p className={message.tone === "error" ? "helper helper--error" : "helper"}>{message.text}</p>}
        <button
          className="btn btn--ghost btn--sm notice__action"
          type="button"
          onClick={onAdopt}
          disabled={busy}
          aria-busy={busy || undefined}
        >
          <span className="btn__spinner btn__spinner--ink" aria-hidden="true" />
          <span className="btn__label">Use this account instead</span>
        </button>
      </div>
    </div>
  );
}

/**
 * Under the figure when MetaMask isn't connected in this browser: where the
 * money lands, and a way to check it against MetaMask (connect only, no save).
 */
export function SavedWalletNote({
  savedAddress,
  busy = false,
  message,
  onCheck,
}: {
  savedAddress: string;
  busy?: boolean;
  message?: FlowMessage | null;
  onCheck?: () => void;
}) {
  return (
    <p className={message?.tone === "error" ? "helper helper--error balance__note" : "helper balance__note"}>
      {message ? (
        <>{message.text} </>
      ) : (
        <>
          Payments land in <code>{shortHex(savedAddress)}</code>.{" "}
        </>
      )}
      <button className="linkbtn" type="button" onClick={onCheck} disabled={busy}>
        {busy ? "Waiting for MetaMask…" : "Check it in MetaMask"}
      </button>
    </p>
  );
}
