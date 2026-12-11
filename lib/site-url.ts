/**
 * The public origin customers' phones open, for the QR code: NEXT_PUBLIC_SITE_URL,
 * else the Vercel production domain, else http://localhost:3000 in development.
 * Null when none applies (a production build with nothing set), so the QR card
 * can say so rather than encode a link that goes nowhere.
 */
export function getSiteUrl(
  env: Record<string, string | undefined> = {
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    VERCEL_PROJECT_PRODUCTION_URL: process.env.VERCEL_PROJECT_PRODUCTION_URL,
    NODE_ENV: process.env.NODE_ENV,
  },
): string | null {
  const explicit = normalise(env.NEXT_PUBLIC_SITE_URL);
  if (explicit) return explicit;
  const vercel = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return normalise(`https://${vercel}`);
  if (env.NODE_ENV !== "production") return "http://localhost:3000";
  return null;
}

function normalise(raw: string | undefined): string | null {
  const value = raw?.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    // Keep any base path, drop a trailing slash, query and hash.
    return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
}

/** The customer's pay page for one merchant. */
export function payUrl(siteUrl: string, merchantId: string): string {
  return `${siteUrl}/pay/${encodeURIComponent(merchantId)}`;
}
