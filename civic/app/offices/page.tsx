import type { Metadata } from "next";

import { OfficeLine } from "@/components/office-list";
import { OfficeSearch } from "@/components/office-search";
import { NotBuilt } from "@/components/records-note";
import { formatDate } from "@/lib/dates";
import { departments } from "@/lib/money/queries";
import { ELSEWHERE } from "@/lib/roles/elsewhere";
import { coverage, hasOffices, ministerOn } from "@/lib/roles/queries";
import { HOLDING_OFFICE, NO_MINISTER, SIMILAR_TITLE } from "@/lib/roles/rules";
import { today } from "@/lib/today";

export const metadata: Metadata = { title: "Who held office" };

export default async function OfficesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!hasOffices()) return <NotBuilt />;
  const query = await searchParams;
  const [department, day] = [query.department, query.day].map((v) => (typeof v === "string" ? v : ""));
  const asked = department !== "" && /^\d{4}-\d{2}-\d{2}$/.test(day);
  const ministers = asked ? ministerOn(department, day) : [];
  const list = departments();
  const { covers, leavesOut, cabinet } = coverage();
  return (
    <div className="space-y-8">
      <header className="max-w-3xl">
        <h1 className="text-2xl font-semibold">Who held which public office?</h1>
        <p className="mt-2">Every payment was somebody&rsquo;s job to approve. Look up a person in public office, or find the minister in charge on the day a contract started.</p>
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
            <input type="date" name="day" defaultValue={day} min="2014-04-01" max={today()} required className="mt-1 block rounded border border-line bg-card p-2 text-base" />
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
              <p>{NO_MINISTER}</p>
            ) : (
              <>
                {ministers[0].title === "similar" && <p className="font-semibold">{SIMILAR_TITLE}</p>}
                <p className="text-sm">
                  Cabinet posts with {ministers[0].title === "same" ? "the title" : "a title like"} &ldquo;{department}&rdquo; on {formatDate(day)}. A minister answers for a department. That doesn&rsquo;t mean they chose the supplier or saw the contract. {HOLDING_OFFICE}
                </p>
                <ul className="mt-2 space-y-3">
                  {ministers.map((m) => (
                    <li key={`${m.code}-${m.office}-${m.start}`}>
                      <span className="text-lg font-semibold">{m.name}</span>
                      {m.held === "maybe" && <span className="text-sm"> (perhaps: the record gives only the month or the year)</span>}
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
          <p className="mt-2 text-sm">We leave out donors, grant recipients, staff and candidates who lost on purpose: they never took public office.</p>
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
          If the official page is wrong, its publisher can fix it, and downloading again brings the fix here. If a person is at risk, hide them first and ask questions later: put the record code on its own line in <code>data/hidden-people.txt</code>.
          It works at once and stays after new downloads. This prototype runs on one computer, so there is no public inbox yet.
        </p>
      </section>
    </div>
  );
}
