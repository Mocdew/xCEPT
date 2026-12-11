"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { describeSignUpError, validateSignUp, type SignUpFailure } from "@/lib/auth-errors";
import { AUTH_CALLBACK_PATH, HOME_PATH } from "@/lib/auth-routes";
import { getSiteUrl } from "@/lib/site-url";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

/** What the form typed (never the password), and how the last try went. */
export type SignUpState = {
  status: "idle" | "error" | "check-email";
  error: SignUpFailure | null;
  values: { name: string; area: string; email: string };
};

/**
 * Creates a merchant account. The shop name and area go in the user's
 * metadata, where the on_auth_user_created trigger reads them to make the
 * merchant row. With "Confirm email" off in Supabase the new merchant is
 * signed in at once and lands on the dashboard; with it on they get a link
 * that finishes at /auth/callback.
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
        emailRedirectTo: `${await origin()}${AUTH_CALLBACK_PATH}`,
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
  // Email confirmation is on. Supabase answers the same way for an email that
  // already has an account, so the page doesn't say which it was.
  return { status: "check-email", error: null, values };
}

/**
 * The origin the confirmation link should come back to: the one this form
 * was opened on (so a dev server on :3001 works), else the site URL.
 * Supabase only follows it if it's in Authentication → URL Configuration.
 */
async function origin(): Promise<string> {
  const h = await headers();
  const fromRequest = h.get("origin");
  if (fromRequest && /^https?:\/\/[^/]+$/.test(fromRequest)) return fromRequest;
  return getSiteUrl() ?? "";
}
