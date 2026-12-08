import type { Metadata } from "next";
import { Onest } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";

const onest = Onest({
  subsets: ["latin"],
  variable: "--font-onest",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SPARTA Alpha Agent — Sports & Solana On-Chain Catalyst Agent",
  description:
    "Autonomous market intelligence & Solana trading-prep agent powered by live CoinGecko API market and Solana DEX onchain data.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${onest.variable} dark`}>
      <body className="min-h-screen bg-[#07090F] text-slate-100 antialiased selection:bg-emerald-500/30 selection:text-emerald-200">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
