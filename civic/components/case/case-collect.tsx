"use client";

import { useEffect, useState } from "react";

import { FoundIn } from "@/components/case/found-in";
import { BUTTON, BasisMark, BasisPicker, FIELD, KindIcon, MAIN, titleOf, type Desk } from "@/components/case/kit";
import { EvidenceBox } from "@/components/evidence-box";
import { byWhen, filesOf, whenLabel } from "@/lib/case/cards";
import { KINDS, LONGEST, WRITTEN, newCard, type Basis, type Card, type Kind } from "@/lib/case/model";
import { LOOSE, listItems, moveItem, type EvidenceItem } from "@/lib/evidence/store";

/** Everything goes in here: a note first, because that is how most things arrive. */
export function CaseCollect({ desk, onFiles }: { desk: Desk; onFiles: () => void }) {
  const { state } = desk;
  const [fresh, setFresh] = useState("");
  const written = state.cards.filter((c) => c.kind !== "file");
  const freshCard = state.by.get(fresh);

  return (
    <div className="space-y-6">
      <QuickNote desk={desk} onKept={setFresh} />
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

      <LooseFiles desk={desk} onMoved={onFiles} />
      <EvidenceBox caseId={filesOf(desk.doc.id)} onChange={onFiles} />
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

function QuickNote({ desk, onKept }: { desk: Desk; onKept: (id: string) => void }) {
  const [text, setText] = useState("");
  const [basis, setBasis] = useState<Basis>("saw");
  const [source, setSource] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="space-y-3 rounded border border-line bg-card p-4 text-sm"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || !text.trim()) return;
        setBusy(true);
        const id = crypto.randomUUID();
        // Its first words are its title, so there is one box to fill and not two.
        const first = text.trim().split(/\n|(?<=[.!?])\s/)[0];
        const title = first.length <= 60 ? first.replace(/\.$/, "") : `${first.slice(0, 60).replace(/\s+\S*$/, "")}…`;
        const kept = await desk.act(`Wrote a note: “${title}”`, (doc) => ({ ...doc, cards: { ...doc.cards, [id]: newCard(id, "note", new Date().toISOString(), { title, text: text.trim(), basis, source: basis === "told" ? source.trim() : "" }) } }));
        setBusy(false);
        if (!kept) return; // The words stay in the box.
        setText("");
        setSource("");
        onKept(id);
      }}
    >
      <label className="block text-lg font-semibold">
        Write down what you know
        <span className="block text-sm font-normal text-muted">One thing at a time: what you saw, heard or were told. Names and days in it are picked out for you to add.</span>
        <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={LONGEST.text} rows={4} className={`${FIELD} text-base`} />
      </label>
      {text.trim() !== "" && (
        <>
          <BasisPicker value={basis} onChange={setBasis} />
          {basis === "told" && (
            <label className="block font-semibold">
              Who told you, and when?
              <input value={source} onChange={(e) => setSource(e.target.value)} maxLength={LONGEST.source} className={FIELD} />
            </label>
          )}
        </>
      )}
      <button type="submit" className={MAIN} disabled={busy || !text.trim()}>
        Keep this note
      </button>
    </form>
  );
}

/** Photos added on the Photos and videos page, before there was a case for them. */
function LooseFiles({ desk, onMoved }: { desk: Desk; onMoved: () => void }) {
  const [loose, setLoose] = useState<EvidenceItem[]>([]);
  const [wrong, setWrong] = useState("");
  useEffect(() => void listItems(LOOSE).then(setLoose, () => undefined), [desk.items]);
  if (loose.length === 0) return null;
  return (
    <details className="rounded border border-line bg-card p-3 text-sm">
      <summary className="cursor-pointer">
        Bring in {loose.length} file{loose.length === 1 ? "" : "s"} from your Photos and videos page
      </summary>
      <ul className="mt-2 space-y-2 [overflow-wrap:anywhere]">
        {loose.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-3">
            {i.name}
            <button type="button" className={BUTTON} aria-label={`Bring in ${i.name}`} onClick={() => void moveItem(i.id, filesOf(desk.doc.id)).then(onMoved, () => setWrong(`${i.name} couldn’t be moved.`))}>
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
