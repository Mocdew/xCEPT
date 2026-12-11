import { NextResponse, type NextRequest } from "next/server";

import { HOME_PATH, LOGIN_PATH } from "@/lib/auth-routes";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

/**
 * Where the sign-up confirmation email's link lands. Supabase has already
 * confirmed the email by then; this swaps the one-time code for a session
 * and opens the dashboard. If that can't happen here (the link was opened in
 * another browser, or it ran out), the email is usually still confirmed, so
 * /login says to sign in.
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const failed = (reason: "expired" | "failed") =>
    NextResponse.redirect(new URL(`${LOGIN_PATH}?confirm=${reason}`, request.url));

  if (url.searchParams.get("error_code") === "otp_expired") return failed("expired");
  if (!code || !getSupabasePublicEnv()) return failed("failed");

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      console.error(`[auth/callback] exchange failed: ${error.code ?? error.name} (${error.status ?? "no status"})`);
      return failed("failed");
    }
  } catch (err) {
    console.error(`[auth/callback] exchange threw: ${err instanceof Error ? err.name : "unknown"}`);
    return failed("failed");
  }
  return NextResponse.redirect(new URL(HOME_PATH, request.url));
}
