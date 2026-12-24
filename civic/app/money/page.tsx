import type { Metadata } from "next";
import Link from "next/link";

import { Bars } from "@/components/bars";
import { Caution } from "@/components/caution";
import { MoneyTabs } from "@/components/money-tabs";
import { NotBuilt, RecordsNote } from "@/components/records-note";
import { issueLabel, issuesFor } from "@/lib/money/known-issues";
import { byYear, grantParts, isBuilt, ministries, topRecipients, yearLabel, years } from "@/lib/money/queries";
import { dollars } from "@/lib/money/rules";

export const metadata: Metadata = { title: "Follow the money" };

export default async function MoneyPage({ searchParams }: { searchParams: Promise<{ year?: string; public?: string }> }) {
  if (!isBuilt()) return <NotBuilt />;
  const params = await searchParams;
  const all = years();
  // The newest year is still being paid out, so the page opens on the last complete one.
  const year = all.includes(Number(params.year)) ? Number(params.year) : (all[1] ?? all[0]);
  const withPublic = params.public === "1";
  const parts = grantParts(year);
  const unfinished = year === all[0];
  return (
    <div className="space-y-10">
      <RecordsNote>These are grants: money departments hand to others to run something. Pay, purchases and what health bodies and schools spend are not here.</RecordsNote>
      <MoneyTabs here="grants" />
      <header>
        <h1 className="text-2xl font-semibold">Where Alberta&rsquo;s grant money went, {yearLabel(year)}</h1>
        <p className="mt-2 text-3xl font-semibold tabular-nums">
          {dollars(parts.all.cents)}
          {unfinished && <span className="ml-2 text-base font-normal text-muted">so far: this year isn&rsquo;t over</span>}
        </p>
        <div className="mt-4 flex flex-wrap items-end gap-6">
          <form className="flex items-end gap-2">
            {withPublic && <input type="hidden" name="public" value="1" />}
            <label className="text-sm">
              Year (April to March)
              <select name="year" defaultValue={year} className="mt-1 block rounded border border-line bg-card p-2">
                {all.map((y) => (
                  <option key={y} value={y}>
                    {yearLabel(y)}
                  </option>
                ))}
              </select>
            </label>
            <button className="rounded border border-line bg-card px-3 py-2">Show</button>
          </form>
          <form action="/money/search" role="search" className="flex min-w-64 flex-1 items-end gap-2">
            <label className="min-w-0 flex-1 text-sm">
              Look up an organisation
              <input name="q" required minLength={2} className="mt-1 block w-full rounded border border-line bg-card p-2" />
            </label>
            <button className="rounded border border-line bg-card px-3 py-2">Search</button>
          </form>
        </div>
      </header>

      <Caution issues={issuesFor({ year })} />

      <section>
        <h2 className="text-xl font-semibold">Who got it</h2>
        <Bars
          caption={`Every grant dollar of ${yearLabel(year)}, by what the government's file says about who was paid.`}
          unit="Dollars"
          bars={[
            { label: "Organisations named in the file", value: parts.organisations.cents, shown: dollars(parts.organisations.cents) },
            { label: "Nobody named: paid in one lump", value: parts.unnamed.cents, gap: parts.unnamed.cents, shown: dollars(parts.unnamed.cents) },
            { label: "People, and names we couldn't tell from a person's (never shown)", value: parts.people.cents, shown: dollars(parts.people.cents) },
            { label: "Paid $100,000 or more under a name we couldn't place", value: parts.unsure.cents, shown: dollars(parts.unsure.cents) },
            { label: "Organisations paid under $10,000 in all", value: parts.small.cents, shown: dollars(parts.small.cents) },
          ]}
        />
        <p className="mt-3 max-w-3xl text-sm">
          The hatched money is mostly pooled payments, such as doctors&rsquo; fees and disability benefits. The province says it lists payments under the program&rsquo;s name when it withholds names to protect
          personal information. You can still ask what a program paid for: see <Link href="/say#access-request">asking for the records</Link>.
        </p>
        {parts.inside.cents > 0 && (
          <p className="mt-2 max-w-3xl text-sm">
            {dollars(parts.inside.cents)} of the money to named organisations moved inside the provincial government, such as to one of its own funds. It may be counted again when the fund pays it out.
          </p>
        )}
      </section>

      <section>
        <h2 className="text-xl font-semibold">By ministry</h2>
        <Bars
          caption="Pick a ministry to see its programs and who they paid."
          unit="Dollars"
          bars={ministries(year).map((m) => ({ label: m.ministry, value: m.cents, gap: Math.max(0, m.unnamed), shown: dollars(m.cents), href: `/money/ministry?name=${encodeURIComponent(m.ministry)}&year=${year}` }))}
        />
      </section>

      <section>
        <h2 className="text-xl font-semibold">Largest recipients{withPublic ? "" : ", leaving out public bodies"}</h2>
        <p className="text-sm text-muted">
          {withPublic ? "Health bodies, school boards, cities and universities included." : "Health bodies, school boards, cities, First Nations and universities get most grant money and are left out here, as far as their names show it."}{" "}
          <Link href={`/money?year=${year}${withPublic ? "" : "&public=1"}`}>{withPublic ? "Leave them out" : "Include them"}</Link>. Size alone says nothing about whether it was well spent.
        </p>
        <Bars
          caption=""
          unit="Dollars"
          bars={topRecipients({ year, publicBodies: withPublic, limit: 20 }).map((o) => ({ label: o.name, value: o.cents, shown: dollars(o.cents), href: o.slug ? `/org/${o.slug}` : undefined }))}
        />
      </section>

      <section>
        <h2 className="text-xl font-semibold">Year by year</h2>
        <Bars
          caption="All grants in the file. The newest year is only part done. Not adjusted for prices or population, and ministries were reorganised several times."
          unit="Dollars"
          bars={byYear().map((y) => ({ label: `${yearLabel(y.year)}${y.year === all[0] ? " (so far)" : issueLabel({ year: y.year })}`, value: y.cents, shown: dollars(y.cents), href: `/money?year=${y.year}` }))}
        />
      </section>
    </div>
  );
}
