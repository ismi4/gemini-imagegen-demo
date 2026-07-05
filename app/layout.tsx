import "./globals.css";
import type { Metadata } from "next";
import Link from "next/link";
import CreditBadge from "@/components/CreditBadge";

export const metadata: Metadata = {
  title: "ShotGrid — parallel AI shots demo",
  description: "Upload one photo, get 9 angles of the same character. Parallel generation demo.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="border-b border-neutral-800">
          <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
            <Link href="/" className="text-lg font-semibold tracking-tight">
              Shot<span className="text-indigo-400">Grid</span>
            </Link>
            <CreditBadge />
          </div>
        </header>
        <main className="mx-auto max-w-5xl px-6 py-10">{children}</main>
      </body>
    </html>
  );
}
