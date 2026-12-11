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

// ---------------------------------------------------------------------------
// Sign-up
// ---------------------------------------------------------------------------

export type SignUpField = "name" | "area" | "email" | "password" | "form";
export type SignUpFailure = { field: SignUpField; message: string };
export type SignUpInput = { name: string; area: string; email: string; password: string };

/** Same limits as the merchants table (name 1–80, area up to 80). */
export const SHOP_NAME_MAX = 80;
export const AREA_MAX = 80;
/** Supabase's default minimum is 6; ask for 8. */
export const PASSWORD_MIN = 8;

/** The sign-up form's checks, in the browser and again on the server. First problem wins, top to bottom. */
export function validateSignUp({ name, area, email, password }: SignUpInput): SignUpFailure | null {
  if (!name) return { field: "name", message: "Enter your shop's name." };
  if (name.length > SHOP_NAME_MAX) return { field: "name", message: `Keep the name to ${SHOP_NAME_MAX} characters.` };
  if (area.length > AREA_MAX) return { field: "area", message: `Keep the area to ${AREA_MAX} characters.` };
  const emailProblem = validateSignIn(email, "x");
  if (emailProblem) return emailProblem;
  if (!password) return { field: "password", message: "Choose a password." };
  if (password.length < PASSWORD_MIN) {
    return { field: "password", message: `Use at least ${PASSWORD_MIN} characters.` };
  }
  return null;
}

/** A sign-up error in words a shop owner can act on. Never echoes the password. */
export function describeSignUpError(error: AuthErrorLike): SignUpFailure {
  switch (error.code) {
    case "user_already_exists":
    case "email_exists":
      return { field: "email", message: "That email already has a shop. Sign in instead." };
    case "weak_password":
      return {
        field: "password",
        message: "That password is too easy to guess. Use a longer one with letters and numbers.",
      };
    case "email_address_invalid":
      return { field: "email", message: "That email address can't be used. Try another." };
    case "signup_disabled":
    case "email_provider_disabled":
      return {
        field: "form",
        message: "New shops can't sign up on this demo right now. Ask whoever runs it for an account.",
      };
    case "over_email_send_rate_limit":
      return {
        field: "form",
        message: "Too many confirmation emails went out just now. Wait a while, or ask whoever runs the demo to add you.",
      };
    case "over_request_rate_limit":
      return { field: "form", message: "Too many attempts. Wait a minute, then try again." };
  }
  if (error.status === 429) return { field: "form", message: "Too many attempts. Wait a minute, then try again." };
  if (error.name === "AuthRetryableFetchError" || !error.status) {
    return { field: "form", message: "Couldn't reach the sign-up service. Check your connection and try again." };
  }
  return { field: "form", message: "Sign-up didn't work. Try again in a moment." };
}
