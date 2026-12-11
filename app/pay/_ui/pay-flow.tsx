"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { formatNairaWhole, shortHex, formatInteger } from "@/lib/format";
import { isPayErrorCode, NDJSON, type PayErrorCode, type PayEvent } from "@/lib/pay-errors";

import { DeleteIcon, ExternalIcon, InfoIcon } from "../../ui/icons";
import { CustomerBar, NoticeScreen } from "./frame";

/**
 * The customer's flow on /pay/{merchantId}: amount → demo PIN → sending →
 * the receipt at /r/{paymentId}. Ported from the clickable concept: same
 * copy, keypad, chips, states and motion.
 *
 * The PIN lives in component state only while it is typed. It goes into the
 * request body once and is cleared the moment the request is built; it is
 * never written to storage, the URL or a log.
 */

export type PayMerchant = { id: string; name: string; area: string | null };

type Screen = "pay" | "pin" | "sending" | "empty" | "fail" | "gone";
type StepStatus = "pending" | "active" | "done";
/** Why a payment stopped, as the fail screen tells it. */
type FailKind = PayErrorCode | "NETWORK";

/** A fixed state for the dev preview; no request is ever made in preview mode. */
export type PayPreview = {
  screen: Screen;
  amount?: string;
  pinError?: boolean;
  steps?: [StepStatus, StepStatus, StepStatus];
  proof?: string;
  fail?: { kind: FailKind; hash?: string; explorer?: string };
  gone?: "UNKNOWN_MERCHANT" | "NO_WALLET";
};

const PIN_LENGTH = 4;
const MAX_DIGITS = 5;
const CHIPS = ["100", "200", "500"];
/** The concept's beats: the PIN shows complete for a moment, the proof for a moment. */
const PIN_SETTLE_MS = 180;
const RECEIPT_DELAY_MS = 900;
const STEP_LABELS = [
  "Demo PIN checked",
  "Sending test cNGN from the demo wallet",
  "Confirmed on BNB Smart Chain Testnet",
] as const;

/** A UUID v4 from getRandomValues: randomUUID needs https, and phones on a LAN may not have it. */
function newKey(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const ngn = (whole: string) =>
  `₦${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2 }).format(Number(whole || 0))}`;

export function PayFlow({
  merchant,
  cap,
  demoPin,
  preview,
}: {
  merchant: PayMerchant;
  /** MAX_AMOUNT_NAIRA in whole naira, e.g. 500. The server checks it again. */
  cap: number;
  /** The demo PIN, printed on the PIN screen by design. */
  demoPin: string;
  preview?: PayPreview;
}) {
  const router = useRouter();
  const [screen, setScreen] = useState<Screen>(preview?.screen ?? "pay");
  const [amount, setAmount] = useState(preview?.amount ?? "");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [pinError, setPinError] = useState(preview?.pinError ?? false);
  const [shakes, setShakes] = useState(0);
  const [steps, setSteps] = useState<[StepStatus, StepStatus, StepStatus]>(
    preview?.steps ?? ["done", "active", "pending"],
  );
  const [proof, setProof] = useState(preview?.proof ?? "");
  const [fail, setFail] = useState<{ kind: FailKind; hash?: string; explorer?: string }>(
    preview?.fail ?? { kind: "NETWORK" },
  );
  const [gone, setGone] = useState<"UNKNOWN_MERCHANT" | "NO_WALLET">(preview?.gone ?? "UNKNOWN_MERCHANT");
  const [announcement, setAnnouncement] = useState("");
  const [pressed, setPressed] = useState<string | null>(null);

  /** One key per payment attempt; kept for a retry that must not pay twice. */
  const key = useRef<string | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const firstRender = useRef(true);
  const root = useRef<HTMLDivElement>(null);

  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  }, []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // Each new screen takes focus on its title, as the concept does.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    root.current?.querySelector<HTMLElement>(".cscreen__title")?.focus({ preventScroll: true });
    root.current?.closest(".capp")?.scrollTo?.({ top: 0 });
  }, [screen]);

  const value = Number(amount || 0);
  const over = value > cap;
  const canContinue = value > 0 && !over;

  // ---------- Amount ----------
  function pressAmount(k: string) {
    setAmount((a) => {
      if (k === "del") return a.slice(0, -1);
      if (a.length >= MAX_DIGITS || (a === "" && k === "0")) return a;
      return a + k;
    });
  }

  function toPin() {
    if (!canContinue) return;
    key.current = newKey(); // a new attempt
    setPin("");
    setPinError(false);
    setScreen("pin");
  }

  function backToAmount() {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    key.current = null;
    setPin("");
    setPinError(false);
    setBusy(false);
    setScreen("pay");
  }

  // ---------- PIN ----------
  function pressPin(k: string) {
    if (busy) return;
    setPinError(false);
    if (k === "del") {
      setPin((p) => p.slice(0, -1));
      return;
    }
    if (pin.length >= PIN_LENGTH) return;
    const next = pin + k;
    setPin(next);
    if (next.length === PIN_LENGTH) {
      setBusy(true);
      later(() => void submit(next), PIN_SETTLE_MS);
    }
  }

  async function submit(typed: string) {
    if (preview) return;
    key.current ??= newKey();
    const body = JSON.stringify({ merchantId: merchant.id, amount, pin: typed, idempotencyKey: key.current });
    setPin(""); // the PIN is gone from state; only this request carries it

    let res: Response;
    try {
      res = await fetch("/api/pay", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: NDJSON },
        body,
        cache: "no-store",
      });
    } catch {
      return stop("NETWORK");
    }

    if (!(res.headers.get("content-type") ?? "").includes(NDJSON)) {
      // A plain answer: an early refusal, or a repeat of a payment we already know.
      const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (res.ok && typeof json?.paymentId === "string") return land(json.paymentId);
      const code = isPayErrorCode(json?.code) ? json.code : "NETWORK";
      return stop(code, json);
    }

    // The stream: accepted, sent, then confirmed or error.
    let finished = false;
    try {
      const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value: chunk, done } = await reader.read();
        if (done) break;
        buffer += chunk;
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line) continue;
          const event = JSON.parse(line) as PayEvent;
          if (event.type === "accepted") {
            setBusy(false);
            setSteps(["done", "active", "pending"]);
            setProof("");
            setScreen("sending");
          } else if (event.type === "sent") {
            setSteps(["done", "done", "active"]);
          } else if (event.type === "confirmed") {
            finished = true;
            setSteps(["done", "done", "done"]);
            const block = event.blockNumber ? ` · block ${formatInteger(BigInt(event.blockNumber))}` : "";
            setProof(`${shortHex(event.hash)}${block}${event.confirmedIn ? ` · ${event.confirmedIn}` : ""}`);
            setAnnouncement("Confirmed on BNB Smart Chain Testnet.");
            later(() => land(event.paymentId), RECEIPT_DELAY_MS);
          } else if (event.type === "error") {
            finished = true;
            stop(event.code, event);
          }
        }
      }
    } catch {
      // fall through: the stream broke
    }
    if (!finished) stop("NETWORK");
  }

  function land(paymentId: string) {
    key.current = null;
    router.push(`/r/${paymentId}`);
  }

  function stop(code: FailKind, detail?: Record<string, unknown> | null) {
    setBusy(false);
    setPin("");
    const hash = typeof detail?.hash === "string" ? detail.hash : undefined;
    const explorer = typeof detail?.explorer === "string" ? detail.explorer : undefined;
    switch (code) {
      case "WRONG_PIN":
        setPinError(true);
        setShakes((n) => n + 1);
        setScreen("pin");
        setAnnouncement(`That's not the demo PIN. Use ${demoPin.split("").join(" ")}.`);
        return;
      case "OVER_CAP":
        key.current = null;
        setScreen("pay");
        return;
      case "DEMO_WALLET_EMPTY":
        key.current = null;
        setScreen("empty");
        return;
      case "UNKNOWN_MERCHANT":
      case "NO_WALLET":
        setGone(code);
        setScreen("gone");
        return;
      default:
        setFail({ kind: code, hash, explorer });
        setScreen("fail");
    }
  }

  // ---------- Keyboard (as in the concept) ----------
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {});
  onKey.current = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
    const target = e.target instanceof Element ? e.target : document.body;
    if (target.closest("input, textarea, select, [contenteditable='true']")) return;
    if (screen !== "pay" && screen !== "pin") return;
    let k: string | null = null;
    if (/^[0-9]$/.test(e.key)) k = e.key;
    else if (e.key === "Backspace" || e.key === "Delete") k = "del";
    if (k) {
      e.preventDefault();
      if (screen === "pay") pressAmount(k);
      else pressPin(k);
      setPressed(k);
      later(() => setPressed(null), 120);
      return;
    }
    if (e.key === "Enter" && screen === "pay" && !target.closest("button, a")) {
      e.preventDefault();
      toPin();
    } else if (e.key === "Escape" && screen === "pin") {
      backToAmount();
    }
  };
  useEffect(() => {
    const handler = (e: KeyboardEvent) => onKey.current(e);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const initials = merchant.name
    .split(/\s+/)
    .filter((w) => /[A-Za-z0-9]/.test(w[0] ?? ""))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

  return (
    <div className="cflow" ref={root}>
      {screen === "pay" && (
        <div className="cscreen pay">
          <CustomerBar />
          <div className="payee">
            <span className="payee__avatar" aria-hidden="true">
              {initials || "₦"}
            </span>
            <div className="payee__text">
              <h1 className="payee__name cscreen__title" tabIndex={-1}>
                <span className="sr-only">Pay </span>
                {merchant.name}
              </h1>
              {merchant.area ? <p className="payee__sub">{merchant.area}</p> : null}
            </div>
          </div>
          <div className="amount" data-error={over}>
            <p className="amount__figure" id="amount-figure" data-empty={!amount} aria-live="polite" aria-atomic="true">
              {formatNairaWhole(value)}
            </p>
            <p className="amount__help" id="amount-help" aria-live="polite">
              {over
                ? `The demo caps each payment at ${formatNairaWhole(cap)}.`
                : `Up to ${formatNairaWhole(cap)} in this demo`}
            </p>
          </div>
          <div className="chips" role="group" aria-label="Quick amounts">
            {CHIPS.filter((c) => Number(c) <= cap).map((c) => (
              <button
                key={c}
                className="chip"
                type="button"
                aria-pressed={amount === c}
                onClick={() => setAmount(c)}
              >
                {formatNairaWhole(Number(c))}
              </button>
            ))}
          </div>
          <Keypad label="Amount keypad" onPress={pressAmount} pressed={pressed} />
          <div className="cfoot">
            <p className="cfoot__note">Paid in test cNGN on BNB Smart Chain Testnet</p>
            <button
              className="btn btn--primary btn--block btn--lg"
              type="button"
              disabled={!canContinue}
              onClick={toPin}
              aria-describedby="amount-figure amount-help"
            >
              Continue
            </button>
          </div>
        </div>
      )}

      {screen === "pin" && (
        <div className="cscreen pin">
          <CustomerBar onBack={backToAmount} backLabel="Back to the amount" />
          <div className="pin__head">
            <h1 className="cscreen__title" tabIndex={-1}>
              Enter the demo PIN
            </h1>
            <p className="pin__summary">
              <strong>{ngn(amount)}</strong> to {merchant.name}
            </p>
          </div>
          <div className="pin__dots" data-error={pinError} key={shakes} aria-hidden="true">
            {Array.from({ length: PIN_LENGTH }, (_, i) => (
              <span key={i} className={busy || i < pin.length ? "is-filled" : undefined} />
            ))}
          </div>
          <p className="pin__status" role="status">
            {pinError ? `That's not the demo PIN. Use ${demoPin.split("").join(" ")}.` : ""}
          </p>
          <p className="sr-only" aria-live="polite" aria-atomic="true">
            {busy ? "Checking the PIN." : pin.length > 0 ? `${pin.length} of ${PIN_LENGTH} digits entered.` : ""}
          </p>
          <div className="pin__demo">
            <InfoIcon />
            <div>
              <p className="pin__demo-label">
                Demo PIN <span className="pin__demo-code">{demoPin.split("").join(" ")}</span>
              </p>
              <p className="pin__demo-text">This is a demo. Never type your real bank PIN here.</p>
            </div>
          </div>
          <Keypad label="PIN keypad" onPress={pressPin} pressed={pressed} disabled={busy} />
        </div>
      )}

      {screen === "sending" && (
        <div className="cscreen sending">
          <div className="sending__head">
            <h1 className="cscreen__title" tabIndex={-1}>
              Sending {ngn(amount)}
            </h1>
            <p className="sending__to">to {merchant.name}</p>
          </div>
          <ol className="steps steps--send" aria-live="polite">
            {STEP_LABELS.map((label, i) => (
              <li key={label} data-status={steps[i]}>
                <span className="steps__icon">
                  <svg className="ic" viewBox="0 0 20 20" aria-hidden="true">
                    <path d="m4.75 10.5 3.25 3.25 7.25-7.5" />
                  </svg>
                </span>
                <span>
                  {label}
                  {i === 2 && proof ? (
                    <span className="proof steps__proof rise" key={proof}>
                      {proof}
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {screen === "empty" && (
        <NoticeScreen
          icon="alert"
          title="Demo wallet empty, try again later"
          actions={
            <button className="btn btn--ghost btn--md" type="button" onClick={backToAmount}>
              Back to the amount
            </button>
          }
        >
          <p>
            Nothing was sent, and your PIN wasn&apos;t stored. The demo wallet is topped up from the cNGN faucet
            between demos.
          </p>
        </NoticeScreen>
      )}

      {screen === "fail" && <FailScreen fail={fail} onAmount={backToAmount} onRetry={() => setScreen("pin")} />}

      {screen === "gone" && <GoneScreen kind={gone} name={merchant.name} />}

      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}

function Keypad({
  label,
  onPress,
  pressed,
  disabled,
}: {
  label: string;
  onPress: (k: string) => void;
  pressed: string | null;
  disabled?: boolean;
}) {
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];
  const cls = (k: string) => (pressed === k ? "key is-press" : "key");
  return (
    <div className="keypad" role="group" aria-label={label} aria-disabled={disabled || undefined}>
      {keys.map((k) => (
        <button key={k} className={cls(k)} type="button" onClick={() => onPress(k)} disabled={disabled}>
          {k}
        </button>
      ))}
      <span className="key key--blank" aria-hidden="true" />
      <button className={cls("0")} type="button" onClick={() => onPress("0")} disabled={disabled}>
        0
      </button>
      <button
        className={`${cls("del")} key--icon`}
        type="button"
        onClick={() => onPress("del")}
        aria-label="Delete last digit"
        disabled={disabled}
      >
        <DeleteIcon />
      </button>
    </div>
  );
}

/** What went wrong, in the concept's voice. Says plainly whether anything was sent. */
function FailScreen({
  fail,
  onAmount,
  onRetry,
}: {
  fail: { kind: FailKind; hash?: string; explorer?: string };
  onAmount: () => void;
  onRetry: () => void;
}) {
  const back = (
    <button className="btn btn--ghost btn--md" type="button" onClick={onAmount}>
      Back to the amount
    </button>
  );
  // "Check again" re-sends the same payment key, so it can only ever find or
  // finish this payment, never pay twice. It asks for the PIN again.
  const retry = (
    <button className="btn btn--ghost btn--md" type="button" onClick={onRetry}>
      Check again
    </button>
  );
  const scan = fail.explorer ? (
    <a className="btn btn--ghost btn--md" href={fail.explorer} target="_blank" rel="noopener noreferrer">
      <span>View on BscScan</span>
      <ExternalIcon />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  ) : null;

  // Sent, but no confirmation (yet): never say "nothing was sent" here.
  if (fail.kind === "NOT_CONFIRMED" || (fail.hash && fail.kind !== "TX_FAILED")) {
    return (
      <NoticeScreen icon="alert" title="Sent, not confirmed yet" actions={<>{retry}{scan}</>}>
        <p>
          The demo wallet sent it, but BNB Smart Chain Testnet hasn&apos;t confirmed it yet. Check again in a moment;
          it won&apos;t be paid twice.
        </p>
        {fail.hash ? <p className="proof">{shortHex(fail.hash)}</p> : null}
      </NoticeScreen>
    );
  }
  if (fail.kind === "NETWORK" || fail.kind === "IN_PROGRESS" || fail.kind === "DB_UNAVAILABLE") {
    return (
      <NoticeScreen
        icon="alert"
        title={fail.kind === "IN_PROGRESS" ? "Still going through" : "Lost the connection"}
        actions={<>{retry}{back}</>}
      >
        <p>
          We didn&apos;t hear how this payment ended. Check again to find out; it won&apos;t be paid twice.
        </p>
      </NoticeScreen>
    );
  }
  if (fail.kind === "RATE_LIMITED") {
    return (
      <NoticeScreen icon="alert" title="Too many payments from this phone" actions={back}>
        <p>Nothing was sent, and your PIN wasn&apos;t stored. Wait a minute, then try again.</p>
      </NoticeScreen>
    );
  }
  if (fail.kind === "CHAIN_UNAVAILABLE") {
    return (
      <NoticeScreen icon="alert" title="BNB Smart Chain Testnet isn't answering" actions={back}>
        <p>Nothing was sent, and your PIN wasn&apos;t stored. The test network is slow right now; try again in a moment.</p>
      </NoticeScreen>
    );
  }
  if (fail.kind === "BUSY") {
    return (
      <NoticeScreen icon="alert" title="The demo wallet is busy" actions={back}>
        <p>Another payment was sending. Nothing was sent, and your PIN wasn&apos;t stored. Try again in a moment.</p>
      </NoticeScreen>
    );
  }
  return (
    <NoticeScreen icon="alert" title="Payment not sent" actions={<>{back}{scan}</>}>
      <p>Nothing was sent, and your PIN wasn&apos;t stored. Try again in a moment.</p>
    </NoticeScreen>
  );
}

function GoneScreen({ kind, name }: { kind: "UNKNOWN_MERCHANT" | "NO_WALLET"; name: string }) {
  if (kind === "NO_WALLET") return <NoWalletScreen name={name} />;
  return <UnknownMerchantScreen />;
}

export function UnknownMerchantScreen() {
  return (
    <NoticeScreen icon="scan" tone="quiet" title="We couldn't find this shop">
      <p>This pay link doesn&apos;t match a shop on xCEPT. Ask the shop to show their QR code again, and scan that.</p>
    </NoticeScreen>
  );
}

export function NoWalletScreen({ name }: { name: string }) {
  return (
    <NoticeScreen icon="wallet" tone="quiet" title={`${name} can't take payments yet`}>
      <p>The shop hasn&apos;t connected its wallet. Nothing was sent; ask them to connect MetaMask and try again.</p>
    </NoticeScreen>
  );
}
