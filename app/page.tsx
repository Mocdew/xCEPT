// The site's front door. Merchants land on their dashboard; anyone signed out
// is sent on to /login by the dashboard's own guard (proxy.ts and lib/merchant.ts).
// Customers never come here: their QR code opens /pay/{merchantId} directly.

import { redirect } from "next/navigation";
import { HOME_PATH } from "@/lib/auth-routes";

export default function Home() {
  redirect(HOME_PATH);
}
