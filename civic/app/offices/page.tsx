import type { Metadata } from "next";

import { OfficeLine } from "@/components/office-list";
import { OfficeSearch } from "@/components/office-search";
import { NotBuilt } from "@/components/records-note";
import { formatDate } from "@/lib/dates";
import { departments } from "@/lib/money/queries";
import { ELSEWHERE } from "@/lib/roles/elsewhere";
import { coverage, hasOffices, hideSlips, ministerOn, ministersUntil } from "@/lib/roles/queries";
import { HOLDING_OFFICE } from "@/lib/roles/rules";

export const metadata: Metadata = { title: "Who held office" };

export default async function OfficesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!hasOffices()) return <NotBuilt />;
  const query = await searchParams;
  const [department, day] = [query.department, query.day].map((v) => (typeof v === "string" ? v : ""));
  const asked = department !== "" && /^\d{4}-\d{2}-\d{2}$/.test(day);
  const { ministers, message } = asked ? ministerOn(department, day) : { ministers: [], message: null };
  const exact = ministers.some((m) => m.title === "same");
  const slips = hideSlips();
  const list = departments();
  const { covers, leavesOut, cabinet } = coverage();
  return (
    <div className="space-y-8">
      <header className="max-w-3xl">
        <h1 className="text-2xl font-semibold">Who held which public office?</h1>
        <p className="mt-2">Look up who holds or held a public office in Alberta, or find which minister answered for a department on a day. Holding the office doesn&rsquo;t mean they approved a payment.</p>
      </header>

      <OfficeSearch />

      <section id="minister" aria-labelledby="by-day" className="rounded border border-line bg-card p-4">
        <h2 id="by-day" className="text-xl font-semibold">
          Find the minister on a day
        </h2>
        <form action="/offices#minister" className="mt-2 flex flex-wrap items-end gap-2">
          <label className="block text-sm">
            Department
            <select name="department" defaultValue={department} required className="mt-1 block max-w-full rounded border border-line bg-card p-2 text-base">
              <option value="">Pick one</option>
              {(department && !list.includes(department) ? [department, ...list] : list).map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Day
            <input type="date" name="day" defaultValue={day} min="2014-04-01" max={ministersUntil() ?? undefined} required className="mt-1 block rounded border border-line bg-card p-2 text-base" />
          </label>
          <button type="submit" className="rounded border border-ink px-4 py-2 font-semibold">
            Find
          </button>
        </form>
        {asked && (
          <div className="mt-3" data-testid="minister-answer">
            {!cabinet ? (
              <p>The list of ministers isn&rsquo;t on this computer yet. Run: npm run data</p>
            ) : ministers.length === 0 ? (
              <p>{message}</p>
            ) : (
              <>
                {message && <p className="font-semibold">{message}</p>}
                <p className="text-sm">
                  Cabinet posts with {exact ? "the title" : "a title like"} &ldquo;{department}&rdquo; on {formatDate(day)}. A minister answers for a department. That doesn&rsquo;t mean they chose the supplier or saw the contract. {HOLDING_OFFICE}
                </p>
                <ul className="mt-2 space-y-3">
                  {ministers.map((m) => (
                    <li key={`${m.code}-${m.office}-${m.start}`}>
                      <span className="text-lg font-semibold">{m.name}</span>
                      {m.held === "maybe" && <span className="text-sm"> (perhaps: the record gives only the month or the year)</span>}
                      {exact && m.title === "similar" && <span className="text-sm"> (another post with a similar title)</span>}
                      <br />
                      <OfficeLine office={m} />
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section>
          <h2 className="text-xl font-semibold">Who is in the list</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {covers.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </section>
        <section>
          <h2 className="text-xl font-semibold">Who isn&rsquo;t</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {leavesOut.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <p className="mt-2 text-sm">On purpose, we leave out donors, grant recipients, staff and candidates who lost, unless they also held an office listed here.</p>
        </section>
      </div>

      <section className="max-w-3xl">
        <h2 className="text-xl font-semibold">Look further yourself</h2>
        <p className="mt-1">These official lists are free to search, but their owners don&rsquo;t clearly allow copying, or a program can&rsquo;t reach them.</p>
        <ul className="mt-2 space-y-3">
          {ELSEWHERE.map((e) => (
            <li key={e.url}>
              <a href={e.url}>{e.title}</a>
              <span className="block text-sm">{e.how}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="max-w-3xl rounded border border-line bg-card p-4 text-sm">
        <h2 className="font-semibold">Is a record wrong, or should someone not be shown?</h2>
        <p className="mt-1">
          If a person is at risk, hide them first and sort out the rest after. Put their record code on its own line in <code>data/hidden-people.txt</code>. It works at once, here, in Claude&rsquo;s tools and in the MLA list on Have your say. Someone with two records has two codes, so
          look the name up again to check. A few lists have no numbers of their own, so a person whose name a list starts to spell another way needs hiding again: this page says when a line stops matching.
        </p>
        <p className="mt-2">
          If the official page is wrong, its publisher can fix it. Then run <code>npm run data:offices</code> to read the lists again, which takes about half an hour. This prototype runs on one computer, so there is no public inbox yet.
        </p>
        {slips > 0 && (
          <p className="mt-2 font-semibold" role="alert">
            {slips === 1 ? "One line" : `${slips} lines`} in data/hidden-people.txt {slips === 1 ? "hides" : "hide"} nobody. Check the code against the one shown under the person&rsquo;s name.
          </p>
        )}
      </section>
    </div>
  );
}
