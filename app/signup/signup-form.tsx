"use client";

import Link from "next/link";
import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type InputHTMLAttributes,
} from "react";

import {
  AREA_MAX,
  PASSWORD_MIN,
  SHOP_NAME_MAX,
  validateSignUp,
  type SignUpFailure,
  type SignUpField,
} from "@/lib/auth-errors";
import { LOGIN_PATH } from "@/lib/auth-routes";

import { signUp, type SignUpState } from "./actions";

const initialState: SignUpState = { status: "idle", error: null, values: { name: "", area: "", email: "" } };

type TextField = "name" | "area" | "email";

/** Puts focus where the fix is; a password is selected so it can be retyped. */
function focusField(field: Exclude<SignUpField, "form">) {
  const input = document.getElementById(`signup-${field}`);
  if (!(input instanceof HTMLInputElement)) return;
  input.focus();
  if (field === "password") input.select();
}

export function SignUpForm() {
  const [state, formAction, pending] = useActionState(signUp, initialState);
  const [values, setValues] = useState(state.values);
  // Errors from this browser's own checks; server errors arrive in `state`.
  const [localError, setLocalError] = useState<SignUpFailure | null>(null);
  // The server answer the user has since edited away, if any.
  const [dismissed, setDismissed] = useState<SignUpState | null>(null);
  const serverError = dismissed === state ? null : state.error;

  const formErrorRef = useRef<HTMLParagraphElement>(null);
  const doneRef = useRef<HTMLHeadingElement>(null);

  // A new server answer: put focus where the fix is, or on the next step.
  useEffect(() => {
    if (state.status === "check-email") {
      doneRef.current?.focus();
      return;
    }
    const err = state.error;
    if (!err) return;
    if (err.field === "form") formErrorRef.current?.focus();
    else focusField(err.field);
  }, [state]);

  const error = localError ?? serverError;
  const messageFor = (field: SignUpField) => (error?.field === field ? error.message : "");
  const formError = messageFor("form");

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const read = (k: string) => String(data.get(k) ?? "");
    const invalid = validateSignUp({
      name: read("name").trim(),
      area: read("area").trim(),
      email: read("email").trim(),
      password: read("password"),
    });
    setLocalError(invalid);
    setDismissed(state);
    if (invalid) {
      if (invalid.field !== "form") focusField(invalid.field);
      return;
    }
    // Calling the action ourselves keeps what was typed if sign-up fails.
    startTransition(() => formAction(data));
  }

  function edit(field: TextField, value: string) {
    setValues((v) => ({ ...v, [field]: value }));
    setLocalError(null);
    setDismissed(state);
  }

  if (state.status === "check-email") {
    return (
      <div className="login__form">
        <div className="login__intro">
          <h1 className="login__title" tabIndex={-1} ref={doneRef}>
            Check your email
          </h1>
          <p className="login__lede">
            If <strong>{state.values.email}</strong> is new to xCEPT, a confirmation link is on its way. Open it in this
            browser and your dashboard opens, ready to connect MetaMask.
          </p>
        </div>
        <p className="helper">
          Nothing after a few minutes? Check spam, or ask whoever runs the demo. Already have a shop?{" "}
          <Link href={LOGIN_PATH}>Sign in</Link>
        </p>
      </div>
    );
  }

  const field = (
    name: TextField,
    label: string,
    props: InputHTMLAttributes<HTMLInputElement>,
    hint?: string,
  ) => {
    const message = messageFor(name);
    const describedBy = [hint ? `signup-${name}-hint` : null, message ? `signup-${name}-error` : null]
      .filter(Boolean)
      .join(" ");
    return (
      <div className="field" data-invalid={!!message || undefined}>
        <label htmlFor={`signup-${name}`}>{label}</label>
        <input
          id={`signup-${name}`}
          name={name}
          value={values[name]}
          onChange={(e) => edit(name, e.target.value)}
          readOnly={pending}
          aria-invalid={!!message || undefined}
          aria-describedby={describedBy || undefined}
          {...props}
        />
        {hint && (
          <p className="field__hint" id={`signup-${name}-hint`}>
            {hint}
          </p>
        )}
        {message && (
          <p className="field__error" id={`signup-${name}-error`}>
            {message}
          </p>
        )}
      </div>
    );
  };

  const passwordError = messageFor("password");

  return (
    <form className="login__form" action={formAction} onSubmit={onSubmit} noValidate>
      <div className="login__intro">
        <h1 className="login__title">Open your shop</h1>
        <p className="login__lede">
          Take test cNGN payments by QR code and watch each one land in your own wallet. Test tokens only, no real money.
        </p>
      </div>

      {field(
        "name",
        "Shop name",
        { type: "text", autoComplete: "organization", placeholder: "Mama T's Kitchen", maxLength: SHOP_NAME_MAX },
        "Customers see it when they scan your QR code.",
      )}
      {field("area", "Area (optional)", {
        type: "text",
        autoComplete: "address-level2",
        placeholder: "Yaba, Lagos",
        maxLength: AREA_MAX,
      })}
      {field("email", "Email", {
        type: "email",
        autoComplete: "email",
        inputMode: "email",
        placeholder: "you@yourshop.ng",
      })}

      <div className="field" data-invalid={!!passwordError || undefined}>
        <label htmlFor="signup-password">Password</label>
        <input
          id="signup-password"
          name="password"
          type="password"
          autoComplete="new-password"
          onChange={() => {
            setLocalError(null);
            setDismissed(state);
          }}
          readOnly={pending}
          aria-invalid={!!passwordError || undefined}
          aria-describedby={passwordError ? "signup-password-error" : "signup-password-hint"}
        />
        {/* The error takes the hint's place, so the rule isn't said twice. */}
        {passwordError ? (
          <p className="field__error" id="signup-password-error">
            {passwordError}
          </p>
        ) : (
          <p className="field__hint" id="signup-password-hint">
            At least {PASSWORD_MIN} characters.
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
        <span className="btn__label">Open my shop</span>
        {pending && <span className="sr-only">Opening your shop…</span>}
      </button>
    </form>
  );
}
