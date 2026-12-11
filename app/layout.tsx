import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import { DemoStrip } from "./ui/demo-strip";
import "./globals.css";

// latin-ext carries the naira sign (U+20A6).
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin", "latin-ext"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin", "latin-ext"],
});

export const metadata: Metadata = {
  title: "xCEPT",
  description: "QR checkout in test cNGN on BNB Smart Chain Testnet. Demo only: test tokens, no real money.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body>
        <div className="shell">
          <DemoStrip />
          {children}
        </div>
      </body>
    </html>
  );
}
