import type { Metadata } from "next";
import Link from "next/link";

import { NotBuilt, RecordsNote } from "@/components/records-note";
import { isBuilt, searchOrganisations } from "@/lib/money/queries";
import { dollars } from "@/lib/money/rules";

export const metadata: Metadata = { title: "Search" };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  if (!isBuilt()) return <NotBuilt />;
  const q = ((await searchParams).q ?? "").slice(0, 100);
  const found = searchOrganisations(q);
  return (
    <div className="space-y-6">
      <RecordsNote />
      <form role="search" className="flex gap-2">
        <label htmlFor="q" className="sr-only">
          Look up an organisation
        </label>
        <input id="q" name="q" defaultValue={q} required minLength={2} className="min-w-0 flex-1 rounded border border-line bg-card px-3 py-2" />
        <button className="rounded border border-line bg-card px-4 py-2">Search</button>
      </form>
      <h1 className="text-2xl font-semibold">
        {found.length === 0 ? "Nothing found" : `${found.length === 40 ? "First 40" : found.length} organisation${found.length === 1 ? "" : "s"}`} for &ldquo;{q}&rdquo;
      </h1>
      {found.length === 0 ? (
        <div className="max-w-2xl space-y-2">
          <p>That doesn&rsquo;t mean they were never paid. The records may spell the name differently, or use a numbered company. Try one word of the name.</p>
          <p>This looks up organisations only. Private people are never listed here, and anyone paid less than $10,000 in all isn&rsquo;t either.</p>
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {found.map((o) => (
            <li key={o.slug} className="py-3">
              <Link href={`/org/${o.slug}`} className="font-semibold">
                {o.name}
              </Link>
              {o.city && <span className="text-muted"> · {o.city}</span>}
              {o.also && <span className="block text-sm text-muted">Also written {o.also}</span>}
              <span className="block text-sm">
                {[o.grants_cents ? `${dollars(o.grants_cents)} in Alberta grants` : "", o.sole_count ? `${dollars(o.sole_cents)} in ${o.sole_count} Alberta contracts without competition` : "", o.paid_cents ? `${dollars(o.paid_cents)} paid by Alberta departments` : "", o.federal_cents ? `${dollars(o.federal_cents)} in federal contracts` : ""]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
