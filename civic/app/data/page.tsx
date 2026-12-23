import type { Metadata } from "next";

import { NotBuilt, RecordsNote } from "@/components/records-note";
import { formatDate } from "@/lib/dates";
import { KNOWN_ISSUES } from "@/lib/money/known-issues";
import { isBuilt, quality, sources, yearLabel } from "@/lib/money/queries";
import { dollars } from "@/lib/money/rules";

export const metadata: Metadata = { title: "Where the numbers come from" };

const percent = (share: number, digits = 1) => `${(share * 100).toFixed(digits)}%`;
const n = (value: number) => value.toLocaleString("en-CA");

export default function DataPage() {
  if (!isBuilt()) return <NotBuilt />;
  const q = quality()!;
  const files = sources();
  const yearly = files.filter((s) => s.id.startsWith("ab-grants"));
  return (
    <div className="max-w-3xl space-y-8">
      <RecordsNote />
      <header>
        <h1 className="text-2xl font-semibold">Where the numbers come from, and how far to trust them</h1>
      </header>

      <section>
        <h2 className="text-xl font-semibold">What was read</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>{n(q.rows.grants)} Alberta grant payments since April 2014</li>
          <li>
            {n(q.rows.soleSource)} Alberta contracts given without competition ({n(q.rows.duplicates)} exact repeats left out)
          </li>
          <li>{n(q.rows.federal)} lines on federal contracts with suppliers in Alberta</li>
          {q.rows.unreadable > 0 && <li>{n(q.rows.unreadable)} lines had no readable amount, year or date and were left out</li>}
        </ul>
      </section>

      <section>
        <h2 className="text-xl font-semibold">Faults we found in the files</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {KNOWN_ISSUES.map((k) => (
            <li key={`${k.ministry}-${k.year}`}>
              {k.ministry}, {yearLabel(k.year)}: {k.text}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="text-xl font-semibold">People&rsquo;s names</h2>
        <p className="mt-1">
          The grant files name hundreds of thousands of private people, such as students with scholarships. We drop a name while reading the file unless it is clearly an organisation&rsquo;s. {n(q.names.withheld)} of {n(q.names.distinct)}{" "}
          names were dropped. Their payments, {dollars(q.grantCents.people)} in all, still count in the totals.
        </p>
        <p className="mt-1">
          A firm that carries its owner&rsquo;s name is still a firm, so you can look it up. But we leave its name out of questions and ranked lists when it is small, or one professional&rsquo;s own corporation.
        </p>
        {q.kind.trained && (
          <p className="mt-1">
            Tested on {n(q.kind.heldOutPeople)} people&rsquo;s names it had never seen, the filter would have let through {percent(q.kind.peopleNamed, 2)}. The cost of being careful: it also misses about{" "}
            {percent(1 - q.kind.organisationsFound, 0)} of organisations when their name gives no clue, and counts them as people.
          </p>
        )}
      </section>

      <section>
        <h2 className="text-xl font-semibold">Matching one organisation&rsquo;s many spellings</h2>
        <p className="mt-1">
          There is no company number in these files. A small model, trained here on contracts whose amendments spell the supplier differently, joins two spellings only when it is at least 95% sure.
        </p>
        {q.match.trained && (
          <p className="mt-1">
            On pairs it had never seen, it joined {percent(q.match.joined, 0)} of {n(q.match.heldOutSame)} that were the same organisation, and joined {n(q.match.wronglyJoined)} of {n(q.match.heldOutDifferent)} that our automatic answers call different. So an
          organisation&rsquo;s total here is more often too small than too big. Near misses are listed on its page.
          </p>
        )}
      </section>

      <section>
        <h2 className="text-xl font-semibold">The files</h2>
        <ul className="mt-2 space-y-4">
          {files.filter((s) => !yearly.includes(s)).map((s) => (
            <li key={s.id}>
              <a href={s.page}>{s.title}</a>, {s.publisher}
              <span className="block text-sm">Covers: {s.covers}</span>
              <span className="block text-sm">Leaves out: {s.leavesOut}</span>
              <span className="block break-all text-sm text-muted">
                <a href={s.licenceUrl}>{s.licence}</a>
                {s.fetched ? ` · Downloaded ${formatDate(s.fetched.fetchedAt.slice(0, 10))} · SHA-256 ${s.fetched.sha256.slice(0, 16)}…` : " · Not on this computer"}
              </span>
            </li>
          ))}
        </ul>
        <h3 className="mt-4 font-semibold">Alberta grant payments, one file a year</h3>
        <p className="text-sm">Covers: {yearly[0].covers}</p>
        <p className="text-sm">Leaves out: {yearly[0].leavesOut}</p>
        <p className="text-sm">
          {yearly[0].publisher}, <a href={yearly[0].licenceUrl}>{yearly[0].licence}</a>
        </p>
        <details className="mt-1 text-sm">
          <summary className="cursor-pointer">The {yearly.length} files, with their fingerprints</summary>
          <ul className="mt-1 list-disc break-all pl-5">
            {yearly.map((s) => (
              <li key={s.id}>
                <a href={s.page}>{s.title}</a> <span className="text-muted">{s.fetched ? `downloaded ${formatDate(s.fetched.fetchedAt.slice(0, 10))}, SHA-256 ${s.fetched.sha256}` : "not on this computer"}</span>
              </li>
            ))}
          </ul>
        </details>
      </section>

      <section>
        <h2 className="text-xl font-semibold">What we don&rsquo;t have</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Contracts won in a competition, and anything bought by health bodies, schools, universities or agencies.</li>
          <li>Who owns a company. Alberta has no free public list.</li>
          <li>Political donations and lobbying. Their owners&rsquo; terms don&rsquo;t clearly allow copying, so we link to their searches.</li>
          <li>What towns and cities spend. That comes next.</li>
        </ul>
      </section>
    </div>
  );
}
