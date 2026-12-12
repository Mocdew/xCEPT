"use client";

import { useEffect, useState, type ReactNode, type Ref } from "react";

import { formatAge, shortHex } from "@/lib/format";
import type { FlowMessage } from "@/lib/wallet-errors";

/** A wallet in the chooser: what the browser's wallet announced about itself. */
export type WalletChoice = { uid: string; name: string; icon?: string };
import type { BalanceState, ConnectSteps, StepStatus } from "@/lib/wallet-view";

import { CheckIcon, InfoIcon, WalletIcon } from "../../ui/icons";

export type BalanceReading =
  | { status: "loading" }
  | { status: "error" }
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
  choices,
  onChoose,
  onCancelChoice,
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
  /** Several wallets in this browser: list them instead of the Connect button. */
  choices?: readonly WalletChoice[] | null;
  onChoose?: (uid: string) => void;
  onCancelChoice?: () => void;
  /** Where the live feed checks the merchant can see a payment land. */
  targetRef?: Ref<HTMLDivElement>;
  /** Notes under the figure: the account-mismatch warning, the wallet check. */
  children?: ReactNode;
}) {
  return (
    <div className="balance" data-wallet={state} ref={targetRef}>
      <p className="balance__label">Test cNGN balance</p>

      {state === "disconnected" && (
        <div className="balance__state">
          <p className="balance__prompt">
            Connect your wallet to see your balance and start taking payments.
          </p>
          {choices && choices.length > 0 ? (
            <WalletChoices choices={choices} onChoose={(uid) => onChoose?.(uid)} onCancel={onCancelChoice} />
          ) : (
            <div className="balance__actions">
              <button className="btn btn--primary btn--md" type="button" onClick={() => onConnect?.()} disabled={busy}>
                <WalletIcon />
                Connect wallet
              </button>
            </div>
          )}
          <FlowNote message={message} fallback="Connecting costs nothing. xCEPT only reads your balance." />
        </div>
      )}

      {state === "wrongnet" && (
        <div className="balance__state">
          <p className="balance__prompt">
            <strong>Your wallet is on {wrongNetwork}.</strong> Your test cNGN lives on BNB Smart Chain
            Testnet, so switch networks to see it.
          </p>
          <div className="balance__actions">
            <button className="btn btn--primary btn--md" type="button" onClick={() => onSwitch?.()} disabled={busy}>
              Switch to BSC Testnet
            </button>
          </div>
          <FlowNote
            message={message}
            fallback={
              <>
                Approve the switch in your wallet&apos;s pop-up. BSC Testnet is chain <code>97</code>.
              </>
            }
          />
        </div>
      )}

      {state === "connecting" && (
        <div className="balance__state">
          <ol className="steps" aria-live="polite">
            <Step status={steps.add}>Connect your wallet</Step>
            <Step status={steps.switch}>Switch it to BNB Smart Chain Testnet</Step>
            <Step status={steps.read}>Read your test cNGN balance</Step>
          </ol>
          {steps.read === "active" && <span className="skel skel--figure" aria-hidden="true" />}
          <p className="helper">Approve the pop-ups in your wallet.</p>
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
              Couldn&apos;t read your balance from BSC Testnet just now. Trying again every few seconds.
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
export function FlowNote({ message, fallback }: { message: FlowMessage | null; fallback: ReactNode }) {
  if (!message) return <p className="helper">{fallback}</p>;
  return (
    <p className={message.tone === "error" ? "helper helper--error" : "helper"} role="status">
      {message.text}
      {message.installLink && (
        <>
          {" "}
          <a href="https://rabby.io/" target="_blank" rel="noopener noreferrer">
            Get Rabby<span className="sr-only"> (opens in a new tab)</span>
          </a>
        </>
      )}
    </p>
  );
}

/**
 * More than one wallet in this browser: one button each, Rabby first, and a
 * way back. Used by the sign-in screen and the balance block.
 */
export function WalletChoices({
  choices,
  onChoose,
  onCancel,
}: {
  choices: readonly WalletChoice[];
  onChoose: (uid: string) => void;
  onCancel?: () => void;
}) {
  return (
    <div className="wallet-choices">
      <p className="wallet-choices__title" id="wallet-choices-title">
        Which wallet?
      </p>
      <div className="wallet-list" role="group" aria-labelledby="wallet-choices-title">
        {choices.map((w) => (
          <button
            key={w.uid}
            className="btn btn--ghost btn--block btn--md wallet-list__item"
            type="button"
            onClick={() => onChoose(w.uid)}
          >
            {w.icon ? (
              // eslint-disable-next-line @next/next/no-img-element -- a wallet's own data: URI icon
              <img className="wallet-list__icon" src={w.icon} alt="" width={24} height={24} />
            ) : (
              <WalletIcon />
            )}
            {w.name}
          </button>
        ))}
      </div>
      {onCancel && (
        <button className="linkbtn" type="button" onClick={onCancel}>
          Cancel
        </button>
      )}
    </div>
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
 * The calm note when the wallet's active account isn't the saved one. Payments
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
        <p className="notice__title">Your wallet is on a different account</p>
        <p className="notice__text">
          Your wallet shows <code>{shortHex(metamaskAddress)}</code>. Payments still land in{" "}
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
 * Under the figure when the wallet isn't connected in this browser: where the
 * money lands, and a way to check it against the wallet (connect only, no save).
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
        {busy ? "Waiting for your wallet…" : "Check it in your wallet"}
      </button>
    </p>
  );
}
