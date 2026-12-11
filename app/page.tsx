// The site's front door: straight to the demo shop's dashboard (there's no sign-in).
// Customers never come here: their QR code opens /pay/{merchantId} directly.

import { redirect } from "next/navigation";

export default function Home() {
  redirect("/dashboard");
}
