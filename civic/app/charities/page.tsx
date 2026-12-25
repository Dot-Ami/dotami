import type { Metadata } from "next";
import Link from "next/link";

import { Bars } from "@/components/bars";
import { MoneyTabs } from "@/components/money-tabs";
import { NotBuilt, RecordsNote } from "@/components/records-note";
import { charityIncome, charityYears, mistyped, topCharities, topGifts } from "@/lib/charities/queries";
import { SAID_SO } from "@/lib/charities/words";
import { isBuilt } from "@/lib/money/queries";
import { dollars } from "@/lib/money/rules";

export const metadata: Metadata = { title: "Charities" };

export default async function CharitiesPage({ searchParams }: { searchParams: Promise<{ year?: string; public?: string }> }) {
  if (!isBuilt()) return <NotBuilt />;
  const params = await searchParams;
  const { years, full } = charityYears();
  const year = years.includes(Number(params.year)) ? Number(params.year) : full;
  const withPublic = params.public === "1";
  const income = year === null ? null : charityIncome(year, withPublic);
  if (year === null || !income) {
    return (
      <div className="space-y-4">
        <MoneyTabs here="charities" />
        <h1 className="text-2xl font-semibold">The charity files aren&rsquo;t on this computer yet</h1>
        <p>In the civic folder, run: npm run data</p>
      </div>
    );
  }
  const governments = income.federal + income.provincial + income.municipal + income.unsplit;
  const gifts = topGifts(year);
  const odd = mistyped(year, withPublic);
  const thousands = odd.filter((c) => c.how === "thousands");
  const high = odd.filter((c) => c.how === "revenue");
  const foundations = topCharities(year, "assets", withPublic, 15);
  // What charities own is only shown for these, so only a mistake among these is worth a note.
  const holdings = odd.filter((c) => c.how === "assets" && foundations.some((f) => f.bn === c.bn));
  return (
    <div className="space-y-10">
      <RecordsNote>{SAID_SO}</RecordsNote>
      <MoneyTabs here="charities" />
      <header>
        <h1 className="text-2xl font-semibold">What Alberta&rsquo;s charities said they took in, {year}</h1>
        <p className="mt-2 text-3xl font-semibold tabular-nums">{dollars(income.revenue)}</p>
        <p className="max-w-3xl">
          {income.count.toLocaleString("en-CA")} charities{withPublic ? "" : ", without those whose names show a school board, university, library board or other public body"}. {dollars(governments)} of it came from governments.
          {full !== null && year > full && " Not every charity had filed for this year when the files were downloaded, so these figures will grow."}
          {income.noTotal > 0 && ` ${income.noTotal.toLocaleString("en-CA")} more filed but left the total blank, and aren’t in this figure.`}
        </p>
        {thousands.length > 0 && (
          <p className="mt-2 max-w-3xl text-sm">
            Far too low for <Names of={thousands} />. It looks as if {thousands.length === 1 ? "its return" : "their returns"} for this year {thousands.length === 1 ? "was" : "were"} written in thousands of dollars. The figures here are as filed.
          </p>
        )}
        {high.length > 0 && (
          <p className="mt-2 max-w-3xl text-sm">
            Probably far too high for <Names of={high} />, which wrote {dollars(high.reduce((sum, c) => sum + (c.cents ?? 0), 0))} in all. Nothing else in {high.length === 1 ? "its return" : "their returns"} bears that out, so it looks mistyped. The figures here are as filed.
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-end gap-6">
          <form className="flex flex-wrap items-end gap-3">
            <label className="text-sm">
              Year their books closed
              <select name="year" defaultValue={year} className="mt-1 block rounded border border-line bg-card p-2">
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 py-2 text-sm">
              <input type="checkbox" name="public" value="1" defaultChecked={withPublic} /> Count public bodies too
            </label>
            <button className="rounded border border-line bg-card px-3 py-2">Show</button>
          </form>
          <form action="/money/search" role="search" className="flex min-w-64 flex-1 items-end gap-2">
            <label className="min-w-0 flex-1 text-sm">
              Look up a charity or non-profit
              <input name="q" required minLength={2} className="mt-1 block w-full rounded border border-line bg-card p-2" />
            </label>
            <button className="rounded border border-line bg-card px-3 py-2">Search</button>
          </form>
        </div>
      </header>

      <section>
        <h2 className="text-xl font-semibold">Where it came from</h2>
        <Bars
          caption="By the lines on the charity tax return. Money passed from one charity to another is counted at both."
          unit="Dollars"
          bars={[
            { label: "Provinces and territories", value: income.provincial },
            { label: "Federal government", value: income.federal },
            { label: "Towns, cities and regions", value: income.municipal },
            { label: "Governments, not split (small charities)", value: income.unsplit },
            { label: "Donations with a tax receipt", value: income.receipted },
            { label: "Other charities", value: income.charities },
            { label: "Everything else, such as fees, sales and investments", value: income.other },
          ].map((b) => ({ ...b, shown: dollars(b.value) }))}
        />
      </section>

      <section>
        <h2 className="text-xl font-semibold">Most money from governments</h2>
        <Bars caption="Pick one to see its years and its gifts." unit="Dollars" bars={topCharities(year, "government", withPublic).map((c) => ({ label: c.name, value: c.cents, shown: dollars(c.cents), href: `/charity/${c.bn}` }))} />
      </section>

      <section>
        <h2 className="text-xl font-semibold">Largest gifts from one charity to another</h2>
        <p className="max-w-3xl text-sm text-muted">With an Alberta charity at either end. Many are ordinary: a hospital&rsquo;s or university&rsquo;s own foundation raises money and hands it over. &ldquo;Related&rdquo; is the giver&rsquo;s own word on the form. Lists of gifts sent to the agency separately aren&rsquo;t published, so they aren&rsquo;t here. Nor is any gift over one and a half times all that its giver&rsquo;s own return says it spent or gave, since the two don&rsquo;t fit.</p>
        <ul className="mt-2 divide-y divide-line">
          {gifts.map((g, i) => (
            <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
              <span className="min-w-0">
                <Link href={`/charity/${g.from}`}>{g.fromName}</Link> gave to {g.to ? <Link href={`/charity/${g.to}`}>{g.toName}</Link> : g.toName}
                {g.related && <span className="text-sm text-muted"> (related)</span>}
                {g.formNames && <span className="block text-sm text-muted">The form names {g.formNames}, beside this charity&rsquo;s number</span>}
              </span>
              <span className="tabular-nums">{dollars(g.cents)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="text-xl font-semibold">Foundations holding the most</h2>
        {holdings.length > 0 && <p className="max-w-3xl text-sm">What <Names of={holdings} /> said {holdings.length === 1 ? "it owned looks" : "they owned looks"} mistyped, so read {holdings.length === 1 ? "its" : "their"} other years first.</p>}
        <Bars caption="Everything each foundation said it owned at the end of its year. Some is promised to a purpose, and the rules make a foundation spend a share each year." unit="Dollars" bars={foundations.map((c) => ({ label: c.name, value: c.cents, shown: dollars(c.cents), href: `/charity/${c.bn}` }))} />
      </section>
    </div>
  );
}

const Names = ({ of: list }: { of: { bn: string; name: string }[] }) =>
  list.map((c, i) => (
    <span key={c.bn}>
      {i > 0 && ", "}
      <Link href={`/charity/${c.bn}`}>{c.name}</Link>
    </span>
  ));
