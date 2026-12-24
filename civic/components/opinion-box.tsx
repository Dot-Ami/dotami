"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { load, save } from "@/lib/local-store";

import { LetterBox } from "./letter-box";

type View = "fine" | "against" | "unsure" | null;

const CHOICES: { value: Exclude<View, null>; label: string }[] = [
  { value: "fine", label: "I'm fine with it" },
  { value: "against", label: "I don't like it" },
  { value: "unsure", label: "I need to know more" },
];

/**
 * The person's own view of a piece of spending, and what they can do with it. It is kept in this
 * browser and shown back to nobody else: no counts, no "most Albertans think", nothing to sway it.
 * With no `letter`, the money is federal, and an MLA is the wrong person to write to.
 */
export function OpinionBox({ id, subject, letter }: { id: string; subject: string; letter?: string }) {
  const [view, setView] = useState<View>(null);
  useEffect(() => setView(load<View>(`view:${id}`, null)), [id]);
  return (
    <section aria-labelledby={`view-${id}`} className="rounded border border-line bg-card p-4">
      <h2 id={`view-${id}`} className="text-lg font-semibold">
        What do you think of this spending?
      </h2>
      <p className="text-sm text-muted">Only you see your answer. It stays in this browser.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {CHOICES.map((c) => (
          <button
            key={c.value}
            type="button"
            aria-pressed={view === c.value}
            className={`rounded border px-3 py-1.5 ${view === c.value ? "border-ink bg-ink text-paper" : "border-line bg-paper"}`}
            onClick={() => {
              const next = view === c.value ? null : c.value;
              setView(next);
              save(`view:${id}`, next);
            }}
          >
            {c.label}
          </button>
        ))}
      </div>
      {view === "fine" && (
        <p className="mt-3">
          Then say that too. Budgets get cut when nobody speaks up for them: <Link href="/say">ways to have your say</Link>.
        </p>
      )}
      {view === "unsure" && (
        <p className="mt-3">
          Fair. Look at the programs and years below, see <Link href="/learn">how public money moves</Link>, or{" "}
          <Link href="/say#access-request">ask for the records</Link>.
        </p>
      )}
      {view === "against" && !letter && <p className="mt-3">This is federal money, so write to your member of Parliament, not your MLA. Name the spending, say why, and say what you&rsquo;d want instead.</p>}
      {view === "against" && letter && (
        <div className="mt-3 space-y-3">
          <p>
            Start with your MLA: name the spending, say why, and say what you&rsquo;d want instead. <Link href="/say">Find yours, and the stronger steps after that</Link>.
          </p>
          <LetterBox id={`view-${id}`} title={`A letter to start from, about ${subject}`} start={letter} sendTo={{ label: "Find your MLA", url: "/say#mla" }} />
        </div>
      )}
    </section>
  );
}
