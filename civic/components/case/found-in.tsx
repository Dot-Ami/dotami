"use client";

import { useMemo, useRef, useState } from "react";

import { BUTTON, KindIcon, titleOf, useOne, type Desk } from "@/components/case/kit";
import { DETAIL_NAMES, days, details, names, plain } from "@/lib/case/extract";
import { KINDS, isSubject, newCard, newTie, sameTie, type Card, type CaseDoc, type Kind } from "@/lib/case/model";
import { formatDate } from "@/lib/dates";

/**
 * Names, days and numbers in someone's words, offered as cards. A computer picks them out by their
 * shape, so it misses some and gets some wrong: nothing is added until the person presses.
 */
export function FoundIn({ desk, card }: { desk: Desk; card: Card }) {
  const { state, act } = desk;
  const [kinds, setKinds] = useState<Record<string, Kind | undefined>>({});
  const [asked, setAsked] = useState("");
  const [used, setUsed] = useState(false);
  const top = useRef<HTMLParagraphElement>(null);
  const one = useOne();
  const text = `${card.title}\n${card.text}`;
  const found = useMemo(() => ({ names: names(text), days: days(text), details: details(text) }), [text]);

  const known = (name: string, cards: Card[] = state.cards) => cards.find((c) => isSubject(c.kind) && [c.title, ...c.also].some((n) => plain(n) === plain(name)));
  const joined = (id: string) => state.ties.some((t) => sameTie(t, { from: id, to: card.id }));
  const people = found.names.flatMap((n) => {
    const there = known(n.name);
    return there && (there.id === card.id || joined(there.id)) ? [] : [{ ...n, there }];
  });
  const newDays = found.days.filter((d) => d.day !== card.day && !state.ties.some((t) => (t.from === card.id || t.to === card.id) && [t.from, t.to].some((id) => state.by.get(id)?.day === d.day)));
  if (people.length + newDays.length + found.details.length === 0)
    return used ? (
      <p ref={top} tabIndex={-1} className="text-sm text-muted">
        Everything found in “{titleOf(card)}” is on a card.
      </p>
    ) : null;

  // The button that was pressed goes away, so the focus is moved to the top of this list.
  const press = (words: string, how: (doc: CaseDoc) => CaseDoc) =>
    one(async () => {
      if (!(await act(words, how))) return;
      setUsed(true);
      top.current?.focus();
    });
  // Naming someone in your own words isn't seeing them do anything. How they come into it is for the person to say, so it waits as a guess.
  const from = { basis: card.basis === "saw" ? ("guess" as const) : card.basis, source: card.source };

  return (
    <section aria-label="Found in these words" className="space-y-2 rounded border border-line bg-paper p-3 text-sm">
      <p ref={top} tabIndex={-1} className="font-semibold">
        Found in “{titleOf(card)}”
      </p>
      <ul className="space-y-2">
        {people.map(({ name, kind, there }) => {
          const as = kinds[name] ?? kind;
          return (
            <li key={name} className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{name}</span>
              {!there && (
                <select id={`kind-${plain(name).replaceAll(" ", "-")}`} aria-label={`What is ${name}?`} value={as} onChange={(e) => (setAsked(""), setKinds({ ...kinds, [name]: e.target.value as Kind }))} className="rounded border border-line bg-card p-1">
                  {as === "" && <option value="">Person or not?</option>}
                  {(["person", "organisation", "place"] as const).map((k) => (
                    <option key={k} value={k}>
                      {KINDS[k].name}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                className={BUTTON}
                onClick={() => {
                  if (!there && as === "") {
                    setAsked(name);
                    return document.getElementById(`kind-${plain(name).replaceAll(" ", "-")}`)?.focus();
                  }
                  void press(there ? `Joined “${name}” to “${titleOf(card)}”` : `Added “${name}” from “${titleOf(card)}”`, (doc) => {
                    // Looked for again in the case as it stands, which another tab may have added to.
                    const same = there ?? known(name, Object.values(doc.cards));
                    const [now, id] = [new Date().toISOString(), same?.id ?? crypto.randomUUID()];
                    if (same && Object.values(doc.ties).some((t) => sameTie(t, { from: id, to: card.id }))) return doc;
                    const tie = newTie(crypto.randomUUID(), id, card.id, "is named in", card.basis, now);
                    return { ...doc, cards: same ? doc.cards : { ...doc.cards, [id]: newCard(id, as as Kind, now, { title: name, ...from }) }, ties: { ...doc.ties, [tie.id]: tie } };
                  });
                }}
              >
                {there ? "Join them" : "Add a card"}
              </button>
              {asked === name && (
                <span role="alert" className="text-warn">
                  Say what it is first.
                </span>
              )}
              {there && <span className="text-muted">There is a card with this name. Check that it’s the same {KINDS[there.kind].name.toLowerCase()}.</span>}
            </li>
          );
        })}
        {newDays.map((d) => (
          <li key={`${d.day}${d.shown}`} className="flex flex-wrap items-center gap-2">
            <KindIcon kind="event" />
            <span className="font-semibold">
              {formatDate(d.day)}
              {d.time && ` at ${d.time}`}
            </span>
            {!card.day && card.kind !== "file" && (
              <button type="button" className={BUTTON} onClick={() => void press(`Set the day of “${titleOf(card)}”`, (doc) => (doc.cards[card.id] ? { ...doc, cards: { ...doc.cards, [card.id]: { ...doc.cards[card.id], day: d.day, time: d.time, changed: new Date().toISOString() } } } : doc))}>
                It’s this {KINDS[card.kind].name.toLowerCase()}’s day
              </button>
            )}
            <button
              type="button"
              className={BUTTON}
              onClick={() =>
                void one(async () => {
                  const id = crypto.randomUUID();
                  const kept = await act(`Added an event on ${formatDate(d.day)} from “${titleOf(card)}”`, (doc) => {
                    const now = new Date().toISOString();
                    const tie = newTie(crypto.randomUUID(), card.id, id, "mentions", card.basis, now);
                    return { ...doc, cards: { ...doc.cards, [id]: newCard(id, "event", now, { title: `On ${formatDate(d.day)}`, day: d.day, time: d.time, ...from }) }, ties: { ...doc.ties, [tie.id]: tie } };
                  });
                  if (kept) desk.open(id);
                })
              }
            >
              Something happened that day
            </button>
          </li>
        ))}
      </ul>
      {found.details.length > 0 && (
        <p className="text-muted">
          Also here: {found.details.map((d) => `${DETAIL_NAMES[d.kind]} ${d.shown}`).join(", ")}. If another card has the same one, you’ll see it under Make sense.
        </p>
      )}
    </section>
  );
}
