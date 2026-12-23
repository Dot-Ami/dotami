import type { Metadata } from "next";
import Link from "next/link";

import { NotBuilt, RecordsNote } from "@/components/records-note";
import { buyers, isBuilt, leads, quality } from "@/lib/money/queries";
import type { RuleId } from "@/lib/money/leads";
import { RULES, dollars } from "@/lib/money/rules";

export const metadata: Metadata = { title: "Questions the records raise" };

const ORDER: RuleId[] = ["under-the-line", "outside-rules", "split", "grew", "only-supplier-again", "urgent-again", "urgent-long"];
const FIRST = 6;

export default async function QuestionsPage({ searchParams }: { searchParams: Promise<{ rule?: string; department?: string }> }) {
  if (!isBuilt()) return <NotBuilt />;
  const params = await searchParams;
  const rule = ORDER.find((r) => r === params.rule);
  const departments = buyers();
  const buyer = departments.find((b) => b === params.department);
  const list = leads({ rule, buyer });
  const chance = quality()?.chance ?? {};
  return (
    <div className="space-y-8">
      <RecordsNote>A pattern is a question for a department, never proof that anyone did wrong. Most have an ordinary answer.</RecordsNote>
      <header className="max-w-3xl">
        <h1 className="text-2xl font-semibold">Questions the records raise</h1>
        <p className="mt-2">
          Seven plain tests, run the same way on every department and supplier in Alberta&rsquo;s list of contracts given without competition. Newest first inside each test. There is no overall score and no list of the
          worst, because one test says little on its own.
        </p>
        <form className="mt-4 flex flex-wrap items-end gap-3">
          <label className="text-sm">
            Test
            <select name="rule" defaultValue={rule ?? ""} className="mt-1 block max-w-full rounded border border-line bg-card p-2">
              <option value="">All</option>
              {ORDER.map((r) => (
                <option key={r} value={r}>
                  {RULES[r].name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Department
            <select name="department" defaultValue={buyer ?? ""} className="mt-1 block max-w-full rounded border border-line bg-card p-2">
              <option value="">All</option>
              {departments.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          </label>
          <button className="rounded border border-line bg-card px-3 py-2">Show</button>
        </form>
      </header>
      {list.length === 0 && <p>Nothing here matches. That&rsquo;s an answer too.</p>}
      {ORDER.map((id) => {
        const mine = list.filter((l) => l.rule === id);
        if (mine.length === 0) return null;
        const shown = rule ? mine : mine.slice(0, FIRST);
        const r = RULES[id];
        const byLuck = buyer ? undefined : chance[id];
        return (
          <section key={id} aria-labelledby={id}>
            <h2 id={id} className="text-xl font-semibold">
              {r.name} <span className="font-normal text-muted">({mine.length})</span>
            </h2>
            <p className="max-w-3xl text-sm">{r.why}</p>
            {byLuck !== undefined && (
              <p className="max-w-3xl text-sm text-muted">
                The same test on shuffled records finds about {byLuck.about} ({byLuck.from}–{byLuck.to}), so some of these {mine.length} are likely coincidence.
              </p>
            )}
            <ul className="mt-3 divide-y divide-line rounded border border-line bg-card">
              {shown.map((l) => (
                <li key={l.id} className="p-3">
                  <Link href={`/questions/${l.id}`}>{l.question}</Link>
                  <span className="block text-sm text-muted">
                    {l.years} · {dollars(l.cents)} · {l.contractIds.length} row{l.contractIds.length === 1 ? "" : "s"}
                  </span>
                </li>
              ))}
            </ul>
            {shown.length < mine.length && (
              <p className="mt-2">
                <Link href={`/questions?rule=${id}${buyer ? `&department=${encodeURIComponent(buyer)}` : ""}`}>All {mine.length}</Link>
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}
