"use server";

import { redirect } from "next/navigation";

import { describeSignInError, validateSignIn, type SignInFailure } from "@/lib/auth-errors";
import { HOME_PATH, LOGIN_PATH } from "@/lib/auth-routes";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export type SignInState = { error: SignInFailure | null; email: string };

export async function signIn(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  const invalid = validateSignIn(email, password);
  if (invalid) return { error: invalid, email };

  if (!getSupabasePublicEnv()) {
    console.error("[login] NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not set");
    return { error: { field: "form", message: "Sign-in isn't set up on this server yet." }, email };
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      // Code and status only: never the email or password.
      console.error(`[login] sign-in failed: ${error.code ?? error.name} (${error.status ?? "no status"})`);
      return { error: describeSignInError(error), email };
    }
  } catch (err) {
    console.error(`[login] sign-in threw: ${err instanceof Error ? err.name : "unknown"}`);
    return { error: describeSignInError({ name: "AuthRetryableFetchError" }), email };
  }

  redirect(HOME_PATH);
}

export async function signOut() {
  if (getSupabasePublicEnv()) {
    const supabase = await createClient();
    // This device only; other signed-in devices stay signed in.
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) console.error(`[login] sign-out failed: ${error.code ?? error.name}`);
  }
  redirect(LOGIN_PATH);
}
