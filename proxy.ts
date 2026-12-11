import type { NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/proxy";

// Next.js 16: Proxy (formerly Middleware). Runs before every matched request.
export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // Every page, except static files, images and /api/pay (public, sessionless,
    // and it should not wait on an auth round trip).
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|api/pay(?:/|$)|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
