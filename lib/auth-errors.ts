/** The parts of a Supabase AuthError we look at. */
export type AuthErrorLike = { code?: string | null; status?: number | null; name?: string | null };

export type SignInFailure = { field: "email" | "password" | "form"; message: string };

/**
 * A sign-in error in words a shop owner can act on. Never echoes the
 * password, and never says whether the email exists.
 */
export function describeSignInError(error: AuthErrorLike): SignInFailure {
  switch (error.code) {
    case "invalid_credentials":
      return {
        field: "password",
        message: "That email and password don't match. Check both and try again.",
      };
    case "email_not_confirmed":
      return {
        field: "email",
        message: "This email isn't confirmed yet. Use the link in the confirmation email, or ask whoever set up the demo to confirm it.",
      };
    case "user_banned":
      return { field: "form", message: "This account is switched off. Ask whoever set up the demo." };
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return { field: "form", message: "Too many attempts. Wait a minute, then try again." };
  }
  if (error.status === 429) {
    return { field: "form", message: "Too many attempts. Wait a minute, then try again." };
  }
  if (error.name === "AuthRetryableFetchError" || !error.status) {
    return { field: "form", message: "Couldn't reach the sign-in service. Check your connection and try again." };
  }
  return { field: "form", message: "Sign-in didn't work. Try again in a moment." };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Same checks as the form makes in the browser, repeated on the server. */
export function validateSignIn(email: string, password: string): SignInFailure | null {
  if (!email) return { field: "email", message: "Enter your email." };
  if (!EMAIL.test(email)) return { field: "email", message: "Enter an email like name@yourshop.ng." };
  if (!password) return { field: "password", message: "Enter your password." };
  return null;
}
