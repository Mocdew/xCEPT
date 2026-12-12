"use client";

import { useSyncExternalStore } from "react";

/**
 * MetaMask flags every site on a free hosting address it hasn't vetted
 * (*.vercel.app, *.netlify.app, *.pages.dev…) as unsafe, whatever the site
 * does. Checked 2026-12-12 against MetaMask's own scanner: any new
 * *.vercel.app name, even a made-up one, gets "BLOCK"; an ordinary domain gets
 * "NONE". While xCEPT lives on vercel.app, say so before the red screen
 * surprises anyone. On a domain of its own the note disappears by itself.
 */
const FREE_HOSTS = [".vercel.app"];

export function onFreeHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return FREE_HOSTS.some((suffix) => host.endsWith(suffix));
}

const noSubscribe = () => () => {};

/** True in the browser on a free hosting address; false on the server and elsewhere. */
function useOnFreeHost(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => onFreeHost(window.location.hostname),
    () => false,
  );
}

export const FREE_HOST_NOTE = {
  signIn:
    "MetaMask may show a red warning for this site. It does that for every site on a free vercel.app address. xCEPT is a demo on BNB Smart Chain Testnet: it only asks you to connect and sign in, never to approve spending.",
  pay: "MetaMask may show a red warning for this site. It does that for every site on a free vercel.app address. This is test cNGN on BNB Smart Chain Testnet, and your wallet shows the amount before you approve.",
} as const;

export function FreeHostNote({ text, className }: { text: string; className: string }) {
  const show = useOnFreeHost();
  if (!show) return null;
  return (
    <p className={className} data-testid="free-host-note">
      {text}
    </p>
  );
}
