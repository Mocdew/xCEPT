"use client";

import { useSearchParams } from "next/navigation";

/** What a confirmation link that couldn't sign you in means (see app/auth/callback). */
const NOTICES: Record<string, string> = {
  expired: "That confirmation link has run out. Sign in below; if it says your email isn't confirmed, sign up again for a new link.",
  failed: "Your email is confirmed, but that link couldn't sign you in on this browser. Sign in below.",
};

export function LoginNotice() {
  const reason = useSearchParams().get("confirm");
  const text = reason ? NOTICES[reason] : undefined;
  if (!text) return null;
  return (
    <p className="login__notice" role="status">
      {text}
    </p>
  );
}
