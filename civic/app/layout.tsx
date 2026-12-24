import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";

import { ClearButton } from "@/components/clear-button";
import { SiteNav } from "@/components/site-nav";

import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Civic Trace: follow Alberta's public money", template: "%s · Civic Trace" },
  description: "Follow public money in Alberta, ask fair questions about it, and have a say. Unofficial prototype built on government open data.",
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Render every page per request, so middleware.ts's per-request CSP nonce reaches Next's scripts.
  await connection();
  return (
    <html lang="en-CA">
      <body className="min-h-screen">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-card focus:p-2">
          Skip to content
        </a>
        <header className="border-b border-line bg-card">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3">
            <Link href="/" className="font-semibold text-ink no-underline">
              Civic Trace <span className="font-normal text-muted">· Alberta, prototype</span>
            </Link>
            <SiteNav />
          </div>
        </header>
        <main id="main" className="mx-auto max-w-5xl px-4 py-6">
          {children}
        </main>
        <footer className="mx-auto max-w-5xl space-y-2 border-t border-line px-4 py-6 text-sm text-muted">
          <p>
            Not a government site, and not endorsed by one. Contains information licensed under the{" "}
            <a href="https://open.alberta.ca/licence">Open Government Licence – Alberta</a> and the{" "}
            <a href="https://open.canada.ca/en/open-government-licence-canada">Open Government Licence – Canada</a>. MLA records &copy; <a href="https://www.assembly.ab.ca">Legislative Assembly of Alberta</a>, for personal or public non-commercial use.
          </p>
          <p>
            Not legal advice. A pattern here is a question, never proof that anyone did wrong. <Link href="/data">Where the numbers come from</Link>
          </p>
          <ClearButton />
        </footer>
      </body>
    </html>
  );
}
