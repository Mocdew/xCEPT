"use client";

import { useFormStatus } from "react-dom";

import { signOut } from "../login/actions";

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button
      className="btn btn--ghost btn--sm"
      type="submit"
      disabled={pending}
      aria-busy={pending || undefined}
    >
      <span className="btn__spinner btn__spinner--ink" aria-hidden="true" />
      <span className="btn__label">Sign out</span>
      {pending && <span className="sr-only">Signing out…</span>}
    </button>
  );
}

export function SignOutButton() {
  return (
    <form action={signOut}>
      <SubmitButton />
    </form>
  );
}
