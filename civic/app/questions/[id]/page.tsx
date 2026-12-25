import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Bars } from "@/components/bars";
import { CaseFile } from "@/components/case-file";
import { Cites } from "@/components/cite";
import { ContractTable } from "@/components/contract-table";
import { LetterBox } from "@/components/letter-box";
import { NotBuilt, RecordsNote } from "@/components/records-note";
import { contractSizes, isBuilt, lead, quality } from "@/lib/money/queries";
import { nextSteps, pointTo, requestDraft, whichContracts } from "@/lib/money/next-steps";
import { COORDINATORS, FORMER, LIST_KEEPER, RULES, contextFor, dollars, isFormer, luckLine, ordinaryFor } from "@/lib/money/rules";
import { EVERY_DEPARTMENT } from "@/lib/money/leads";
import { MONEY_STARTS } from "@/lib/roles/rules";
import { departmentLetter } from "@/lib/say/letters";

type Params = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const found = lead((await params).id);
  return { title: found ? RULES[found.rule].name : "Question" };
}

export default async function QuestionPage({ params }: Params) {
  if (!isBuilt()) return <NotBuilt />;
  const found = lead((await params).id);
  if (!found) notFound();
  const rule = RULES[found.rule];
  // With no one supplier behind it, the question is about how the department (or all of them) buys.
  const everyone = found.buyer === EVERY_DEPARTMENT;
  const first = found.contracts.map((c) => c.start).sort()[0] ?? "";
  const about = everyone ? ("everyone" as const) : found.vendor ? ("vendor" as const) : ("department" as const);
  const former = isFormer(found.buyer);
  const ordinary = ordinaryFor(found.rule, found.contracts);
  const context = contextFor(found.rule, found.contracts);
  const facts = { rule: found.rule, buyer: found.buyer, vendor: found.vendor, ...pointTo(found.rule === "under-the-line" ? [] : found.contracts), years: found.years, about, hidden: about === "vendor" && found.vendorSlug === null, federal: found.federal };
  const luck = quality()?.chance[found.rule];
  const total = quality()?.leads[found.rule];
  return (
    <div className="space-y-8">
      <RecordsNote>A pattern is a question for a department, never proof that anyone did wrong.</RecordsNote>
      <header className="max-w-3xl">
        <p>
          <Link href="/questions">All questions</Link>
        </p>
        <p className="mt-2 text-sm font-semibold text-interp">{rule.name}</p>
        <h1 className="text-2xl font-semibold">{found.question}</h1>
        <p className="mt-2 text-muted">
          {found.years} · {dollars(found.cents)} in {found.contracts.length} row{found.contracts.length === 1 ? "" : "s"} of the province&rsquo;s own list
          {found.vendorSlug && (
            <>
              {" "}
              · <Link href={`/org/${found.vendorSlug}`}>Everything on record for {found.vendor}</Link>
            </>
          )}
        </p>
        {found.vendorSlug === null && found.vendor && (
          <p className="mt-2 text-sm">This supplier may be one person&rsquo;s own firm, so we don&rsquo;t name it here. The question is about the department&rsquo;s choice. The rows below are public if you need them.</p>
        )}
      </header>

      {context && (
        <p role="note" className="max-w-3xl rounded border border-open bg-open-bg px-4 py-2">
          {context}
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded border border-doc bg-doc-bg p-4">
          <h2 className="font-semibold">Why it&rsquo;s worth asking</h2>
          <p className="mt-1">{rule.why}</p>
        </section>
        <section className="rounded border border-open bg-open-bg p-4">
          <h2 className="font-semibold">Ordinary reasons it happens</h2>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {ordinary.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        </section>
      </div>

      <section>
        <h2 className="text-xl font-semibold">What the records show</h2>
        {everyone && (
          <Bars
            caption="New contracts given without competition, by size, leaving out exact multiples of $10,000 and exactly $75,000. Human-services contracts, and contracts under exceptions a to f, j and k, are left out too: no competition is expected for them at any size. The strong bar is the last step before competition is normally required."
            unit="Contracts"
            bars={contractSizes().map((s) => ({ label: `$${s.from.toLocaleString("en-CA")} to $${(s.from + 4999).toLocaleString("en-CA")}`, value: s.count, shown: s.count.toLocaleString("en-CA"), strong: s.from === 70000 }))}
          />
        )}
        {found.rule === "under-the-line" ? (
          <details className="mt-3">
            <summary className="cursor-pointer">The {found.contracts.length} contracts just under the line</summary>
            <ContractTable rows={found.contracts} />
          </details>
        ) : (
          <ContractTable rows={found.contracts} suppliers={about === "department"} />
        )}
        {!everyone && first >= MONEY_STARTS && (
          <p className="mt-3 text-sm">
            <Link href={`/offices?department=${encodeURIComponent(found.buyer)}&day=${first}#minister`}>Who was the minister when the first of these started?</Link>
          </p>
        )}
        <details className="mt-3 max-w-3xl text-sm">
          <summary className="cursor-pointer text-muted">The exact test, and what it can&rsquo;t tell you</summary>
          <p className="mt-1">{rule.test}</p>
          {luck !== undefined && total !== undefined && (
            <p className="mt-1">
              It found {total}. {luckLine(total, luck)}
            </p>
          )}
          {found.rule === "under-the-line" && (
            <p className="mt-1">
              Without the contracts marked “z”, where missing tendered contracts matter most, it is {String(found.facts.belowListed)} just under and {String(found.facts.aboveListed)} just over.
            </p>
          )}
          <p className="mt-1">The list covers departments only, not agencies, health bodies or schools. Some contracts are held back from it. It can&rsquo;t show why a choice was made, or how well the work was done.</p>
        </details>
        <div className="mt-2">
          <Cites items={rule.citations} />
        </div>
      </section>

      <CaseFile id={found.id} question={found.question} rows={found.contracts.map((c) => `Row ${c.row}: ${c.number || "no number"}, ${c.buyer}, ${c.start} to ${c.end}, ${dollars(c.cents)}, reason ${c.reason || "blank"}`)} ordinary={context ? [context, ...ordinary] : ordinary} steps={nextSteps(facts)} />

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Letters to start from</h2>
        {former && (
          <p className="text-sm">
            {FORMER} <a href={COORDINATORS.url}>{COORDINATORS.label}</a>
          </p>
        )}
        <LetterBox id={`ask:${found.id}`} title="Ask the department" start={departmentLetter({ buyer: everyone ? LIST_KEEPER : found.buyer, question: found.question, which: whichContracts(facts) })} sendTo={{ label: "Alberta government contacts", url: "https://www.alberta.ca/contact" }} />
        <LetterBox id={`request:${found.id}`} title="Request the records ($25)" start={requestDraft(facts)} sendTo={{ label: "Where to file it", url: "https://www.alberta.ca/access-to-information-requests" }} />
      </section>

      <section className="rounded border border-line bg-card p-4 text-sm">
        <h2 className="font-semibold">Is something here wrong?</h2>
        <p className="mt-1">
          If you work for the department or the supplier and the record or our matching is mistaken, the fix belongs at both ends: ask the department to correct its list, and tell whoever runs this copy. Rebuilding from the
          corrected file removes the question. This prototype runs on one computer, so there is no public inbox yet.
        </p>
      </section>
    </div>
  );
}
