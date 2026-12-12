"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import { generateSiweNonce } from "viem/siwe";
import { useConnection, useDisconnect, useSignMessage } from "wagmi";

import { shortHex } from "@/lib/format";
import { BSC_TESTNET_ID, networkName } from "@/lib/wallet";
import { connectErrorMessage, openShopErrorMessage, type FlowMessage } from "@/lib/wallet-errors";
import { isWalletConnect, walletLabel } from "@/lib/wallet-list";
import { shopFieldsSchema, signInMessage } from "@/lib/wallet-login";

import { FREE_HOST_NOTE, FreeHostNote } from "../../ui/free-host-note";
import { WalletIcon } from "../../ui/icons";
import { openShop } from "../actions";
import { FlowNote, WalletChoices } from "../_ui/balance";
import { Topbar, type Tab } from "../_ui/topbar";
import { useMerchantWallet } from "./connect-flow";
import { useShopSession } from "./session";

type Stage = "checking" | "connect" | "connecting" | "wrongnet" | "setup";

const noSubscribe = () => () => {};
/**
 * False while React hydrates the server's HTML, true after. wagmi may already
 * be reconnecting by then (the layout above hydrates first), so until this is
 * true the screen renders what the server did.
 */
function useHydrated() {
  return useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
}

/**
 * The merchant's way in. The wallet is the login: connect any browser wallet
 * (Rabby first when there are several), name the
 * shop, sign one free message, and the dashboard opens. Nothing is kept in the
 * browser, so every visit starts here.
 */
export function SignInScreen({ tab }: { tab: Tab }) {
  const connection = useConnection();
  const wallet = useMerchantWallet(null);
  /** "Rabby Wallet", "MetaMask"… once connected or connecting; "your wallet" before. */
  const walletName = nameOf(connection.connector);

  const hydrated = useHydrated();

  let stage: Stage;
  if (!hydrated) stage = "connect";
  else if (wallet.view.balance === "connecting") stage = "connecting";
  else if (connection.status === "connected" && connection.address) {
    stage = connection.chainId === BSC_TESTNET_ID ? "setup" : "wrongnet";
  } else if (connection.status === "reconnecting" || connection.status === "connecting") stage = "checking";
  else stage = "connect";

  return (
    <div className="app">
      <Topbar tab={tab} nav={false} />
      <main className="signin">
        <section className="signin__card" aria-labelledby="signin-title" aria-busy={stage === "checking"}>
          <ol className="signin__progress" aria-label="Sign-in steps">
            <li data-status={stage === "setup" ? "done" : "active"}>
              <span className="signin__num" aria-hidden="true">1</span> Connect wallet
            </li>
            <li data-status={stage === "setup" ? "active" : "pending"}>
              <span className="signin__num" aria-hidden="true">2</span> Set up your shop
            </li>
          </ol>

          {stage === "setup" && connection.address ? (
            <SetupForm address={connection.address} />
          ) : (
            <>
              <h1 className="signin__title" id="signin-title">
                Your wallet is your login
              </h1>
              <p className="signin__text">
                Connect Rabby, MetaMask or any browser wallet, name your shop, and start taking payments. No
                email, no password.
              </p>

              {stage === "wrongnet" ? (
                <>
                  <p className="signin__text">
                    <strong>
                      {walletName.startsWith("your ") ? `Y${walletName.slice(1)}` : walletName} is on {networkName(connection.chainId)}.
                    </strong> xCEPT runs on BNB Smart
                    Chain Testnet.
                  </p>
                  <button className="btn btn--primary btn--md btn--block" type="button" onClick={wallet.switchNetwork}>
                    Switch to BSC Testnet
                  </button>
                  <FlowNote message={wallet.message} fallback={`Approve the switch in ${walletName}.`} />
                </>
              ) : wallet.choices && wallet.choices.length > 0 ? (
                <WalletChoices
                  choices={wallet.choices?.map((c) => ({ uid: c.uid, name: walletLabel(c), icon: c.icon }))}
                  onChoose={(uid) => {
                    const picked = wallet.choices?.find((c) => c.uid === uid);
                    if (picked) wallet.connect(picked);
                  }}
                  onCancel={wallet.cancelChoice}
                />
              ) : (
                <>
                  <button
                    className="btn btn--primary btn--md btn--block"
                    type="button"
                    onClick={() => wallet.connect()}
                    disabled={stage === "checking"}
                    aria-busy={stage === "connecting"}
                  >
                    <WalletIcon />
                    Connect wallet
                    <span className="btn__spinner" aria-hidden="true" />
                  </button>
                  <FlowNote
                    message={wallet.message}
                    fallback={
                      stage === "connecting"
                        ? `Approve the pop-ups in ${walletName}.`
                        : stage === "checking"
                          ? "Checking your wallet…"
                          : "Connecting costs nothing. xCEPT only reads your balance."
                    }
                  />
                </>
              )}
            </>
          )}
        </section>
        <p className="signin__note">
          Demo: nothing is saved in this browser. Leave or reload the page and you sign in again.
        </p>
        <FreeHostNote className="signin__note" text={FREE_HOST_NOTE.signIn} />
      </main>
    </div>
  );
}

/** "Rabby Wallet", "MetaMask"…, "your wallet app" over WalletConnect, or "your wallet". */
function nameOf(connector: { id: string; type: string; name: string } | undefined): string {
  if (!connector) return "your wallet";
  if (isWalletConnect(connector)) return "your wallet app";
  return connector.name && connector.id !== "injected" ? connector.name : "your wallet";
}

function SetupForm({ address }: { address: `0x${string}` }) {
  const { signIn } = useShopSession();
  const { connector } = useConnection();
  const walletName = nameOf(connector);
  const WalletName = walletName.startsWith("your ") ? `Y${walletName.slice(1)}` : walletName;
  const { mutate: disconnect } = useDisconnect();
  const { mutateAsync: signMessageAsync } = useSignMessage();
  const [name, setName] = useState("");
  const [area, setArea] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<FlowMessage | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const parsed = shopFieldsSchema.safeParse({ name, area });
    if (!parsed.success) {
      const issue = parsed.error.issues.find((i) => i.path[0] === "name") ?? parsed.error.issues[0];
      setNameError(issue?.path[0] === "name" ? issue.message : null);
      setMessage(issue?.path[0] === "area" ? { tone: "error", text: `Area: ${issue.message}` } : null);
      return;
    }
    setNameError(null);
    setMessage(null);
    setBusy(true);

    const fields = parsed.data;
    const issuedAt = new Date().toISOString();
    const site = { domain: window.location.host, uri: window.location.origin, nonce: generateSiweNonce() };
    let signature: `0x${string}`;
    try {
      signature = await signMessageAsync({
        account: address,
        message: signInMessage({ address, name: fields.name, area: fields.area, issuedAt, ...site }),
      });
    } catch (err) {
      setMessage(connectErrorMessage(err));
      setBusy(false);
      return;
    }

    try {
      const result = await openShop({ address, name: fields.name, area: fields.area ?? "", issuedAt, ...site, signature });
      if (!result.ok) {
        setMessage(openShopErrorMessage(result.error));
        setBusy(false);
        return;
      }
      signIn(result.shop);
    } catch {
      setMessage(openShopErrorMessage("failed"));
      setBusy(false);
    }
  }

  return (
    <form className="signin__form" onSubmit={submit} noValidate>
      <h1 className="signin__title" id="signin-title">
        Set up your shop
      </h1>
      <p className="wallet-line">
        <span className="wallet-chip" data-state="ready">
          <span className="wallet-chip__dot" aria-hidden="true" />
          <span>
            <span className="sr-only">Signed in with wallet </span>
            {shortHex(address)} · {networkName(BSC_TESTNET_ID)}
          </span>
        </span>
        <button className="linkbtn" type="button" onClick={() => disconnect()} disabled={busy}>
          Use another wallet
        </button>
      </p>

      <div className="field" data-invalid={nameError ? "true" : undefined}>
        <label htmlFor="shop-name">Shop name</label>
        <input
          id="shop-name"
          name="name"
          autoComplete="organization"
          placeholder="e.g. Mama T's Kitchen"
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? "shop-name-error" : undefined}
          autoFocus
          required
        />
        {nameError && (
          <p className="field__error" id="shop-name-error">
            {nameError}
          </p>
        )}
      </div>

      <div className="field">
        <label htmlFor="shop-area">
          Area <span className="field__optional">(optional)</span>
        </label>
        <input
          id="shop-area"
          name="area"
          autoComplete="address-level2"
          placeholder="e.g. Yaba, Lagos"
          maxLength={80}
          value={area}
          onChange={(e) => setArea(e.target.value)}
        />
        <p className="field__hint">Customers see these on the pay page after they scan your QR code.</p>
      </div>

      <button className="btn btn--primary btn--md btn--block" type="submit" aria-busy={busy}>
        Sign in and open my shop
        <span className="btn__spinner" aria-hidden="true" />
      </button>
      <FlowNote
        message={message}
        fallback={
          busy
            ? `Sign the message in ${walletName}.`
            : `${WalletName} asks you to sign a message. It's free and sends nothing.`
        }
      />
    </form>
  );
}
