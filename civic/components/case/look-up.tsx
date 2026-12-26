"use client";

import Link from "next/link";
import { useState } from "react";

import { BUTTON } from "@/components/case/kit";
import type { Card } from "@/lib/case/model";
import { factsOf, type OrgAnswer } from "@/lib/case/records";
import { formatDate } from "@/lib/dates";
import { dollars } from "@/lib/money/rules";

/** An organisation in Alberta's public records. The name on the card is all that is asked about, and only when the button is pressed. */
export function LookUp({ name, records, onChange }: { name: string; records: Card["records"]; onChange: (records: Card["records"]) => void }) {
  const [found, setFound] = useState<{ name: string; slug: string }[] | null>(null);
  const [words, setWords] = useState("");

  async function ask<T>(path: string): Promise<T | null> {
    const answer = path.startsWith("?") ? await fetch(`/api/v0/money/search${path}`) : await fetch(`/api/v0/money/organisations/${path}`);
    if (answer.status === 503) throw new Error("The public records aren’t on this computer yet.");
    if (!answer.ok) throw new Error("That didn’t work. Try again.");
    return (await answer.json()) as T;
  }
  const say = (error: unknown) => setWords(error instanceof TypeError ? "The site didn’t answer. Is it still running?" : (error as Error).message);

  async function search() {
    setWords("Looking…");
    setFound(null);
    try {
      const list = (await ask<{ data: { name: string; slug: string }[] }>(`?q=${encodeURIComponent(name.slice(0, 100))}`))!.data.slice(0, 8);
      setFound(list);
      setWords(list.length === 0 ? "No organisation by that name is in the records here. They hold Alberta grants, contracts and supplier payments, so many honest firms aren’t in them." : "Which one is it? A shared name isn’t proof that it’s the same one.");
    } catch (error) {
      say(error);
    }
  }
  async function take(slug: string) {
    setWords("Reading…");
    try {
      const { data, builtOn } = (await ask<{ data: OrgAnswer; builtOn: string | null }>(encodeURIComponent(slug)))!;
      onChange({ slug: data.slug, read: builtOn ?? new Date().toISOString().slice(0, 10), facts: factsOf(data, dollars) });
      setFound(null);
      setWords("");
    } catch (error) {
      say(error);
    }
  }

  return (
    <section aria-label="Public records" className="space-y-2 rounded border border-line bg-paper p-3">
      <p className="font-semibold">Public records</p>
      {records ? (
        <>
          <ul className="list-disc space-y-1 pl-5">
            {records.facts.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
          <p className="text-muted">
            From records gathered on {formatDate(records.read)}. Being paid public money isn’t a sign of anything wrong.{" "}
            <Link href={`/org/${records.slug}`} target="_blank">
              See everything on it
            </Link>
          </p>
          <button type="button" className={BUTTON} onClick={() => onChange(null)}>
            Take this off the card
          </button>
        </>
      ) : (
        <button type="button" className={BUTTON} disabled={name.trim().length < 2} onClick={() => void search()}>
          Look it up
        </button>
      )}
      {found && found.length > 0 && (
        <ul className="space-y-1">
          {found.map((o) => (
            <li key={o.slug}>
              <button type="button" className="text-left underline" onClick={() => void take(o.slug)}>
                {o.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p role="status">{words}</p>
    </section>
  );
}
