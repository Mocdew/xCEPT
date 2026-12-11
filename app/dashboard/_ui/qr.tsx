"use client";

import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useRef, useState } from "react";

import { CheckIcon, DisplayIcon, LinkIcon } from "../../ui/icons";

/** The code itself: ink modules on white, a two-module quiet zone, as in the concept. */
export function QrCode({ value, label }: { value: string; label?: string }) {
  return (
    <QRCodeSVG
      value={value}
      level="M"
      marginSize={2}
      fgColor="#111113"
      bgColor="#FFFFFF"
      size={256}
      className="qr-svg"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}

/** Stands in for the code while it's locked: blurred, so nothing scannable shows. */
const PLACEHOLDER = "xCEPT · connect a wallet first";

/**
 * "Scan to pay": the merchant's QR code for their pay page, with the copy-link
 * and counter display actions. Locked (blurred, no link) until a wallet is
 * saved, so no customer can reach a pay page with nowhere to pay.
 */
export function QrCardView({
  merchantName,
  payUrl,
  locked,
  hint,
  counterHref = "/dashboard/counter",
}: {
  merchantName: string;
  /** Null when the site URL isn't configured on the server. */
  payUrl: string | null;
  locked: boolean;
  hint: string;
  counterHref?: string;
}) {
  const unavailable = !locked && !payUrl;
  return (
    <section className="qr-card" data-locked={locked || unavailable} aria-labelledby="qr-title">
      <h2 className="qr-card__title" id="qr-title">
        Scan to pay
      </h2>
      <div className="qr-card__stage">
        <div className="qr-card__code">
          {locked || !payUrl ? (
            <QrCode value={PLACEHOLDER} />
          ) : (
            <QrCode value={payUrl} label={`QR code for ${merchantName}'s pay page`} />
          )}
        </div>
      </div>
      <p className="qr-card__hint">
        {unavailable ? "The pay link isn't set up on this server yet. Set NEXT_PUBLIC_SITE_URL." : hint}
      </p>
      {!locked && payUrl && (
        <>
          <p className="qr-card__url">{payUrl.replace(/^https?:\/\//, "")}</p>
          <div className="qr-card__actions">
            <Link className="btn btn--ghost btn--sm" href={counterHref}>
              <DisplayIcon />
              Counter display
            </Link>
            <CopyButton text={payUrl} label="Copy pay link" />
          </div>
        </>
      )}
    </section>
  );
}

/** Copies `text`; shows "Copied" with a tick for 1.6s. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    const ok = await copyText(text);
    setState(ok ? "copied" : "failed");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), ok ? 1600 : 4000);
  }

  return (
    <>
      <button
        className="btn btn--ghost btn--sm"
        type="button"
        onClick={copy}
        data-copied={state === "copied" || undefined}
      >
        {state === "copied" ? <CheckIcon /> : <LinkIcon />}
        <span>{state === "copied" ? "Copied" : label}</span>
      </button>
      <span className="sr-only" role="status">
        {state === "copied" ? "Copied." : state === "failed" ? "Couldn't copy here. Select the link and copy it instead." : ""}
      </span>
    </>
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers, or no clipboard permission: fall back below.
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.cssText = "position:fixed;top:0;left:0;opacity:0";
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}
