import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { SIGNUP_PATH } from "@/lib/auth-routes";

import { BrandMark } from "../ui/icons";
import { LoginForm } from "./login-form";
import { LoginNotice } from "./login-notice";

export const metadata: Metadata = {
  title: "Sign in · xCEPT",
};

// Static: no session read here. proxy.ts sends signed-in merchants on to /dashboard.
export default function LoginPage() {
  return (
    <main className="login">
      <div className="login__inner">
        <span className="brand brand--lg">
          <BrandMark className="brand__mark" />
          <span>xCEPT</span>
        </span>
        <Suspense fallback={null}>
          <LoginNotice />
        </Suspense>
        <LoginForm />
        <figure className="login__proof" aria-label="Example of a received payment">
          <p className="claimline">
            <span className="claimline__amt">+₦500.00</span> received
          </p>
          <p className="proof">0x8f2c…9b1e · block 147,805,402 · confirmed in 0.4s</p>
          <figcaption>Every payment you receive links to its record on BscScan.</figcaption>
        </figure>
        <p className="helper login__note">
          New to xCEPT? <Link href={SIGNUP_PATH}>Open a shop</Link>
        </p>
      </div>
    </main>
  );
}
