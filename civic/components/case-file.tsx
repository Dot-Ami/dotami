"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { EvidenceBox } from "@/components/evidence-box";
import { evidenceLines } from "@/lib/evidence/checks";
import { listItems } from "@/lib/evidence/store";
import { load, save } from "@/lib/local-store";
import type { Step, StepId } from "@/lib/money/next-steps";
import { JUST_DATES, stateLabel, summarise, toMarkdown, type CaseNotes, type StepState } from "@/lib/money/case";
import { NOTE_WARNING, checkText } from "@/lib/rules/moderation";

const STATES: StepState[] = ["todo", "waiting", "stuck", "clears", "deepens"];

/**
 * The person's own file on one question: what they tried, what came back, and what to try when a
 * record has been destroyed, refused or never existed. Kept in this browser and exported by hand.
 */
export function CaseFile({ id, question, rows, ordinary, steps }: { id: string; question: string; rows: string[]; ordinary: string[]; steps: Step[] }) {
  const [notes, setNotes] = useState<CaseNotes>({});
  useEffect(() => {
    const read = () => setNotes(load<CaseNotes>(`case:${id}`, {}));
    read();
    // Another tab saved something. Without this, the next letter typed here would replace it with what this tab last read.
    window.addEventListener("storage", read);
    return () => window.removeEventListener("storage", read);
  }, [id]);

  function change(step: StepId, patch: Partial<{ state: StepState; note: string }>) {
    setNotes((mine) => {
      // What is saved wins over this screen: another tab may have added to it since.
      const before = { ...mine, ...load<CaseNotes>(`case:${id}`, {}) };
      const next = { ...before, [step]: { state: "todo" as StepState, note: "", ...before[step], ...patch } };
      save(`case:${id}`, next);
      return next;
    });
  }

  const summary = summarise(steps, notes);
  const flagged = steps.flatMap((s) => checkText(notes[s.id]?.note ?? "").map((f) => ({ step: s.title, ...f })));

  async function download() {
    // The notes are worth saving even where the browser won't open its store of files.
    const evidence = await listItems(id).then((items) => items.flatMap(evidenceLines), () => ["- They couldn't be read from this browser."]);
    const file = new Blob([toMarkdown({ question, rows, ordinary, steps, notes, evidence, on: new Date().toLocaleDateString("en-CA") })], { type: "text/markdown" });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = `question-${id}.md`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section aria-labelledby="case" className="space-y-3">
      <h2 id="case" className="text-xl font-semibold">
        Follow it up
      </h2>
      <p className="max-w-3xl text-sm">Cheapest first. Stop as soon as the answer is good enough: finding an ordinary reason is a result. Your notes stay in this browser.</p>
      <p role="status" data-testid="case-summary" className="rounded border border-interp bg-interp-bg p-3">
        {summary}
      </p>
      <ol className="space-y-3">
        {steps.map((step, i) => {
          const mine = notes[step.id] ?? { state: "todo" as StepState, note: "" };
          return (
            <li key={step.id} className="rounded border border-line bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="font-semibold">
                  {i + 1}. {step.title}
                </h3>
                <span className="text-sm text-muted">{step.cost}</span>
              </div>
              <p className="mt-1">{step.how}</p>
              {step.link && (
                <p className="mt-1 text-sm">
                  <a href={step.link.url}>{step.link.label}</a>
                </p>
              )}
              <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
                <div>
                  <dt className="font-semibold">{JUST_DATES.has(step.id) ? "Nothing to add, if" : "An ordinary reason, if"}</dt>
                  <dd>{step.settles.clears}</dd>
                </div>
                <div>
                  <dt className="font-semibold">{JUST_DATES.has(step.id) ? "A date to write down, if" : "Still a question, if"}</dt>
                  <dd>{step.settles.deepens}</dd>
                </div>
              </dl>
              <div className="mt-3 flex flex-wrap items-end gap-3">
                <label className="text-sm">
                  Where it stands
                  <select value={mine.state} onChange={(e) => change(step.id, { state: e.target.value as StepState })} className="mt-1 block rounded border border-line bg-paper p-2">
                    {STATES.map((s) => (
                      <option key={s} value={s}>
                        {stateLabel(step.id, s)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="w-full text-sm sm:w-auto sm:min-w-0 sm:flex-1">
                  What came back, and when
                  <textarea rows={2} value={mine.note} maxLength={2000} onChange={(e) => change(step.id, { note: e.target.value })} className="mt-1 block w-full rounded border border-line bg-paper p-2" />
                </label>
              </div>
              <details className="mt-3 text-sm" open={mine.state === "stuck" || undefined}>
                <summary className="cursor-pointer">If the trail stops here</summary>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  {step.ifStuck.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              </details>
            </li>
          );
        })}
      </ol>
      {flagged.length > 0 && (
        <p role="alert" className="text-sm text-warn">
          {NOTE_WARNING[flagged[0].kind]} It&rsquo;s in your note under &ldquo;{flagged[0].step}&rdquo;: &ldquo;{flagged[0].match}&rdquo;. If you have evidence of a crime, <Link href="/report">here is who to take it to</Link>.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={download} className="rounded bg-ink px-4 py-2 font-semibold text-paper">
          Save the case file
        </button>
        <span className="text-sm text-muted">A text file with the rows, the ordinary reasons, your notes, and a list of the photos and videos below, with the date and exact place each one carries. It goes to your computer and nowhere else.</span>
      </div>
      <EvidenceBox caseId={id} question={question} />
    </section>
  );
}
