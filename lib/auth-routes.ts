/** Where signed-in merchants land, and where signed-out visitors are sent. */
export const HOME_PATH = "/dashboard";
export const LOGIN_PATH = "/login";
export const SIGNUP_PATH = "/signup";
/** Where the confirmation email's link lands (app/auth/callback/route.ts). */
export const AUTH_CALLBACK_PATH = "/auth/callback";

const PROTECTED_PREFIXES = [HOME_PATH];

function underPrefix(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isProtectedPath(pathname: string) {
  return PROTECTED_PREFIXES.some((prefix) => underPrefix(pathname, prefix));
}

/**
 * The optimistic redirect proxy.ts makes before a page renders, or null to let
 * the request through. Pages still check the user themselves (see lib/merchant.ts);
 * this only saves a round trip.
 */
export function authRedirect(pathname: string, signedIn: boolean): string | null {
  if (!signedIn && isProtectedPath(pathname)) return LOGIN_PATH;
  if (signedIn && (underPrefix(pathname, LOGIN_PATH) || underPrefix(pathname, SIGNUP_PATH))) return HOME_PATH;
  return null;
}
