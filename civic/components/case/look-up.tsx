"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import { BUTTON } from "@/components/case/kit";
import { isPlainlyOrganisation, phrases, plain } from "@/lib/case/extract";
import type { Card } from "@/lib/case/model";
import { factsOf, type OrgAnswer } from "@/lib/case/records";
import { formatDate } from "@/lib/dates";
import { dollars } from "@/lib/money/rules";

/**
 * An organisation in Alberta's public records. The name on the card is all that is asked about, and
 * only when the button is pressed. `people` are the names on the case's person cards: one of those is
 * never asked about, and a name that doesn't say it is a body's is asked about only after a yes.
 */
export function LookUp({ name, people, records, onChange }: { name: string; people: string[]; records: Card["records"]; onChange: (records: Card["records"]) => void }) {
  const [found, setFound] = useState<{ name: string; slug: string }[] | null>(null);
  const [words, setWords] = useState("");
  const [asking, setAsking] = useState(false);
  const top = useRef<HTMLParagraphElement>(null);
  const asked = name.trim().slice(0, 100);

  async function ask<T>(path: string): Promise<T | null> {
    const answer = path.startsWith("?") ? await fetch(`/api/v0/money/search${path}`) : await fetch(`/api/v0/money/organisations/${path}`);
    if (answer.status === 503) throw new Error("The public records aren’t on this computer yet.");
    if (!answer.ok) throw new Error("That didn’t work. Try again.");
    return (await answer.json()) as T;
  }
  const say = (error: unknown) => setWords(error instanceof TypeError ? "The site didn’t answer. Is it still running?" : (error as Error).message);

  function start() {
    const mine = people.map(plain).filter((n) => n.length >= 3);
    setFound(null);
    if (mine.includes(plain(asked))) return setWords(`“${asked}” is on one of your cards as a person. Only organisations can be looked up here.`);
    if (isPlainlyOrganisation(asked) && !mine.some((n) => phrases(asked).includes(` ${n} `))) return void search();
    setWords("");
    setAsking(true);
  }
  async function search() {
    setAsking(false);
    setWords("Looking…");
    setFound(null);
    try {
      const list = (await ask<{ data: { name: string; slug: string }[] }>(`?q=${encodeURIComponent(asked)}`))!.data.slice(0, 8);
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
      top.current?.focus();
    } catch (error) {
      say(error);
    }
  }

  return (
    <section aria-label="Public records" className="space-y-2 rounded border border-line bg-paper p-3">
      <p ref={top} tabIndex={-1} className="font-semibold">
        Public records
      </p>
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
      ) : asking ? (
        <div className="space-y-2">
          <p>
            This asks the site about “{asked}”, and sends nothing else. Is that an organisation, and not a person?
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" autoFocus className={BUTTON} onKeyDown={(e) => e.repeat && e.preventDefault()} onClick={() => void search()}>
              It’s an organisation
            </button>
            <button type="button" className="underline" onClick={() => setAsking(false)}>
              Don’t look it up
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className={BUTTON} disabled={asked.length < 2} onClick={start}>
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
