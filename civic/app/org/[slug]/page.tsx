import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Bars } from "@/components/bars";
import { Caution } from "@/components/caution";
import { ContractTable } from "@/components/contract-table";
import { OpinionBox } from "@/components/opinion-box";
import { FederalBodies } from "@/components/federal-bodies";
import { NotBuilt, RecordsNote } from "@/components/records-note";
import { ANY_PROVINCE, BY_NAME_ONLY, IN_THOUSANDS, TOO_HIGH, WHY_THEY_DIFFER } from "@/lib/charities/words";
import { formatDate } from "@/lib/dates";
import { isBuilt, organisation, paidYears, yearLabel } from "@/lib/money/queries";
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
    { label: "Alberta grants since 2014", cents: org.grants_cents, federal: false, note: "Money to run something, paid by a department." },
    { label: "Alberta contracts given without competition, published since 2015", cents: org.sole_cents, federal: false, note: `${org.sole_count} row${org.sole_count === 1 ? "" : "s"} on the province's list, amendments included. Contract values, often over several years, not what was paid. Contracts won in a competition aren't on it.` },
    { label: `Paid by Alberta departments since ${paidYears().at(-1)}`, cents: org.paid_cents, federal: false, note: "For services, supplies and building work, tendered or not. It can include payments on the contracts beside it." },
    { label: "Federal contracts, latest value", cents: org.federal_cents, federal: true, note: "For suppliers with an Alberta address. A ceiling, not what was paid." },
  ].filter((t) => t.cents !== 0);
  // An MLA can answer for the province's money only, and only for money that went out.
  const provincial = totals.filter((t) => t.cents > 0 && !t.federal);
  const letter = mlaLetter({
    subject: `public money and contracts for ${org.name}`,
    amount: provincial.map((t) => `${dollars(t.cents)} (${t.label})`).join(", "),
    detail: org.grants[0] && org.grants_cents > 0 ? `The largest grants came from ${org.grants[0].ministry}, under ${org.grants[0].program}.` : "",
  });
  const other = org.spellings.filter((s) => s.name.toUpperCase() !== org.name.toUpperCase());
  const uncertain = org.spellings.filter((s) => s.score < 1);
  return (
    <div className="space-y-8">
      <RecordsNote />
      <header>
        <h1 className="text-2xl font-semibold">{org.name}</h1>
        <p className="text-muted">
          {[org.city, org.public_body ? "Public body" : null, org.first_year ? `In Alberta’s records from ${yearLabel(org.first_year)} to ${yearLabel(org.last_year!)}` : null].filter(Boolean).join(" · ")}
        </p>
      </header>

      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {totals.map((t) => (
          <div key={t.label} className="rounded border border-line bg-card p-4">
            <dt className="text-sm text-muted">{t.label}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{dollars(t.cents)}</dd>
            <dd className="text-sm">{t.note}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-muted">{org.grants_cents < 0 && "More was corrected or returned than paid in these records. "}{totals.length > 1 && "These lists overlap, so don't add them together. "}Being paid public money isn&rsquo;t a sign of anything wrong.</p>

      <Caution issues={org.cautions.filter((k) => k.leftOut)}>We left it out of this organisation&rsquo;s total.</Caution>

      {org.person_named ? (
        <p className="text-sm">Our test reads this as a name that may be a person&rsquo;s. It can be wrong. To be safe, we don&rsquo;t ask for opinions about it here. If you want to question the choice to pay it, ask the department.</p>
      ) : (
        totals.some((t) => t.cents > 0) && <OpinionBox id={`org:${org.slug}`} subject={`public money to ${org.name}`} letter={provincial.length > 0 ? letter : undefined} />
      )}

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

      {(org.nonprofit.length > 0 || org.charities.length > 0 || org.corporations.length > 0) && <Registers org={org} />}

      <p className="rounded border border-line bg-card p-4">
        <Link href={`/further?org=${org.slug}`} className="font-semibold">
          Look further
        </Link>
        <span className="block text-sm">Court decisions, company records, offshore leaks, barred suppliers, sanctions and its website: where to check each, and what the answer doesn&rsquo;t mean.</span>
      </p>

      {org.perYear.some((y) => y.grants !== 0) && (
        <section>
          <h2 className="text-xl font-semibold">Alberta grants by year</h2>
          <Bars caption="" unit="Dollars" bars={everyYear(org.perYear).map((y) => ({ label: `${yearLabel(y.year)}${org.cautions.some((k) => k.year === y.year && k.leftOut) ? " (reads too high)" : ""}`, value: y.grants, shown: dollars(y.grants) }))} />
        </section>
      )}

      {org.grants.length > 0 && (
        <section>
          <h2 className="text-xl font-semibold">What the grants were for</h2>
          <div className="sm:overflow-x-auto">
            {/* On a phone the last three columns move under the program: a table wider than the screen cut "$980,000" to "$980". */}
            <table className="w-full text-sm sm:min-w-xl">
              <thead>
                <tr className="border-b border-line text-left">
                  <th className="py-2 pr-3">Program</th>
                  <th className="py-2 text-right sm:pr-5">Total</th>
                  <th className="py-2 pr-3 max-sm:hidden">Ministry</th>
                  <th className="py-2 pr-3 max-sm:hidden">Years</th>
                  <th className="py-2 text-right max-sm:hidden">Payments</th>
                </tr>
              </thead>
              <tbody>
                {org.grants.map((g) => (
                  <tr key={g.ministry + g.program} className="border-b border-line/60 align-top">
                    <td className="py-1.5 pr-3 [overflow-wrap:anywhere]">
                      {g.program}
                      <span className="block text-muted sm:hidden">
                        {g.ministry}, {g.from === g.to ? yearLabel(g.from) : `${yearLabel(g.from)} to ${yearLabel(g.to)}`}, {g.payments.toLocaleString("en-CA")} payment{g.payments === 1 ? "" : "s"}
                      </span>
                    </td>
                    <td className="py-1.5 text-right tabular-nums sm:pr-5">
                      <span className="whitespace-nowrap">{dollars(g.cents)}</span>
                      {g.reversed < 0 && <span className="block text-muted">after {dollars(-g.reversed)} returned or corrected</span>}
                    </td>
                    <td className="py-1.5 pr-3 max-sm:hidden">{g.ministry}</td>
                    <td className="whitespace-nowrap py-1.5 pr-3 max-sm:hidden">{g.from === g.to ? yearLabel(g.from) : `${yearLabel(g.from)} to ${yearLabel(g.to)}`}</td>
                    <td className="py-1.5 text-right tabular-nums max-sm:hidden">{g.payments.toLocaleString("en-CA")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {org.onRecord.grants > org.grants.length && <p className="text-sm text-muted">The {org.grants.length} largest of {org.onRecord.grants}.</p>}
        </section>
      )}

      {org.contracts.length > 0 && (
        <section>
          <h2 className="text-xl font-semibold">Alberta contracts given without competition</h2>
          <ContractTable rows={org.contracts} />
          {org.sole_count > org.contracts.length && <p className="text-sm text-muted">The newest {org.contracts.length} of {org.sole_count}.</p>}
        </section>
      )}

      {org.paid.length > 0 && (
        <section>
          <h2 className="text-xl font-semibold">What Alberta departments paid it</h2>
          <p className="text-sm text-muted">From the Blue Book, the province&rsquo;s own list of who it paid. The list gives no reason for a payment, and leaves out grants and any supplier that all departments together paid less than $10,000 that year.{/in trust/i.test(org.name) && " “In trust” means the firm was holding the money for someone else."}</p>
          <Table heads={["Year", "Department"]} rows={org.paid.slice(0, 60).map((p) => [yearLabel(p.year), p.buyer, dollars(p.cents)])} />
          {org.paid.length > 60 && <p className="text-sm text-muted">The newest 60 of {org.paid.length}.</p>}
        </section>
      )}

      {org.federal.length > 0 && (
        <section>
          <h2 className="text-xl font-semibold">Federal contracts</h2>
          <div className="sm:overflow-x-auto">
            <table className="w-full text-sm sm:min-w-xl">
              <thead>
                <tr className="border-b border-line text-left">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-5 text-right">Latest value</th>
                  <th className="py-2 sm:pr-3">Department</th>
                  <th className="py-2 max-sm:hidden">For</th>
                </tr>
              </thead>
              <tbody>
                {org.federal.map((f, i) => (
                  <tr key={i} className="border-b border-line/60 align-top">
                    <td className="whitespace-nowrap py-1.5 pr-3">{f.date ?? "Not given"}</td>
                    <td className="whitespace-nowrap py-1.5 pr-5 text-right tabular-nums">
                      {dollars(f.cents)}
                      {f.original_cents !== null && f.amendments > 0 && f.original_cents !== f.cents && <span className="block text-muted">was {dollars(f.original_cents)}</span>}
                    </td>
                    <td className="py-1.5 sm:pr-3">
                      {f.buyer}
                      {f.description && <span className="block text-muted [overflow-wrap:anywhere] sm:hidden">{f.description}</span>}
                    </td>
                    <td className="py-1.5 max-sm:hidden">{f.description ?? "Not given"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {org.onRecord.federal > org.federal.length && <p className="text-sm text-muted">The {org.federal.length} largest of {org.onRecord.federal}.</p>}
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

/** What the province's list of non-profits, the federal charity files and the federal company register say about a body with this name. */
function Registers({ org }: { org: NonNullable<ReturnType<typeof organisation>> }) {
  const closed = org.nonprofit.length > 0 && org.nonprofit.every((n) => n.stands === false);
  return (
    <section>
      <h2 className="text-xl font-semibold">What the registers say</h2>
      {(org.nonprofit.length > 0 || org.charities.length > 0) && (
        <>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {org.nonprofit.map((n, i) => (
              <li key={i}>
                {n.name.toUpperCase() !== org.name.toUpperCase() && `${n.name}: `}
                {n.kind}
                {n.registered && `, registered ${formatDate(n.registered)}`}
                {n.city && `, address in ${n.city}`}. Today: {n.says}.
              </li>
            ))}
            {org.charities.map((c) => (
              <li key={c.bn}>
                {c.kind}, number {c.bn}.{" "}
                {c.latest && (
                  <>
                    In its year to {formatDate(c.latest.ended)} {c.latest.revenue === null ? "it left its total blank" : `it said it took in ${dollars(c.latest.revenue)}`}
                    {c.latest.government === null ? ". It said some came from governments, and gave no amount" : `, and ${dollars(c.latest.government)} from governments`}.{c.latest.inThousands && ` ${IN_THOUSANDS}`}
                    {c.latest.tooHigh && ` ${TOO_HIGH[c.latest.tooHigh]}`}{" "}
                  </>
                )}
                <Link href={`/charity/${c.bn}`}>{c.name === org.name ? "Its years and gifts" : `${c.name}: its years and gifts`}</Link>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-sm text-muted">
            {BY_NAME_ONLY}
            {closed && " Alberta’s list doesn’t say when a body closed, so this doesn’t show it was closed when it was paid. It may also have carried on under another law or name."}
            {org.charities.length > 0 && ` ${org.charities.some((c) => c.province !== "AB") ? `${ANY_PROVINCE} ` : ""}${WHY_THEY_DIFFER}`}
          </p>
        </>
      )}
      {org.corporations.length > 0 && (
        <>
          <h3 className="mt-3 font-semibold">On the federal register of companies</h3>
          <FederalBodies list={org.corporations} subject={org.name} sameNumber="It has the same business number as the charity above." />
        </>
      )}
    </section>
  );
}

/** The years between the first and last grant, with the empty ones in, so a gap shows as a gap. */
function everyYear(rows: { year: number; grants: number }[]) {
  const paid = rows.filter((r) => r.grants !== 0).map((r) => r.year);
  const first = Math.min(...paid);
  return Array.from({ length: Math.max(...paid) - first + 1 }, (_, i) => ({ year: first + i, grants: rows.find((r) => r.year === first + i)?.grants ?? 0 }));
}

function Table({ heads, rows }: { heads: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full max-w-3xl text-sm">
        <thead>
          <tr className="border-b border-line text-left">
            {heads.map((h) => (
              <th key={h} className="py-2 pr-3">
                {h}
              </th>
            ))}
            <th className="py-2 text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.join("|")} className="border-b border-line/60 align-top">
              {r.map((cell, i) => (
                <td key={i} className={i === r.length - 1 ? "whitespace-nowrap py-1.5 text-right tabular-nums" : "py-1.5 pr-3"}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
