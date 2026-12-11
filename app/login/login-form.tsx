"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from "react";

import { validateSignIn, type SignInFailure } from "@/lib/auth-errors";

import { signIn, type SignInState } from "./actions";

const initialState: SignInState = { error: null, email: "" };

export function LoginForm() {
  const [state, formAction, pending] = useActionState(signIn, initialState);
  const [email, setEmail] = useState(() => state.email);
  // Errors from this browser's own checks; server errors arrive in `state`.
  const [localError, setLocalError] = useState<SignInFailure | null>(null);
  // The server answer the user has since edited away, if any. A new answer is
  // a new object, so it shows again.
  const [dismissed, setDismissed] = useState<SignInState | null>(null);
  const serverError = dismissed === state ? null : state.error;

  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const formErrorRef = useRef<HTMLParagraphElement>(null);

  // A new server answer: put focus where the fix is.
  useEffect(() => {
    const err = state.error;
    if (!err) return;
    if (err.field === "email") emailRef.current?.focus();
    else if (err.field === "password") passwordRef.current?.select();
    else formErrorRef.current?.focus();
  }, [state]);

  const error = localError ?? serverError;
  const emailError = error?.field === "email" ? error.message : "";
  const passwordError = error?.field === "password" ? error.message : "";
  const formError = error?.field === "form" ? error.message : "";

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const invalid = validateSignIn(String(data.get("email") ?? "").trim(), String(data.get("password") ?? ""));
    setLocalError(invalid);
    setDismissed(state);
    if (invalid) {
      (invalid.field === "password" ? passwordRef : emailRef).current?.focus();
      return;
    }
    // Calling the action ourselves (not via <form action>) keeps what was typed
    // in the fields if sign-in fails.
    startTransition(() => formAction(data));
  }

  function clearErrors() {
    setLocalError(null);
    setDismissed(state);
  }

  return (
    <form className="login__form" action={formAction} onSubmit={onSubmit} noValidate>
      <div className="login__intro">
        <h1 className="login__title">Sign in to your shop</h1>
        <p className="login__lede">
          Watch customer payments land in your own wallet, each with a record anyone can check.
        </p>
      </div>

      <div className="field" data-invalid={!!emailError || undefined}>
        <label htmlFor="login-email">Email</label>
        <input
          ref={emailRef}
          id="login-email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="you@yourshop.ng"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            clearErrors();
          }}
          readOnly={pending}
          aria-invalid={!!emailError || undefined}
          aria-describedby={emailError ? "login-email-error" : undefined}
        />
        {emailError && (
          <p className="field__error" id="login-email-error">
            {emailError}
          </p>
        )}
      </div>

      <div className="field" data-invalid={!!passwordError || undefined}>
        <label htmlFor="login-password">Password</label>
        <input
          ref={passwordRef}
          id="login-password"
          name="password"
          type="password"
          autoComplete="current-password"
          onChange={clearErrors}
          readOnly={pending}
          aria-invalid={!!passwordError || undefined}
          aria-describedby={passwordError ? "login-password-error" : undefined}
        />
        {passwordError && (
          <p className="field__error" id="login-password-error">
            {passwordError}
          </p>
        )}
      </div>

      {formError && (
        <p className="form-error" role="alert" tabIndex={-1} ref={formErrorRef}>
          {formError}
        </p>
      )}

      <button
        className="btn btn--primary btn--block btn--md"
        type="submit"
        disabled={pending}
        aria-busy={pending || undefined}
      >
        <span className="btn__spinner" aria-hidden="true" />
        <span className="btn__label">Sign in</span>
        {pending && <span className="sr-only">Signing in…</span>}
      </button>
    </form>
  );
}
