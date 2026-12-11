"use server";

import { redirect } from "next/navigation";

import { describeSignUpError, validateSignUp, type SignUpFailure } from "@/lib/auth-errors";
import { HOME_PATH } from "@/lib/auth-routes";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

/** What the form typed (never the password), and how the last try went. */
export type SignUpState = {
  status: "idle" | "error";
  error: SignUpFailure | null;
  values: { name: string; area: string; email: string };
};

/**
 * Creates a merchant account. The shop name and area go in the user's
 * metadata, where the on_auth_user_created trigger reads them to make the
 * merchant row. The new merchant is signed in at once and lands on the
 * dashboard, which needs "Confirm email" off in Supabase (supabase/README.md).
 */
export async function signUp(_prev: SignUpState, formData: FormData): Promise<SignUpState> {
  const values = {
    name: String(formData.get("name") ?? "").trim(),
    area: String(formData.get("area") ?? "").trim(),
    email: String(formData.get("email") ?? "").trim(),
  };
  const password = String(formData.get("password") ?? "");

  const invalid = validateSignUp({ ...values, password });
  if (invalid) return { status: "error", error: invalid, values };

  if (!getSupabasePublicEnv()) {
    console.error("[signup] NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not set");
    return { status: "error", error: { field: "form", message: "Sign-up isn't set up on this server yet." }, values };
  }

  let signedIn = false;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signUp({
      email: values.email,
      password,
      options: {
        data: { name: values.name, ...(values.area ? { area: values.area } : {}) },
      },
    });
    if (error) {
      // Code and status only: never the email or password.
      console.error(`[signup] sign-up failed: ${error.code ?? error.name} (${error.status ?? "no status"})`);
      return { status: "error", error: describeSignUpError(error), values };
    }
    signedIn = !!data.session;
  } catch (err) {
    console.error(`[signup] sign-up threw: ${err instanceof Error ? err.name : "unknown"}`);
    return { status: "error", error: describeSignUpError({ name: "AuthRetryableFetchError" }), values };
  }

  if (signedIn) redirect(HOME_PATH);
  // No session means Supabase wants the email confirmed first, which this app
  // doesn't do. The account may exist but can't sign in until it's confirmed.
  console.error("[signup] no session after sign-up: turn Confirm email off in Supabase");
  return {
    status: "error",
    error: {
      field: "form",
      message: "Sign-up isn't finished on this server: it's waiting on an email confirmation this demo doesn't send. Ask whoever runs the demo.",
    },
    values,
  };
}
