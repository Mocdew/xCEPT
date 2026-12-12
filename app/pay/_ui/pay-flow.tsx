"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { parseUnits, type Address, type Hash } from "viem";
import {
  useConfig,
  useConnect,
  useConnection,
  useConnectors,
  useSwitchChain,
  useWatchAsset,
  useWriteContract,
  type Connector,
} from "wagmi";
import { getBalance, readContract } from "wagmi/actions";

import { erc20Abi } from "@/lib/chain-abi";
import { formatInteger, formatNairaUnits, formatNairaWhole, shortHex } from "@/lib/format";
import { isPayErrorCode, NDJSON, type PayErrorCode, type PayEvent } from "@/lib/pay-errors";
import { BSC_TESTNET_ID } from "@/lib/wallet";
import { isUnknownChain, isUserRejection } from "@/lib/wallet-errors";
import { findWallets, walletLabel } from "@/lib/wallet-list";

import { FREE_HOST_NOTE, FreeHostNote } from "../../ui/free-host-note";
import { ExternalIcon, WalletIcon } from "../../ui/icons";
import { Keypad } from "../../ui/keypad";
import { CustomerBar, NoticeScreen } from "./frame";

/**
 * The customer's flow on /pay/{merchantId}: amount → pay → the receipt at
 * /r/{paymentId}. Two ways to pay:
 *
 * - From their own wallet: it sends one test cNGN `transfer` straight to the
 *   shop's wallet; xCEPT never holds the money or any key. The page reports
 *   the transaction hash to POST /api/pay/wallet, which checks it on-chain and
 *   records it, so it lands on the merchant's dashboard and gets a receipt.
 * - With naira (simulated): the customer "transfers" naira (nothing moves in
 *   this demo), and POST /api/pay has the demo's own wallet, standing in for
 *   an on-ramp partner, send the shop the test cNGN. Capped per payment.
 *
 * With a counter charge (`charge`, from a counter QR code's `?c=`), the shop
 * set the amount: it's locked, the reference ("No. X7K2") shows, and either
 * route sends the charge's exact units, so the payment is tied to it.
 */

export type PayMerchant = { id: string; name: string; area: string | null; walletAddress: Address };
export type PayToken = { address: Address; decimals: number };
/** A counter charge: the amount the shop set (whole naira), its reference, and the exact units to send. */
export type PayCharge = { id: string; reference: string; amount: string; units: string; expiresAt: string };

type Screen = "pay" | "choose" | "nowallet" | "naira" | "wallet" | "short" | "declined" | "fail" | "gone";
/** How this attempt pays: the customer's own wallet, or the naira route. */
type Route = "wallet" | "naira";
type StepStatus = "pending" | "active" | "done";
type Steps = [StepStatus, StepStatus, StepStatus];
/** Why a payment stopped, as the fail screen tells it. */
type FailKind = PayErrorCode | "NETWORK" | "WALLET_ERROR" | "UNKNOWN_CHAIN";
type Fail = { kind: FailKind; route?: Route; hash?: string; explorer?: string };
/** What the customer's wallet is short of: test cNGN to pay with, or tBNB for the network fee. */
type Short = { kind: "cngn"; have: string } | { kind: "gas" };
type WalletChoice = { uid: string; name: string; icon?: string };

/** A fixed state for the dev preview; no wallet or request is ever touched in preview mode. */
export type PayPreview = {
  screen: Screen;
  route?: Route;
  amount?: string;
  steps?: Steps;
  proof?: string;
  fail?: Fail;
  short?: Short;
  declined?: "connect" | "approve";
  wallets?: string[];
  gone?: "UNKNOWN_MERCHANT" | "NO_WALLET";
};

/** The naira route, when this server has it: the most one naira payment can be, in whole naira. */
export type PayNaira = { cap: string };

const MAX_DIGITS = 5;
const CHIPS = ["100", "200", "500"];
/** The proof shows for a moment before the receipt. */
const RECEIPT_DELAY_MS = 900;
const CNGN_FAUCET = "https://cngn.co/faucet";
const TBNB_FAUCET = "https://www.bnbchain.org/en/testnet-faucet";

const ngn = (whole: string) =>
  `₦${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2 }).format(Number(whole || 0))}`;

export function PayFlow({
  merchant,
  token,
  naira = null,
  charge = null,
  preview,
}: {
  merchant: PayMerchant;
  token: PayToken;
  naira?: PayNaira | null;
  charge?: PayCharge | null;
  preview?: PayPreview;
}) {
  const router = useRouter();
  const config = useConfig();
  const connection = useConnection();
  const connectors = useConnectors();
  const { mutateAsync: connectAsync } = useConnect();
  const { mutateAsync: switchChainAsync } = useSwitchChain();
  const { mutateAsync: writeContractAsync } = useWriteContract();
  const { mutate: watchAsset } = useWatchAsset();

  const [screen, setScreen] = useState<Screen>(preview?.screen ?? "pay");
  const [amount, setAmount] = useState(charge?.amount ?? preview?.amount ?? "");
  const [steps, setSteps] = useState<Steps>(preview?.steps ?? ["active", "pending", "pending"]);
  const [proof, setProof] = useState(preview?.proof ?? "");
  const [fail, setFail] = useState<Fail>(preview?.fail ?? { kind: "NETWORK" });
  const [short, setShort] = useState<Short>(preview?.short ?? { kind: "gas" });
  const [declined, setDeclined] = useState<"connect" | "approve">(preview?.declined ?? "approve");
  const [gone, setGone] = useState<"UNKNOWN_MERCHANT" | "NO_WALLET">(preview?.gone ?? "UNKNOWN_MERCHANT");
  const [wallets, setWallets] = useState<Connector[] | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [pressed, setPressed] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [route, setRoute] = useState<Route>(preview?.route ?? (preview?.fail?.route ?? "wallet"));
  const [sendingNaira, setSendingNaira] = useState(false);
  /** The naira payment's key: the same on "Check again", so it can never be paid twice. */
  const nairaKey = useRef<string | null>(null);
  const [reference, setReference] = useState(preview ? "XCP-4F2A9C" : "");

  /** The wallet chosen for this attempt, for "Try again". */
  const chosen = useRef<Connector | null>(null);
  /** The transaction sent for this attempt, so "Check again" re-checks it and never pays twice. */
  const sent = useRef<{ hash: Hash; sentAt: number } | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const firstRender = useRef(true);
  const root = useRef<HTMLDivElement>(null);

  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  }, []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // Which wallets this browser has. Wallets announce themselves a moment after load.
  useEffect(() => {
    if (preview) return;
    let live = true;
    void findWallets(connectors).then((list) => {
      if (live) setWallets(list);
    });
    return () => {
      live = false;
    };
  }, [connectors, preview]);

  // Each new screen takes focus on its title.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    root.current?.querySelector<HTMLElement>(".cscreen__title")?.focus({ preventScroll: true });
    root.current?.closest(".capp")?.scrollTo?.({ top: 0 });
  }, [screen]);

  const value = Number(amount || 0);
  const canPay = value > 0;
  const nairaCap = naira ? Number(naira.cap) : 0;
  const canPayNaira = !!naira && canPay && value <= nairaCap;

  // ---------- Amount ----------
  function pressAmount(k: string) {
    if (charge) return; // the shop set it
    setAmount((a) => {
      if (k === "del") return a.slice(0, -1);
      if (a.length >= MAX_DIGITS || (a === "" && k === "0")) return a;
      return a + k;
    });
  }

  function backToAmount() {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    sent.current = null;
    nairaKey.current = null;
    setChecking(false);
    setSendingNaira(false);
    setScreen("pay");
  }

  /** "Pay from my wallet": straight in with one wallet, a choice with several, help with none. */
  function payFromWallet() {
    if (!canPay || preview) return;
    setRoute("wallet");
    sent.current = null;
    if (connection.status === "connected" && connection.connector) return void start(connection.connector);
    const list = wallets ?? [];
    if (list.length === 0) return setScreen("nowallet");
    if (list.length === 1) return void start(list[0]);
    setScreen("choose");
  }

  // ---------- The wallet pays ----------
  async function start(connector: Connector) {
    chosen.current = connector;
    // A counter charge sends its exact units (with the tail that ties it to the charge).
    const units = charge ? BigInt(charge.units) : parseUnits(amount, token.decimals);
    setSteps(["active", "pending", "pending"]);
    setProof("");
    setScreen("wallet");

    // 1. Connect, and get onto BSC Testnet.
    let account: Address;
    try {
      let chainId: number;
      if (connection.status === "connected" && connection.connector?.uid === connector.uid && connection.address) {
        account = connection.address;
        chainId = connection.chainId ?? 0;
      } else {
        const result = await connectAsync({ connector, chainId: BSC_TESTNET_ID });
        account = result.accounts[0];
        chainId = result.chainId;
      }
      if (chainId !== BSC_TESTNET_ID) await switchChainAsync({ chainId: BSC_TESTNET_ID, connector });
    } catch (err) {
      if (isUserRejection(err)) return decline("connect");
      return stop(isUnknownChain(err) ? "UNKNOWN_CHAIN" : "WALLET_ERROR");
    }

    // 2. Can this wallet pay? (If the check itself fails, let the wallet decide.)
    try {
      const [cngn, tbnb] = await Promise.all([
        readContract(config, {
          address: token.address,
          abi: erc20Abi,
          functionName: "balanceOf",
          args: [account],
          chainId: BSC_TESTNET_ID,
        }),
        getBalance(config, { address: account, chainId: BSC_TESTNET_ID }),
      ]);
      if (cngn < units) {
        setShort({ kind: "cngn", have: formatNairaUnits(cngn, token.decimals) });
        return setScreen("short");
      }
      if (tbnb.value === BigInt(0)) {
        setShort({ kind: "gas" });
        return setScreen("short");
      }
    } catch (err) {
      // Couldn't read the balances: carry on, and let the wallet decide.
      console.warn(`[pay] balance check skipped: ${err instanceof Error ? err.name : "unknown"}`);
    }

    // A counter charge may have been paid, or run out, while this page was open.
    if (charge) {
      const state = await chargeState(charge.id);
      if (state === "paid") return stop("CHARGE_PAID");
      if (state === "expired") return stop("CHARGE_EXPIRED");
      if (state === "unknown") return stop("UNKNOWN_CHARGE");
    }

    // 3. The customer approves the transfer in their wallet.
    setSteps(["done", "active", "pending"]);
    const sentAt = Date.now();
    let hash: Hash;
    try {
      hash = await writeContractAsync({
        address: token.address,
        abi: erc20Abi,
        functionName: "transfer",
        args: [merchant.walletAddress, units],
        chainId: BSC_TESTNET_ID,
        account,
      });
    } catch (err) {
      if (isUserRejection(err)) return decline("approve");
      return stop("WALLET_ERROR");
    }
    sent.current = { hash, sentAt };
    setSteps(["done", "done", "active"]);
    setProof(shortHex(hash));
    await report();
  }

  /** Ask the server to check the transaction on-chain and record it. Safe to repeat. */
  async function report() {
    const tx = sent.current;
    if (!tx) return;
    setChecking(true);
    let res: Response;
    let json: Record<string, unknown> | null = null;
    try {
      res = await fetch("/api/pay/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ merchantId: merchant.id, hash: tx.hash, sentAt: tx.sentAt, chargeId: charge?.id }),
        cache: "no-store",
      });
      json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    } catch {
      setChecking(false);
      return stop("NETWORK", { hash: tx.hash });
    }
    setChecking(false);

    if (res.ok && typeof json?.paymentId === "string") {
      const paymentId = json.paymentId;
      setScreen("wallet");
      setSteps(["done", "done", "done"]);
      const block = typeof json.blockNumber === "string" ? ` · block ${formatInteger(BigInt(json.blockNumber))}` : "";
      const took = typeof json.confirmedIn === "string" ? ` · ${json.confirmedIn}` : "";
      setProof(`${shortHex(tx.hash)}${block}${took}`);
      setAnnouncement("Confirmed on BNB Smart Chain Testnet.");
      later(() => router.push(`/r/${paymentId}`), RECEIPT_DELAY_MS);
      return;
    }
    stop(isPayErrorCode(json?.code) ? json.code : "NETWORK", json ?? { hash: tx.hash });
  }

  // ---------- The naira route ----------
  /** "Pay with naira": the simulated bank transfer, under a fresh payment key. */
  function payWithNaira() {
    if (!canPayNaira || preview) return;
    setRoute("naira");
    nairaKey.current = crypto.randomUUID();
    setReference(`XCP-${nairaKey.current.replace(/-/g, "").slice(0, 6).toUpperCase()}`);
    setSendingNaira(false);
    setScreen("naira");
  }

  /**
   * "I've paid": POST /api/pay, then follow its progress stream (accepted, sent,
   * then confirmed or error). Repeating it with the same key only ever finds or
   * finishes this payment.
   */
  async function sendNaira() {
    const key = nairaKey.current;
    if (!key || preview) return;
    setSendingNaira(true);
    setChecking(true);
    let res: Response;
    try {
      res = await fetch("/api/pay", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: NDJSON },
        body: JSON.stringify({ merchantId: merchant.id, amount, idempotencyKey: key, chargeId: charge?.id }),
        cache: "no-store",
      });
    } catch {
      return nairaStop("NETWORK");
    }

    if (!(res.headers.get("content-type") ?? "").includes(NDJSON)) {
      // A plain answer: an early refusal, or a repeat of a payment it already knows.
      const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (res.ok && typeof json?.paymentId === "string") {
        setChecking(false);
        return land(json.paymentId);
      }
      return nairaStop(isPayErrorCode(json?.code) ? json.code : "NETWORK", json);
    }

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
            setSteps(["done", "active", "pending"]);
            setProof("");
            setScreen("wallet");
          } else if (event.type === "sent") {
            setSteps(["done", "done", "active"]);
            setProof(shortHex(event.hash));
          } else if (event.type === "confirmed") {
            finished = true;
            setChecking(false);
            setSteps(["done", "done", "done"]);
            const block = event.blockNumber ? ` · block ${formatInteger(BigInt(event.blockNumber))}` : "";
            setProof(`${shortHex(event.hash)}${block}${event.confirmedIn ? ` · ${event.confirmedIn}` : ""}`);
            setAnnouncement("Confirmed on BNB Smart Chain Testnet.");
            const paymentId = event.paymentId;
            later(() => land(paymentId), RECEIPT_DELAY_MS);
          } else if (event.type === "error") {
            finished = true;
            nairaStop(event.code, event);
          }
        }
      }
    } catch {
      // The stream broke: fall through.
    }
    if (!finished) nairaStop("NETWORK");
  }

  function land(paymentId: string) {
    nairaKey.current = null;
    router.push(`/r/${paymentId}`);
  }

  function nairaStop(code: FailKind, detail?: Record<string, unknown> | null) {
    setChecking(false);
    setSendingNaira(false);
    if (code === "OVER_CAP") {
      nairaKey.current = null;
      setScreen("pay");
      return;
    }
    stop(code, detail);
  }

  /** Is the counter charge still payable? "open" also when the check itself fails: the server checks again. */
  async function chargeState(id: string): Promise<"open" | "paid" | "expired" | "unknown"> {
    try {
      const res = await fetch(`/api/charges/${encodeURIComponent(id)}`, { cache: "no-store" });
      if (res.status === 404) return "unknown";
      if (!res.ok) return "open";
      const json = (await res.json()) as { payable?: unknown; status?: unknown };
      if (json.payable === true) return "open";
      return json.status === "expired" || json.status === "open" ? "expired" : "paid";
    } catch {
      return "open";
    }
  }

  function decline(stage: "connect" | "approve") {
    setDeclined(stage);
    setScreen("declined");
  }

  function stop(code: FailKind, detail?: Record<string, unknown> | null) {
    const hash = typeof detail?.hash === "string" ? detail.hash : undefined;
    const explorer = typeof detail?.explorer === "string" ? detail.explorer : undefined;
    if (code === "UNKNOWN_MERCHANT" || code === "NO_WALLET") {
      setGone(code);
      setScreen("gone");
      return;
    }
    setFail({ kind: code, route, hash, explorer });
    setScreen("fail");
  }

  function tryAgain() {
    if (route === "naira") return payWithNaira();
    if (chosen.current) void start(chosen.current);
    else payFromWallet();
  }

  /** "Check again": the wallet route re-checks its transaction; the naira route re-sends the same key. */
  function checkAgain() {
    if (route === "naira") void sendNaira();
    else void report();
  }

  function addToken() {
    watchAsset({ type: "ERC20", options: { address: token.address, symbol: "cNGN", decimals: token.decimals } });
  }

  // ---------- Keyboard on the amount screen ----------
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {});
  onKey.current = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || screen !== "pay") return;
    if (charge && e.key !== "Enter") return;
    const target = e.target instanceof Element ? e.target : document.body;
    if (target.closest("input, textarea, select, [contenteditable='true']")) return;
    let k: string | null = null;
    if (/^[0-9]$/.test(e.key)) k = e.key;
    else if (e.key === "Backspace" || e.key === "Delete") k = "del";
    if (k) {
      e.preventDefault();
      pressAmount(k);
      setPressed(k);
      later(() => setPressed(null), 120);
      return;
    }
    if (e.key === "Enter" && !target.closest("button, a")) {
      e.preventDefault();
      payFromWallet();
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

  const choices: WalletChoice[] = preview?.wallets
    ? preview.wallets.map((name, i) => ({ uid: String(i), name }))
    : (wallets ?? []).map((c) => ({ uid: c.uid, name: walletLabel(c), icon: c.icon }));

  const stepLabels =
    route === "naira"
      ? [
          "Naira received (simulated)",
          `Sending ${ngn(amount)} in test cNGN to ${merchant.name}`,
          "Confirmed on BNB Smart Chain Testnet",
        ]
      : ["Connect your wallet", `Approve ${ngn(amount)} in your wallet`, "Confirmed on BNB Smart Chain Testnet"];

  return (
    <div className="cflow" ref={root}>
      {screen === "pay" && (
        <div className={charge ? "cscreen pay pay--charge" : "cscreen pay"}>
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
          <div className="amount">
            <p className="amount__figure" id="amount-figure" data-empty={!amount} aria-live="polite" aria-atomic="true">
              {formatNairaWhole(value)}
            </p>
            <p className="amount__help" id="amount-help">
              {charge
                ? `Amount set by ${merchant.name} · sent from your wallet, straight to them`
                : `Sent from your wallet, straight to ${merchant.name}`}
            </p>
            {charge ? (
              <p className="amount__ref">
                No. <span className="mono">{charge.reference}</span>
              </p>
            ) : null}
          </div>
          {charge ? null : (
            <>
              <div className="chips" role="group" aria-label="Quick amounts">
                {CHIPS.map((c) => (
                  <button key={c} className="chip" type="button" aria-pressed={amount === c} onClick={() => setAmount(c)}>
                    {formatNairaWhole(Number(c))}
                  </button>
                ))}
              </div>
              <Keypad label="Amount keypad" onPress={pressAmount} pressed={pressed} />
            </>
          )}
          <div className="cfoot">
            {naira ? null : (
              <p className="cfoot__note">Paid in test cNGN on BNB Smart Chain Testnet · a tiny tBNB network fee</p>
            )}
            <button
              className="btn btn--primary btn--block btn--lg"
              type="button"
              disabled={!canPay}
              onClick={payFromWallet}
              aria-describedby="amount-figure amount-help"
            >
              <WalletIcon />
              Pay from my wallet
            </button>
            {naira ? (
              <>
                <button
                  className="btn btn--ghost btn--block btn--lg"
                  type="button"
                  disabled={!canPayNaira}
                  onClick={payWithNaira}
                  aria-describedby="naira-note"
                >
                  Pay with naira
                </button>
                <p className="cfoot__note" id="naira-note" data-error={canPay && !canPayNaira ? "true" : undefined}>
                  {canPay && !canPayNaira
                    ? `Naira is up to ${formatNairaWhole(nairaCap)} in this demo. Pay from your wallet for more.`
                    : `Test cNGN on BNB Smart Chain Testnet · naira is simulated, up to ${formatNairaWhole(nairaCap)}`}
                </p>
              </>
            ) : null}
          </div>
        </div>
      )}

      {screen === "naira" && (
        <div className="cscreen naira">
          <CustomerBar onBack={backToAmount} backLabel="Back to the amount" />
          <div className="sending__head">
            <h1 className="cscreen__title" tabIndex={-1}>
              Pay {ngn(amount)} with naira
            </h1>
            <p className="sending__to">to {merchant.name}</p>
          </div>
          <div className="naira__card">
            <p className="naira__badge">Simulated bank transfer · no real money moves</p>
            <dl className="naira__rows">
              <div>
                <dt>Amount</dt>
                <dd>{ngn(amount)}</dd>
              </div>
              <div>
                <dt>To</dt>
                <dd>xCEPT naira route (demo)</dd>
              </div>
              <div>
                <dt>Reference</dt>
                <dd className="mono">{reference}</dd>
              </div>
              {charge ? (
                <div>
                  <dt>For</dt>
                  <dd>
                    No. <span className="mono">{charge.reference}</span>
                  </dd>
                </div>
              ) : null}
            </dl>
            <p className="naira__text">
              In a live version you&apos;d send naira by bank transfer, and a partner would turn it into cNGN for{" "}
              {merchant.name}. Here nothing is transferred: tap below, and the demo sends the shop test cNGN for you.
            </p>
          </div>
          <div className="cfoot">
            <button
              className="btn btn--primary btn--block btn--lg"
              type="button"
              onClick={() => void sendNaira()}
              disabled={sendingNaira}
              aria-busy={sendingNaira}
            >
              I&apos;ve paid (simulated)
              <span className="btn__spinner" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {screen === "choose" && (
        <div className="cscreen choose">
          <CustomerBar onBack={backToAmount} backLabel="Back to the amount" />
          <div className="sending__head">
            <h1 className="cscreen__title" tabIndex={-1}>
              Pay with which wallet?
            </h1>
            <p className="sending__to">
              {ngn(amount)} to {merchant.name}
            </p>
          </div>
          <div className="wallet-list">
            {choices.map((w) => (
              <button
                key={w.uid}
                className="btn btn--ghost btn--block btn--lg wallet-list__item"
                type="button"
                onClick={() => {
                  const c = wallets?.find((x) => x.uid === w.uid);
                  if (c) void start(c);
                }}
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
          <FreeHostNote className="cfoot__note" text={FREE_HOST_NOTE.pay} />
        </div>
      )}

      {screen === "nowallet" && <NoWalletHere onAmount={backToAmount} />}

      {screen === "wallet" && (
        <div className="cscreen sending">
          <div className="sending__head">
            <h1 className="cscreen__title" tabIndex={-1}>
              Paying {ngn(amount)}
            </h1>
            <p className="sending__to">to {merchant.name}</p>
          </div>
          <ol className="steps steps--send" aria-live="polite">
            {stepLabels.map((label, i) => (
              <li key={i} data-status={steps[i]}>
                <span className="steps__icon">
                  <svg className="ic" viewBox="0 0 20 20" aria-hidden="true">
                    <path d="m4.75 10.5 3.25 3.25 7.25-7.5" />
                  </svg>
                </span>
                <span>
                  {label}
                  {i === 1 && steps[1] === "active" && route === "wallet" ? (
                    <span className="steps__hint">Check the amount and the shop, then approve.</span>
                  ) : null}
                  {i === 2 && proof ? (
                    <span className="proof steps__proof rise" key={proof}>
                      {proof}
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ol>
          {route === "wallet" ? <FreeHostNote className="cfoot__note" text={FREE_HOST_NOTE.pay} /> : null}
        </div>
      )}

      {screen === "short" && (
        <ShortScreen
          short={short}
          onAddToken={addToken}
          onRetry={tryAgain}
          onAmount={backToAmount}
        />
      )}

      {screen === "declined" && (
        <NoticeScreen
          icon="wallet"
          tone="quiet"
          title={declined === "connect" ? "Your wallet didn't connect" : "You declined in your wallet"}
          actions={
            <>
              <button className="btn btn--primary btn--md" type="button" onClick={tryAgain}>
                Try again
              </button>
              <button className="btn btn--ghost btn--md" type="button" onClick={backToAmount}>
                Back to the amount
              </button>
            </>
          }
        >
          <p>Nothing was sent. Try again when you&apos;re ready.</p>
        </NoticeScreen>
      )}

      {screen === "fail" && (
        <FailScreen fail={fail} checking={checking} onAmount={backToAmount} onRetry={tryAgain} onCheck={checkAgain} />
      )}

      {screen === "gone" && <GoneScreen kind={gone} name={merchant.name} />}

      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}

/** No wallet in this browser: open the page in a wallet app, or install one. */
function NoWalletHere({ onAmount }: { onAmount: () => void }) {
  const [copied, setCopied] = useState(false);
  const here = () => window.location.href;
  const open = (to: "metamask" | "trust") => {
    const url = new URL(here());
    window.location.href =
      to === "metamask"
        ? `https://metamask.app.link/dapp/${url.host}${url.pathname}${url.search}`
        : `https://link.trustwallet.com/open_url?coin_id=20000714&url=${encodeURIComponent(url.href)}`;
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(here());
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <NoticeScreen
      icon="wallet"
      tone="quiet"
      title="Open this in your wallet"
      actions={
        <>
          <button className="btn btn--primary btn--md" type="button" onClick={() => open("metamask")}>
            Open in MetaMask
          </button>
          <button className="btn btn--ghost btn--md" type="button" onClick={() => open("trust")}>
            Open in Trust Wallet
          </button>
          <button className="btn btn--ghost btn--md" type="button" onClick={() => void copy()} data-copied={copied}>
            {copied ? "Link copied" : "Copy link"}
          </button>
          <button className="btn btn--ghost btn--md" type="button" onClick={onAmount}>
            Back to the amount
          </button>
        </>
      }
    >
      <p>
        There&apos;s no wallet in this browser. On a phone, open this page in your wallet app&apos;s own browser: tap
        your wallet below, or copy the link and paste it into the browser in Rabby or any other wallet.
      </p>
      <p>On a computer, add Rabby or MetaMask to this browser, then reload the page.</p>
    </NoticeScreen>
  );
}

/** The wallet can't cover the payment, or the network fee. */
function ShortScreen({
  short,
  onAddToken,
  onRetry,
  onAmount,
}: {
  short: Short;
  onAddToken: () => void;
  onRetry: () => void;
  onAmount: () => void;
}) {
  const link = (href: string, label: string) => (
    <a className="btn btn--primary btn--md" href={href} target="_blank" rel="noopener noreferrer">
      <span>{label}</span>
      <ExternalIcon />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
  if (short.kind === "cngn") {
    return (
      <NoticeScreen
        icon="wallet"
        title="Not enough test cNGN"
        actions={
          <>
            {link(CNGN_FAUCET, "Get test cNGN")}
            <button className="btn btn--ghost btn--md" type="button" onClick={onAddToken}>
              Show cNGN in my wallet
            </button>
            <button className="btn btn--ghost btn--md" type="button" onClick={onAmount}>
              Change the amount
            </button>
          </>
        }
      >
        <p>
          Your wallet has {short.have} in test cNGN on BNB Smart Chain Testnet. Nothing was sent. Get free test cNGN
          from the faucet, or pay a smaller amount.
        </p>
      </NoticeScreen>
    );
  }
  return (
    <NoticeScreen
      icon="wallet"
      title="Your wallet needs a little tBNB"
      actions={
        <>
          {link(TBNB_FAUCET, "Get free tBNB")}
          <button className="btn btn--ghost btn--md" type="button" onClick={onRetry}>
            Try again
          </button>
        </>
      }
    >
      <p>
        Sending from your own wallet costs a tiny network fee, paid in tBNB (test BNB). Nothing was sent. Get some
        free from the faucet, then try again.
      </p>
    </NoticeScreen>
  );
}

/** What went wrong. Says plainly whether anything was sent. */
function FailScreen({
  fail,
  checking,
  onAmount,
  onRetry,
  onCheck,
}: {
  fail: Fail;
  checking: boolean;
  onAmount: () => void;
  onRetry: () => void;
  onCheck: () => void;
}) {
  const back = (
    <button className="btn btn--ghost btn--md" type="button" onClick={onAmount}>
      Back to the amount
    </button>
  );
  // "Check again" re-checks the same transaction, so it can never pay twice.
  const check = (
    <button className="btn btn--primary btn--md" type="button" onClick={onCheck} aria-busy={checking}>
      Check again
      <span className="btn__spinner" aria-hidden="true" />
    </button>
  );
  const scan = fail.explorer ? (
    <a className="btn btn--ghost btn--md" href={fail.explorer} target="_blank" rel="noopener noreferrer">
      <span>View on BscScan</span>
      <ExternalIcon />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  ) : null;

  // A counter charge that can't be paid any more: nothing was sent, on either route.
  if (fail.kind === "CHARGE_PAID") {
    return (
      <NoticeScreen icon="check" tone="quiet" title="This code is already paid">
        <p>Nothing was sent. The shop&apos;s code was paid a moment ago; if that wasn&apos;t you, ask for a new one.</p>
      </NoticeScreen>
    );
  }
  if (fail.kind === "CHARGE_EXPIRED") {
    return (
      <NoticeScreen icon="scan" tone="quiet" title="This code expired">
        <p>Nothing was sent. Counter codes last 15 minutes: ask the shop to show it again, and scan the new one.</p>
      </NoticeScreen>
    );
  }
  if (fail.kind === "UNKNOWN_CHARGE") {
    return (
      <NoticeScreen icon="scan" tone="quiet" title="This code isn't valid">
        <p>Nothing was sent. Ask the shop to show their code again, and scan that.</p>
      </NoticeScreen>
    );
  }

  if (fail.route === "naira") {
    const retry = (
      <button className="btn btn--primary btn--md" type="button" onClick={onRetry}>
        Try again
      </button>
    );
    if (fail.hash && fail.kind !== "TX_FAILED") {
      return (
        <NoticeScreen icon="alert" title="Sent, not confirmed yet" actions={<>{check}{scan}</>}>
          <p>
            The naira route sent the test cNGN, but BNB Smart Chain Testnet hasn&apos;t confirmed it yet. Check again in
            a moment; it won&apos;t be paid twice.
          </p>
          <p className="proof">{shortHex(fail.hash)}</p>
        </NoticeScreen>
      );
    }
    if (fail.kind === "NETWORK" || fail.kind === "IN_PROGRESS" || fail.kind === "DB_UNAVAILABLE") {
      return (
        <NoticeScreen
          icon="alert"
          title={fail.kind === "IN_PROGRESS" ? "Still going through" : "Lost the connection"}
          actions={<>{check}{back}</>}
        >
          <p>We didn&apos;t hear how this payment ended. Check again to find out; it won&apos;t be paid twice.</p>
        </NoticeScreen>
      );
    }
    if (fail.kind === "NAIRA_ROUTE_EMPTY") {
      return (
        <NoticeScreen icon="wallet" title="The naira route is out of test cNGN" actions={back}>
          <p>Nothing was sent. Pay from your wallet instead, or try naira again later.</p>
        </NoticeScreen>
      );
    }
    if (fail.kind === "BUSY") {
      return (
        <NoticeScreen icon="alert" title="The naira route is busy" actions={<>{retry}{back}</>}>
          <p>Another naira payment was going through. Nothing was sent. Try again in a moment.</p>
        </NoticeScreen>
      );
    }
    if (fail.kind === "RATE_LIMITED") {
      return (
        <NoticeScreen icon="alert" title="Too many payments from here" actions={back}>
          <p>Nothing was sent. Wait a minute, then try again, or pay from your wallet.</p>
        </NoticeScreen>
      );
    }
    if (fail.kind === "CHAIN_UNAVAILABLE") {
      return (
        <NoticeScreen icon="alert" title="BNB Smart Chain Testnet isn't answering" actions={<>{retry}{back}</>}>
          <p>Nothing was sent. The test network is slow right now; try again in a moment.</p>
        </NoticeScreen>
      );
    }
    return (
      <NoticeScreen icon="alert" title="Payment not sent" actions={<>{retry}{back}{scan}</>}>
        <p>Nothing was sent. Try again in a moment.</p>
      </NoticeScreen>
    );
  }

  if (fail.kind === "TX_FAILED") {
    return (
      <NoticeScreen icon="alert" title="Your wallet's transfer failed" actions={<>{back}{scan}</>}>
        <p>BNB Smart Chain Testnet turned it down, so no cNGN moved. Only the network fee was spent. Try again.</p>
      </NoticeScreen>
    );
  }
  if (fail.kind === "NOT_A_PAYMENT") {
    return (
      <NoticeScreen icon="alert" title="That didn't reach this shop" actions={<>{back}{scan}</>}>
        <p>The transaction went through, but it didn&apos;t send test cNGN to this shop&apos;s wallet.</p>
      </NoticeScreen>
    );
  }
  // Sent from the wallet, but not confirmed or recorded yet: never say "nothing was sent".
  if (fail.hash) {
    return (
      <NoticeScreen icon="alert" title="Sent, not confirmed yet" actions={<>{check}{scan}</>}>
        <p>
          Your wallet sent it, but we haven&apos;t seen it confirmed on BNB Smart Chain Testnet yet. Check again in a
          moment; it won&apos;t be paid twice.
        </p>
        <p className="proof">{shortHex(fail.hash)}</p>
      </NoticeScreen>
    );
  }
  if (fail.kind === "UNKNOWN_CHAIN") {
    return (
      <NoticeScreen icon="wallet" title="Your wallet doesn't have BNB Smart Chain Testnet" actions={<>{back}</>}>
        <p>
          Nothing was sent. Turn on testnets in your wallet and add BNB Smart Chain Testnet (chain 97), then try
          again.
        </p>
      </NoticeScreen>
    );
  }
  if (fail.kind === "WALLET_ERROR") {
    return (
      <NoticeScreen
        icon="wallet"
        title="Your wallet didn't finish"
        actions={
          <>
            <button className="btn btn--primary btn--md" type="button" onClick={onRetry}>
              Try again
            </button>
            {back}
          </>
        }
      >
        <p>Nothing was sent. Open your wallet to check there&apos;s no request waiting, then try again.</p>
      </NoticeScreen>
    );
  }
  return (
    <NoticeScreen icon="alert" title="Something went wrong" actions={back}>
      <p>Nothing was sent. Try again in a moment.</p>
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
      <p>The shop hasn&apos;t connected its wallet. Nothing was sent; ask them to sign in to xCEPT with their wallet.</p>
    </NoticeScreen>
  );
}
