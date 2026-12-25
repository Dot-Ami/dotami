import type { Metadata } from "next";
import Link from "next/link";

import { NotBuilt, RecordsNote } from "@/components/records-note";
import { type Asked, first } from "@/lib/asked";
import { searchCharities } from "@/lib/charities/queries";
import { IN_THOUSANDS, TOO_HIGH } from "@/lib/charities/words";
import { formatDate } from "@/lib/dates";
import { isBuilt, searchNonprofits, searchOrganisations } from "@/lib/money/queries";
import { dollars } from "@/lib/money/rules";

export const metadata: Metadata = { title: "Search" };

/** How many of each list are shown, and how many are read to find those that aren't already in the list above them. */
const [SHOWN, READ] = [20, 200];

export default async function SearchPage({ searchParams }: { searchParams: Promise<Asked> }) {
  if (!isBuilt()) return <NotBuilt />;
  const q = (first((await searchParams).q) ?? "").slice(0, 100);
  const found = searchOrganisations(q);
  // Those already in the list above have their own page there.
  const [allCharities, allNonprofits] = [searchCharities(q, READ), searchNonprofits(q, READ)];
  const elsewhere = <T extends { slug: string | null }>(list: T[]) => list.filter((c) => !found.some((o) => o.slug === c.slug));
  const [charities, nonprofits] = [elsewhere(allCharities).slice(0, SHOWN), elsewhere(allNonprofits).slice(0, SHOWN)];
  // Said before anyone takes a short list for all there is.
  const more = <T extends { slug: string | null }>(list: T[]) => list.length === READ || elsewhere(list).length > SHOWN;
  // Looked up by its charity number, one of these can be in the payment records after all.
  const paid = charities.some((c) => c.slug);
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
        {found.length === 0 ? (charities.length + nonprofits.length > 0 ? (paid ? "Charities and non-profits" : "Nothing in the payment records") : "Nothing found") : `${found.length === 40 ? "First 40" : found.length} organisation${found.length === 1 ? "" : "s"}`} for &ldquo;{q}&rdquo;
      </h1>
      {found.length === 0 && paid ? null : found.length === 0 ? (
        <div className="max-w-2xl space-y-2">
          <p>That doesn&rsquo;t mean they were never paid. The records may spell the name differently, or use a numbered company. Try one word of the name.</p>
          <p>This looks up organisations only. We try to leave private people out, and leave out anyone paid less than $10,000 in all.</p>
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

      {charities.length > 0 && (
        <section>
          <h2 className="text-xl font-semibold">{found.length > 0 ? "Other charities" : "Charities"} with that name</h2>
          <p className="text-sm text-muted">Each filed a charity return with the federal tax agency at some time since 2014. That doesn&rsquo;t show it is still registered.</p>
          <ul className="mt-1 divide-y divide-line">
            {charities.map((c) => (
              <li key={c.bn} className="py-2">
                <Link href={`/charity/${c.bn}`}>{c.name}</Link>
                {c.city && <span className="text-muted"> · {c.city}</span>}
                {c.revenue !== null && c.ended && <span className="block text-sm">Took in {dollars(c.revenue)} in its year to {formatDate(c.ended)}{c.government ? `, ${dollars(c.government)} of it from governments` : ""}{c.tooHigh === "revenue" && `. ${TOO_HIGH.revenue}`}{c.inThousands && `. ${IN_THOUSANDS}`}</span>}
                {c.slug && <span className="block text-sm"><Link href={`/org/${c.slug}`}>What Alberta paid it</Link></span>}
              </li>
            ))}
          </ul>
          {more(allCharities) && <p className="text-sm text-muted">The {charities.length} largest. Add a word to narrow it.</p>}
        </section>
      )}

      {nonprofits.length > 0 && (
        <section>
          <h2 className="text-xl font-semibold">{found.length > 0 ? "Other non-profits" : "Non-profits"} with that name</h2>
          <p className="text-sm text-muted">From the province&rsquo;s own list, which shows whether each is still registered today and nothing about money.</p>
          <ul className="mt-1 divide-y divide-line">
            {nonprofits.map((n, i) => (
              <li key={i} className="py-2">
                {n.slug ? <Link href={`/org/${n.slug}`}>{n.name}</Link> : n.name}
                {n.city && <span className="text-muted"> · {n.city}</span>}
                <span className="block text-sm">
                  {n.kind}
                  {n.registered && `, registered ${formatDate(n.registered)}`}. {n.says}.
                </span>
              </li>
            ))}
          </ul>
          {more(allNonprofits) && <p className="text-sm text-muted">The first {nonprofits.length}. Add a word to narrow it.</p>}
        </section>
      )}
    </div>
  );
}
