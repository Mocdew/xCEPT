import type { Metadata } from "next";
import Link from "next/link";

import { LOGIN_PATH } from "@/lib/auth-routes";

import { BrandMark } from "../ui/icons";
import { SignUpForm } from "./signup-form";

export const metadata: Metadata = {
  title: "Open your shop · xCEPT",
};

// Static: no session read here. proxy.ts sends signed-in merchants on to /dashboard.
export default function SignUpPage() {
  return (
    <main className="login">
      <div className="login__inner">
        <span className="brand brand--lg">
          <BrandMark className="brand__mark" />
          <span>xCEPT</span>
        </span>
        <SignUpForm />
        <p className="helper login__note">
          Already have a shop? <Link href={LOGIN_PATH}>Sign in</Link>
        </p>
      </div>
    </main>
  );
}
