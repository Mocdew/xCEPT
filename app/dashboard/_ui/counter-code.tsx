"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import type { ChargeCreated } from "@/app/api/charges/route";
import { formatNairaKobo, formatNairaWhole, shortHex } from "@/lib/format";
import { isPayErrorCode } from "@/lib/pay-errors";

import { Keypad } from "../../ui/keypad";
import { QrCode } from "./qr";

/** Which code the counter shows: the pay page (any phone camera), or the shop's wallet address (any wallet app). */
export type CounterCodeMode = "page" | "wallet";
/** Who sets the amount: the shop (a charge with its own reference), or the customer (the open QR). */
export type CounterTab = "amount" | "open";

/** A fixed state for the dev preview: no request is made. */
export type CounterPreview = {
  tab?: CounterTab;
  amount?: string;
  charge?: ChargeCreated;
  mode?: CounterCodeMode;
  error?: string;
};

const MAX_DIGITS = 5;

/** "0x0293 A30d 9d0A …": the address in groups of four, easier to check by eye across a counter. */
export function groupAddress(address: string): string {
  const body = address.replace(/^0x/, "");
  return ["0x", ...(body.match(/.{1,4}/g) ?? [])].join(" ").replace("0x ", "0x");
}

/** "2350.000137" → "2,350.000137". */
function groupExact(exact: string): string {
  const [whole, rest] = exact.split(".");
  return `${new Intl.NumberFormat("en-US").format(Number(whole))}${rest ? `.${rest}` : ""}`;
}

/** "14:32" until the charge expires, or null once it has. */
function timeLeft(expiresAt: string, now: number): string | null {
  const ms = Date.parse(expiresAt) - now;
  if (!(ms > 0)) return null;
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * The counter's checkout. The shop's name, then either:
 *
 * - **Set amount** (the default): type the amount on the keypad, then **Show QR**.
 *   That makes a charge (POST /api/charges) with its own reference ("No. X7K2")
 *   and shows its QR code: the pay page with the amount locked, or (switched)
 *   the shop's wallet address with the exact test cNGN to send, whose tail
 *   below one kobo ties the transfer to this charge. When that charge's
 *   payment lands, the counter goes back to the keypad.
 * - **Customer decides**: the open QR code, as before (pay page, or wallet address).
 *
 * Stays mounted (hidden) while a payment shows over it, so a charge and the
 * typed amount survive another payment landing.
 */
export function CounterCode({
  merchantId,
  merchantName,
  payUrl,
  walletAddress,
  hidden = false,
  paidReference = null,
  initialMode = "page",
  preview,
}: {
  merchantId: string;
  merchantName: string;
  payUrl: string;
  walletAddress: string;
  hidden?: boolean;
  /** The reference of the payment showing over the counter, if it paid one. */
  paidReference?: string | null;
  initialMode?: CounterCodeMode;
  preview?: CounterPreview;
}) {
  const [tab, setTab] = useState<CounterTab>(preview?.tab ?? "amount");
  const [mode, setMode] = useState<CounterCodeMode>(preview?.mode ?? initialMode);
  const [amount, setAmount] = useState(preview?.amount ?? "");
  const [charge, setCharge] = useState<ChargeCreated | null>(preview?.charge ?? null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(preview?.error ?? "");
  const [pressed, setPressed] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // The countdown, while a charge shows.
  useEffect(() => {
    if (!charge) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [charge]);

  // This charge's payment landed: back to the keypad for the next customer.
  // (Adjusting state while rendering, as React suggests, rather than in an effect.)
  const [seenPaid, setSeenPaid] = useState(paidReference);
  if (paidReference !== seenPaid) {
    setSeenPaid(paidReference);
    if (paidReference && charge && paidReference === charge.reference) {
      setCharge(null);
      setAmount("");
      setMode("page");
    }
  }

  function press(k: string) {
    setError("");
    setAmount((a) => {
      if (k === "del") return a.slice(0, -1);
      if (a.length >= MAX_DIGITS || (a === "" && k === "0")) return a;
      return a + k;
    });
  }

  async function showCode(forAmount = amount) {
    if (!forAmount || creating || preview) return;
    setCreating(true);
    setError("");
    try {
      const res = await fetch("/api/charges", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ merchantId, amount: forAmount }),
        cache: "no-store",
      });
      const json = (await res.json().catch(() => null)) as (ChargeCreated & { code?: unknown }) | null;
      if (res.ok && json?.id) {
        setNow(Date.now());
        setCharge(json);
        setMode("page");
        return;
      }
      const code = isPayErrorCode(json?.code) ? json.code : null;
      setError(
        code === "TOO_MANY_CHARGES"
          ? "Twenty codes are waiting to be paid. Wait for some to be paid or run out (15 minutes), then try again."
          : code === "NO_WALLET"
            ? "Connect your wallet on the Payments tab first."
            : "Couldn't make the code just now. Try again.",
      );
    } catch {
      setError("Couldn't reach xCEPT. Check the connection, then try again.");
    } finally {
      setCreating(false);
    }
  }

  function newAmount() {
    setCharge(null);
    setAmount("");
    setMode("page");
    setError("");
  }

  // Typing on the till's keyboard: digits, Backspace, Enter to show the code.
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    onKey.current = (e: KeyboardEvent) => {
      if (hidden || charge || tab !== "amount" || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      const target = e.target instanceof Element ? e.target : document.body;
      if (target.closest("input, textarea, select, [contenteditable='true']")) return;
      let k: string | null = null;
      if (/^[0-9]$/.test(e.key)) k = e.key;
      else if (e.key === "Backspace" || e.key === "Delete") k = "del";
      if (k) {
        e.preventDefault();
        press(k);
        setPressed(k);
        setTimeout(() => setPressed(null), 120);
      } else if (e.key === "Enter" && !target.closest("button, a")) {
        e.preventDefault();
        void showCode();
      }
    };
  });
  useEffect(() => {
    const handler = (e: KeyboardEvent) => onKey.current(e);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const modes = (
    <div className="counter__modes" role="group" aria-label="Which code">
      <button className="chip" type="button" aria-pressed={mode === "page"} onClick={() => setMode("page")}>
        Pay page
      </button>
      <button className="chip" type="button" aria-pressed={mode === "wallet"} onClick={() => setMode("wallet")}>
        Any wallet app
      </button>
    </div>
  );

  let body: ReactNode;
  if (charge) {
    const left = timeLeft(charge.expiresAt, now);
    const chargeUrl = `${payUrl}?c=${encodeURIComponent(charge.id)}`;
    body = (
      <>
        <p className="counter__amount">{formatNairaKobo(charge.amountKobo)}</p>
        <p className="counter__ref">
          No. <span className="mono">{charge.reference}</span>
        </p>
        {left ? (
          <>
            {modes}
            <div className="counter__code" data-mode={mode}>
              {mode === "wallet" ? (
                <QrCode value={walletAddress} label={`QR code of ${merchantName}'s wallet address`} />
              ) : (
                <QrCode value={chargeUrl} label={`QR code to pay ${formatNairaKobo(charge.amountKobo)} to ${merchantName}`} />
              )}
            </div>
            {mode === "wallet" ? (
              <>
                <p className="counter__exact">
                  Send exactly <strong className="mono">{groupExact(charge.exactAmount)}</strong> test cNGN
                </p>
                <p className="counter__address">{groupAddress(walletAddress)}</p>
                {/* The countdown ticks on the client; the server's first render is a second or two off. */}
                <p className="proof" suppressHydrationWarning>
                  The last digits tie it to No. {charge.reference} · BNB Smart Chain Testnet · expires in {left}
                </p>
              </>
            ) : (
              <p className="proof" suppressHydrationWarning>
                Scan to pay with your phone camera · expires in {left}
              </p>
            )}
            <div className="counter__actions">
              <button className="btn btn--ghost btn--sm" type="button" onClick={newAmount}>
                New amount
              </button>
            </div>
          </>
        ) : (
          <div className="counter__expired">
            <p className="counter__locktitle">This code expired</p>
            <p>
              Codes last 15 minutes. If the customer already paid, it still lands here. Show it again for a new
              code with the same amount.
            </p>
            <div className="counter__actions">
              <button
                className="btn btn--primary btn--sm"
                type="button"
                onClick={() => void showCode(String(charge.amountKobo / 100))}
                aria-busy={creating}
                disabled={creating}
              >
                Show it again
              </button>
              <button className="btn btn--ghost btn--sm" type="button" onClick={newAmount}>
                New amount
              </button>
            </div>
          </div>
        )}
        {error ? (
          <p className="counter__error" role="alert">
            {error}
          </p>
        ) : null}
      </>
    );
  } else if (tab === "amount") {
    body = (
      <>
        <p className="counter__ask">Type the amount, then show the customer the code</p>
        <p className="counter__figure" data-empty={!amount} aria-live="polite" aria-atomic="true">
          {formatNairaWhole(Number(amount || 0))}
        </p>
        <div className="counter__keypad">
          <Keypad label="Amount keypad" onPress={press} pressed={pressed} />
        </div>
        <button
          className="btn btn--primary btn--lg counter__show"
          type="button"
          disabled={!amount || creating}
          aria-busy={creating}
          onClick={() => void showCode()}
        >
          Show QR
          <span className="btn__spinner" aria-hidden="true" />
        </button>
        {error ? (
          <p className="counter__error" role="alert">
            {error}
          </p>
        ) : null}
      </>
    );
  } else {
    body = (
      <>
        <p className="counter__ask">
          {mode === "wallet" ? "Scan with your wallet app to send test cNGN" : "Scan to pay with your phone camera"}
        </p>
        {modes}
        <div className="counter__code" data-mode={mode}>
          {mode === "wallet" ? (
            <QrCode value={walletAddress} label={`QR code of ${merchantName}'s wallet address`} />
          ) : (
            <QrCode value={payUrl} label={`QR code for ${merchantName}'s pay page`} />
          )}
        </div>
        {mode === "wallet" ? (
          <>
            <p className="counter__address">{groupAddress(walletAddress)}</p>
            <p className="proof">Test cNGN on BNB Smart Chain Testnet only · other tokens aren&apos;t counted</p>
          </>
        ) : (
          <p className="proof">pays test cNGN to {shortHex(walletAddress)} · BNB Smart Chain Testnet</p>
        )}
      </>
    );
  }

  return (
    <div className="counter__idle" hidden={hidden}>
      <h1 className="counter__name">{merchantName}</h1>
      {!charge && (
        <div className="counter__tabs" role="group" aria-label="Who sets the amount">
          <button className="chip" type="button" aria-pressed={tab === "amount"} onClick={() => setTab("amount")}>
            Set amount
          </button>
          <button className="chip" type="button" aria-pressed={tab === "open"} onClick={() => setTab("open")}>
            Customer decides
          </button>
        </div>
      )}
      {body}
    </div>
  );
}
