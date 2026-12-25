import type { Metadata } from "next";
import Link from "next/link";

import { NotBuilt, RecordsNote } from "@/components/records-note";
import { formatDate } from "@/lib/dates";
import { KNOWN_ISSUES } from "@/lib/money/known-issues";
import { isBuilt, quality, sources, yearLabel } from "@/lib/money/queries";
import { dollars } from "@/lib/money/rules";
import { albertaDay } from "@/lib/today";

export const metadata: Metadata = { title: "Where the numbers come from" };

const percent = (share: number, digits = 1) => `${(share * 100).toFixed(digits)}%`;
const n = (value: number) => value.toLocaleString("en-CA");

/** Files that come one a year, shown as one entry each. */
const YEARLY = [
  { prefix: "ab-grants", title: "Alberta grant payments, one file a year" },
  { prefix: "ab-paid", title: "What Alberta departments paid suppliers (the Blue Book), one file a year" },
  { prefix: "ca-charity-names", title: "Charities' names and towns, one file a year" },
  { prefix: "ca-charity-money", title: "What each charity took in and spent, one file a year" },
  { prefix: "ca-charity-gifts", title: "Gifts from one charity to another, one file a year" },
  { prefix: "ca-corporations", title: "The federal register of companies, in four files" },
];

export default function DataPage() {
  if (!isBuilt()) return <NotBuilt />;
  const q = quality()!;
  const files = sources();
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
            {n(q.rows.soleSource)} Alberta contracts given without competition. We left out {n(q.rows.duplicates)} repeats: rows the same in every column, or different only in an address or in the reason given. Another {n(q.rows.mayRepeat)} look entered
            twice, so they are listed and marked but not added up.
          </li>
          <li>{n(q.rows.paid)} lines on what Alberta departments paid suppliers in a year, from the Blue Book</li>
          <li>{n(q.rows.federal)} lines on federal contracts with suppliers in Alberta</li>
          {q.rows.offices > 0 && <li>{n(q.rows.offices)} public offices, held by MLAs, ministers, MPs, some councils and school trustees</li>}
          {q.registers.nonprofits > 0 && <li>{n(q.registers.nonprofits)} non-profits on Alberta&rsquo;s own list, {n(q.registers.nonprofitsMatched)} of them with the same name as an organisation in the payment records</li>}
          {q.registers.charities.returns > 0 && (
            <li>
              {n(q.registers.charities.returns)} yearly returns from {n(q.registers.charities.filed)} charities, {q.registers.charities.from} to {q.registers.charities.to}, and {n(q.registers.charities.gifts)} gifts with one of them at either end
            </li>
          )}
          {q.registers.corporations.read > 0 && (
            <li>
              {n(q.registers.corporations.read)} companies, non-profits and co-operatives on the federal register, open and closed. We kept {n(q.registers.corporations.kept)}: those with the same name as an organisation in the payment records, or a charity&rsquo;s business number
            </li>
          )}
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
          names were dropped. Their payments still count in the totals: {dollars(q.grantCents.people)} in grants and {dollars(q.paidCents.people)} to suppliers. A name paid $100,000 or more that we couldn&rsquo;t place isn&rsquo;t shown either, but it is counted apart, as &ldquo;couldn&rsquo;t place&rdquo;: {dollars(q.grantCents.unsure)} in grants and {dollars(q.paidCents.unsure)} to suppliers.
        </p>
        <p className="mt-1">
          People are named in two places: your MLA on <Link href="/say">Have your say</Link>, and <Link href="/offices">Who held office</Link>, for those who hold, or held since April 2014, an office on an official list. For your MLA we also keep the party, public email and office phone, and the Assembly&rsquo;s contact file is saved as it came. From the pages behind Who held office we keep only the name, office, dates, riding or ward, and link. Everything else on those is dropped before anything is saved.
        </p>
        <p className="mt-1">
          A firm that carries its owner&rsquo;s name is still a firm, so you can look it up. But we leave its name out of questions and ranked lists when it is small, or one professional&rsquo;s own corporation. That test can also catch a firm nobody&rsquo;s name is in.
        </p>
        {q.kind.trained && (
          <p className="mt-1">
            Tested on {n(q.kind.heldOutPeople)} people&rsquo;s names it had never seen, the filter would have let through {percent(q.kind.peopleNamed, 2)}. The cost of being careful: it also misses about{" "}
            {percent(1 - q.kind.organisationsFound, 0)} of organisations when their name gives no clue, and counts them as people.
          </p>
        )}
      </section>

      <section>
        <h2 className="text-xl font-semibold">Charities and non-profits</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Charity figures are what each one typed on its yearly return to the Canada Revenue Agency. We don&rsquo;t correct them, and some hold typing errors. A total left blank is shown as blank, not as zero. Where a year is about a thousand times smaller than the others, we say it looks as if it was written in thousands of dollars.</li>
          <li>Whether a charity counts as a public body goes by its name, so a few are on the wrong side.</li>
          <li>A charity has up to six months after its year ends to file, so the newest year is always short some.</li>
          <li>The agency also publishes the names of every charity&rsquo;s directors. We don&rsquo;t download that file, and we leave street addresses and postal codes behind.</li>
          <li>
            Nothing but a name joins these lists to the payment records. When several Alberta charities share one, we go by the town, and join none if that doesn&rsquo;t settle it. A charity from another province is joined only when no other in Canada has its name and its town or name fits. In {n(q.registers.charities.unsettled)} cases a name matched and we joined nothing.
          </li>
          <li>{n(q.registers.nonprofitsWithheld)} non-profits are counted but not listed, because the name may be a private person&rsquo;s, such as a society formed to help one family.</li>
          <li>Alberta&rsquo;s list shows how a non-profit stands today. It gives no date for a change, so &ldquo;closed&rdquo; doesn&rsquo;t mean it was closed when it was paid.</li>
        </ul>
      </section>

      {q.registers.corporations.read > 0 && (
        <section>
          <h2 className="text-xl font-semibold">Federal companies</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Most small Alberta companies are formed under Alberta law, and that register isn&rsquo;t published as a file. So finding no federal company means very little.</li>
            <li>
              The payment records hold no company number, so {n(q.registers.corporations.organisations)} organisations are joined by name, or by their charity&rsquo;s number. Every word of the name has to agree, and its ending too: &ldquo;Ltd.&rdquo; and &ldquo;Inc.&rdquo; are two companies. An Alberta company can still
              share its name with a federal one. {n(q.registers.corporations.charities)} charities, here and across Canada, are joined by business number, which is certain.
            </li>
            <li>The file says how a company stands today, and gives no closing day. Its date can be the day it was formed, merged into being, or moved from another law.</li>
            <li>The file names no director or owner. The official page does, and we link to it. We don&rsquo;t copy names from there, and we leave street addresses and postal codes behind.</li>
            <li>A small firm that may be one person&rsquo;s own isn&rsquo;t looked up on the register.</li>
          </ul>
        </section>
      )}

      <section>
        <h2 className="text-xl font-semibold">Where a name can still get through</h2>
        <p className="mt-1">
          That test covers names standing alone. A person&rsquo;s name can still slip past beside a law firm, a title or a trade word, or in a contract&rsquo;s description. We take out phone numbers, postal codes, most street addresses and any description
          that seems to name a person or a court case. Before anyone puts this online, a person has to read through the finished file for what was missed. Nobody has done that yet.
        </p>
      </section>

      <section>
        <h2 className="text-xl font-semibold">Matching one organisation&rsquo;s many spellings</h2>
        <p className="mt-1">
          There is no company number in these files. A small model, trained here on contracts whose amendments spell the supplier differently, joins two spellings only when it is at least 95% sure.
        </p>
        {q.match.trained && (
          <p className="mt-1">
            On pairs it had never seen, it joined {percent(q.match.joined, 0)} of {n(q.match.heldOutSame)} that were the same organisation, and joined {n(q.match.wronglyJoined)} of {n(q.match.heldOutDifferent)} that our automatic answers call different. That test misses one kind of mistake: bodies that share a place name, such as a
            county and its housing society. When the joins were reviewed in December 2026, by an AI and not yet by a person, some were wrong: one put about $21 million of other bodies&rsquo; money on a county&rsquo;s page. The ones it found are fixed, and there may be others. Each page lists the
            spellings it joined, so check them before you rely on a total. Near misses are listed there too.
          </p>
        )}
      </section>

      <section>
        <h2 className="text-xl font-semibold">The files</h2>
        <ul className="mt-2 space-y-4">
          {files.filter((s) => !YEARLY.some((y) => s.id.startsWith(y.prefix))).map((s) => (
            <li key={s.id}>
              <a href={s.page}>{s.title}</a>, {s.publisher}
              <span className="block text-sm">Covers: {s.covers}</span>
              <span className="block text-sm">Leaves out: {s.leavesOut}</span>
              <span className="block break-all text-sm text-muted">
                <a href={s.licenceUrl}>{s.licence}</a>
                {s.fetched ? ` · Downloaded ${formatDate(albertaDay(new Date(s.fetched.fetchedAt)))} · SHA-256 ${s.fetched.sha256.slice(0, 16)}…` : " · Not on this computer"}
              </span>
            </li>
          ))}
        </ul>
        {YEARLY.map(({ prefix, title }) => {
          const yearly = files.filter((s) => s.id.startsWith(prefix));
          return (
            <div key={prefix}>
              <h3 className="mt-4 font-semibold">{title}</h3>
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
                      <a href={s.page}>{s.title}</a> <span className="text-muted">{s.fetched ? `downloaded ${formatDate(albertaDay(new Date(s.fetched.fetchedAt)))}, SHA-256 ${s.fetched.sha256}` : "not on this computer"}</span>
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          );
        })}
      </section>

      <section>
        <h2 className="text-xl font-semibold">What we don&rsquo;t have</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>The contracts themselves when they were won in a competition. What departments paid on them is in the Blue Book totals.</li>
          <li>Anything bought by health bodies, schools, universities or agencies.</li>
          <li>Who owns a company. Alberta has no free public list. For a federal business company, the official page we link to can name who really controls it. The <Link href="/method#claude">tools for Claude</Link> can ask a worldwide register about larger ones.</li>
          <li>Political donations and lobbying. Their owners&rsquo; terms don&rsquo;t clearly allow copying, or the lists can&rsquo;t be read by a program, so we link to their searches.</li>
          <li>What towns and cities spend. That comes next.</li>
        </ul>
      </section>
    </div>
  );
}
