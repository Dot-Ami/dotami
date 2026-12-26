"use client";

import { useEffect, useRef, useState } from "react";

import { FoundIn } from "@/components/case/found-in";
import { BUTTON, BasisMark, BasisPicker, FIELD, KindIcon, MAIN, titleOf, useOne, type Desk } from "@/components/case/kit";
import { EvidenceBox } from "@/components/evidence-box";
import { byWhen, whenLabel } from "@/lib/case/cards";
import { KINDS, LONGEST, WRITTEN, newCard, type Basis, type Card, type Kind } from "@/lib/case/model";
import { filesOf } from "@/lib/case/steps";
import { LOOSE, listItems, moveItem, type EvidenceItem } from "@/lib/evidence/store";

/** A note that isn't kept yet. The case holds on to it, so it is still there after a look at the map. */
export interface NoteDraft {
  text: string;
  basis: Basis | null;
  source: string;
}
export const NO_NOTE: NoteDraft = { text: "", basis: null, source: "" };

/** Everything goes in here: a note first, because that is how most things arrive. */
export function CaseCollect({ desk, note, onNote }: { desk: Desk; note: NoteDraft; onNote: (note: NoteDraft) => void }) {
  const { state } = desk;
  const [fresh, setFresh] = useState("");
  const written = state.cards.filter((c) => c.kind !== "file");
  const freshCard = state.by.get(fresh);

  return (
    <div className="space-y-6">
      <QuickNote desk={desk} note={note} onNote={onNote} onKept={setFresh} />
      {freshCard && <FoundIn key={fresh} desk={desk} card={freshCard} />}

      <section aria-labelledby="cards" className="space-y-3">
        <h2 id="cards" className="text-lg font-semibold">
          Cards
        </h2>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Add a card">
          {WRITTEN.map((kind) => (
            <button key={kind} type="button" className={BUTTON} onClick={() => desk.open({ kind })} title={KINDS[kind].hint}>
              <KindIcon kind={kind} /> Add {/^[aeiou]/i.test(KINDS[kind].name) ? "an" : "a"} {KINDS[kind].name.toLowerCase()}
            </button>
          ))}
        </div>
        {written.length === 0 ? (
          <p className="text-sm text-muted">No cards yet. Write a note above, or add the first thing that happened.</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2" data-testid="cards">
            {WRITTEN.map((kind) => {
              const some = written.filter((c) => c.kind === kind).sort((a, b) => (a.day && b.day ? byWhen(a, b) : a.day ? -1 : b.day ? 1 : a.title.localeCompare(b.title)));
              return some.length > 0 && <CardGroup key={kind} desk={desk} kind={kind} cards={some} />;
            })}
          </div>
        )}
      </section>

      <LooseFiles desk={desk} />
      <EvidenceBox caseId={filesOf(desk.doc.id)} />
    </div>
  );
}

function CardGroup({ desk, kind, cards }: { desk: Desk; kind: Kind; cards: Card[] }) {
  return (
    <section aria-label={KINDS[kind].many}>
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <KindIcon kind={kind} /> {KINDS[kind].many} ({cards.length})
      </h3>
      <ul className="mt-1 divide-y divide-line rounded border border-line bg-card [overflow-wrap:anywhere]">
        {cards.map((c) => {
          const links = desk.state.ties.filter((t) => t.from === c.id || t.to === c.id).length;
          return (
            <li key={c.id}>
              <button type="button" className="block w-full px-3 py-2 text-left hover:bg-paper" onClick={() => desk.open(c.id)}>
                <span className="font-semibold">{titleOf(c)}</span>
                <span className="flex flex-wrap items-center gap-x-3 text-sm text-muted">
                  {whenLabel(c) && <span>{whenLabel(c)}</span>}
                  <BasisMark basis={c.basis} />
                  <span>{links === 0 ? "Not joined to anything" : `${links} link${links === 1 ? "" : "s"}`}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function QuickNote({ desk, note, onNote, onKept }: { desk: Desk; note: NoteDraft; onNote: (note: NoteDraft) => void; onKept: (id: string) => void }) {
  const { text, basis, source } = note;
  const one = useOne();
  async function keep() {
    if (!text.trim() || !basis) return;
    const id = crypto.randomUUID();
    // Its first words are its title, so there is one box to fill and not two.
    const first = text.trim().split(/\n|(?<=[.!?])\s/)[0];
    const title = first.length <= 60 ? first.replace(/\.$/, "") : `${first.slice(0, 60).replace(/\s+\S*$/, "")}…`;
    const kept = await desk.act(`Wrote a note: “${title}”`, (doc) => ({ ...doc, cards: { ...doc.cards, [id]: newCard(id, "note", new Date().toISOString(), { title, text: text.trim(), basis, source: basis === "told" ? source.trim() : "" }) } }));
    if (!kept) return; // The words stay in the box.
    onNote(NO_NOTE); // How the last thing was known says nothing about the next, so that is asked again.
    onKept(id);
  }
  return (
    <form
      className="space-y-3 rounded border border-line bg-card p-4 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        void one(keep);
      }}
    >
      <label className="block text-lg font-semibold">
        Write down what you know
        <span className="block text-sm font-normal text-muted">One thing at a time: what you saw, heard or were told. Names and days in it are picked out for you to add.</span>
        <textarea value={text} onChange={(e) => onNote({ ...note, text: e.target.value })} maxLength={LONGEST.text} rows={4} className={`${FIELD} text-base`} />
      </label>
      {text.trim() !== "" && (
        <>
          <BasisPicker value={basis} onChange={(next) => onNote({ ...note, basis: next })} />
          {basis === "told" && (
            <label className="block font-semibold">
              Who told you, and when?
              <input value={source} onChange={(e) => onNote({ ...note, source: e.target.value })} maxLength={LONGEST.source} className={FIELD} />
            </label>
          )}
        </>
      )}
      <button type="submit" className={MAIN} aria-disabled={!text.trim()}>
        Keep this note
      </button>
    </form>
  );
}

/** Photos added on the Photos and videos page, before there was a case for them. */
function LooseFiles({ desk }: { desk: Desk }) {
  const top = useRef<HTMLElement>(null);
  const [loose, setLoose] = useState<EvidenceItem[]>([]);
  const [wrong, setWrong] = useState("");
  useEffect(() => void listItems(LOOSE).then(setLoose, () => undefined), [desk.items]);
  if (loose.length === 0) return null;
  return (
    <details className="rounded border border-line bg-card p-3 text-sm">
      <summary ref={top} className="cursor-pointer">
        Bring in {loose.length} file{loose.length === 1 ? "" : "s"} from your Photos and videos page
      </summary>
      <ul className="mt-2 space-y-2 [overflow-wrap:anywhere]">
        {loose.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-3">
            {i.name}
            <button type="button" className={BUTTON} aria-label={`Bring in ${i.name}`} onClick={() => void moveItem(i.id, filesOf(desk.doc.id)).then(() => top.current?.focus(), () => setWrong(`${i.name} couldn’t be moved.`))}>
              Bring it in
            </button>
          </li>
        ))}
      </ul>
      {wrong && (
        <p role="alert" className="text-warn">
          {wrong}
        </p>
      )}
    </details>
  );
}
