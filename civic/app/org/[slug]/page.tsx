import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Bars } from "@/components/bars";
import { Caution } from "@/components/caution";
import { ContractTable } from "@/components/contract-table";
import { OpinionBox } from "@/components/opinion-box";
import { NotBuilt, RecordsNote } from "@/components/records-note";
import { isBuilt, organisation, yearLabel } from "@/lib/money/queries";
import { RULES, dollars } from "@/lib/money/rules";
import { mlaLetter } from "@/lib/say/letters";

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  return { title: organisation(decodeURIComponent((await params).slug))?.name ?? "Organisation" };
}

export default async function OrganisationPage({ params }: Params) {
  if (!isBuilt()) return <NotBuilt />;
  const org = organisation(decodeURIComponent((await params).slug));
  if (!org) notFound();
  const totals = [
    { label: "Alberta grants since 2014", cents: org.grants_cents, note: "Money to run something, paid by a department." },
    { label: "Alberta contracts given without competition since 2015", cents: org.sole_cents, note: `${org.sole_count} row${org.sole_count === 1 ? "" : "s"} on the province's list, amendments included. Contracts won in a competition aren't on it.` },
    { label: "Federal contracts, latest value", cents: org.federal_cents, note: "For suppliers with an Alberta address. A ceiling, not what was paid." },
  ].filter((t) => t.cents !== 0);
  const other = org.spellings.filter((s) => s.name.toUpperCase() !== org.name.toUpperCase());
  const uncertain = org.spellings.filter((s) => s.score < 1);
  return (
    <div className="space-y-8">
      <RecordsNote />
      <header>
        <h1 className="text-2xl font-semibold">{org.name}</h1>
        <p className="text-muted">
          {[org.city, org.public_body ? "Public body" : null, org.first_year ? `In the records from ${yearLabel(org.first_year)} to ${yearLabel(org.last_year!)}` : null].filter(Boolean).join(" · ")}
        </p>
      </header>

      <dl className="grid gap-4 sm:grid-cols-3">
        {totals.map((t) => (
          <div key={t.label} className="rounded border border-line bg-card p-4">
            <dt className="text-sm text-muted">{t.label}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{dollars(t.cents)}</dd>
            <dd className="text-sm">{t.note}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-muted">{totals.length > 1 && "Different kinds of record, so don't add them together. "}Being paid public money isn&rsquo;t a sign of anything wrong.</p>

      <Caution issues={org.cautions}>We left it out of this organisation&rsquo;s total.</Caution>

      <OpinionBox id={`org:${org.slug}`} subject={`public money to ${org.name}`} letter={mlaLetter({ subject: `public money paid to ${org.name}`, amount: totals.map((t) => `${dollars(t.cents)} (${t.label.toLowerCase()})`).join(", "), detail: org.grants[0] ? `Most of the grants came from ${org.grants[0].ministry}, under ${org.grants[0].program}.` : "" })} />

      {org.leads.length > 0 && (
        <section>
          <h2 className="text-xl font-semibold">Questions in these records</h2>
          <p className="text-sm text-muted">These are for the department that made the choice. They say nothing about how well {org.name} did the work.</p>
          <ul className="mt-2 space-y-2">
            {org.leads.map((l) => (
              <li key={l.id}>
                <Link href={`/questions/${l.id}`}>{l.question}</Link> <span className="text-sm text-muted">({RULES[l.rule].name})</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {org.perYear.some((y) => y.grants !== 0) && (
        <section>
          <h2 className="text-xl font-semibold">Alberta grants by year</h2>
          <Bars caption="" unit="Dollars" bars={org.perYear.map((y) => ({ label: `${yearLabel(y.year)}${org.cautions.some((k) => k.year === y.year) ? " (reads too high)" : ""}`, value: y.grants, shown: dollars(y.grants) }))} />
        </section>
      )}

      {org.grants.length > 0 && (
        <section>
          <h2 className="text-xl font-semibold">What the grants were for</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-xl text-sm">
              <thead>
                <tr className="border-b border-line text-left">
                  <th className="py-2 pr-3">Program</th>
                  <th className="py-2 pr-3">Ministry</th>
                  <th className="py-2 pr-3">Years</th>
                  <th className="py-2 pr-3 text-right">Payments</th>
                  <th className="py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {org.grants.map((g) => (
                  <tr key={g.ministry + g.program} className="border-b border-line/60 align-top">
                    <td className="py-1.5 pr-3">{g.program}</td>
                    <td className="py-1.5 pr-3">{g.ministry}</td>
                    <td className="whitespace-nowrap py-1.5 pr-3">{g.from === g.to ? yearLabel(g.from) : `${yearLabel(g.from)} to ${yearLabel(g.to)}`}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{g.payments.toLocaleString("en-CA")}</td>
                    <td className="whitespace-nowrap py-1.5 pl-3 text-right tabular-nums">
                      {dollars(g.cents)}
                      {g.reversed < 0 && <span className="block text-muted">after {dollars(-g.reversed)} returned or corrected</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {org.grants.length === 40 && <p className="text-sm text-muted">The 40 largest. There are more.</p>}
        </section>
      )}

      {org.contracts.length > 0 && (
        <section>
          <h2 className="text-xl font-semibold">Alberta contracts given without competition</h2>
          <ContractTable rows={org.contracts} />
          {org.sole_count > org.contracts.length && <p className="text-sm text-muted">The newest {org.contracts.length} of {org.sole_count}.</p>}
        </section>
      )}

      {org.federal.length > 0 && (
        <section>
          <h2 className="text-xl font-semibold">Federal contracts</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-xl text-sm">
              <thead>
                <tr className="border-b border-line text-left">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Department</th>
                  <th className="py-2 pr-3">For</th>
                  <th className="py-2 text-right">Latest value</th>
                </tr>
              </thead>
              <tbody>
                {org.federal.map((f, i) => (
                  <tr key={i} className="border-b border-line/60 align-top">
                    <td className="whitespace-nowrap py-1.5 pr-3">{f.date ?? "Not given"}</td>
                    <td className="py-1.5 pr-3">{f.buyer}</td>
                    <td className="py-1.5 pr-3">{f.description ?? "Not given"}</td>
                    <td className="whitespace-nowrap py-1.5 pl-3 text-right tabular-nums">
                      {dollars(f.cents)}
                      {f.original_cents !== null && f.amendments > 0 && f.original_cents !== f.cents && <span className="block text-muted">was {dollars(f.original_cents)}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {org.federal.length === 40 && <p className="text-sm text-muted">The 40 largest. There may be more.</p>}
        </section>
      )}

      <section className="rounded border border-interp bg-interp-bg p-4">
        <h2 className="text-lg font-semibold">Is this really one organisation?</h2>
        <p className="mt-1 text-sm">
          The government&rsquo;s files don&rsquo;t carry a company number, so spellings are matched by a program we test on names it has never seen. {uncertain.length === 0 ? "Every spelling here cleans up to the same name." : `${uncertain.length} of the ${org.spellings.length} spellings here were joined by judgement, not by an exact match.`}
        </p>
        {other.length > 0 && (
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer">Written {org.spellings.length} ways in the records</summary>
            <ul className="mt-1 list-disc pl-5">
              {org.spellings.map((s, i) => (
                <li key={`${s.name}-${i}`}>
                  {s.name} <span className="text-muted">({s.records.toLocaleString("en-CA")} records{s.score < 1 ? `, ${Math.round(s.score * 100)}% sure` : ""})</span>
                </li>
              ))}
            </ul>
          </details>
        )}
        {org.maybe.length > 0 && (
          <details className="mt-2 text-sm" open={org.maybe.length <= 3}>
            <summary className="cursor-pointer">Might be the same, so kept apart ({org.maybe.length})</summary>
            <ul className="mt-1 list-disc pl-5">
              {org.maybe.map((m) => (
                <li key={m.slug}>
                  <Link href={`/org/${m.slug}`}>{m.name}</Link> <span className="text-muted">({dollars(m.cents)})</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </div>
  );
}
