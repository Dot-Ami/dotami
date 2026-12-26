"use client";

import { useId, useState } from "react";

import { BUTTON, BasisPicker, CardOptions, FIELD, MAIN, Window, titleOf, useOne, type Desk } from "@/components/case/kit";
import { KINDS, LONGEST, isSubject, newTie, type Basis, type Tie } from "@/lib/case/model";
import { ways } from "@/lib/case/words";

/** How two cards are joined, in the person's own words, and what shows it. */
export function JoinWindow({ desk, given, onClose }: { desk: Desk; given: { from?: string; to?: string } | { tie: string }; onClose: () => void }) {
  const kept = "tie" in given ? desk.state.ties.find((t) => t.id === given.tie) : undefined;
  const [was, setWas] = useState(kept);
  if (kept && kept !== was) setWas(kept);
  const lost = kept ? undefined : was;
  const start = "tie" in given ? {} : given;
  const [typed, setTyped] = useState<Partial<Tie>>(start);
  const [touched, setTouched] = useState(false);
  // Made once, so pressing twice can't make two links.
  const [fresh] = useState(() => crypto.randomUUID());
  const one = useOne();
  const list = useId();
  if ("tie" in given && !kept && !(lost && touched))
    return (
      <Window title="This link is gone" onClose={onClose}>
        <p>It was removed, perhaps in another tab.</p>
      </Window>
    );
  const tie = { from: "", to: "", how: "", basis: null as Basis | null, proof: [] as string[], note: "", ...was, ...typed };
  const set = (part: Partial<Tie>) => {
    setTouched(true);
    setTyped((was) => ({ ...was, ...part }));
  };
  const { cards, by } = desk.state;
  const [from, to] = [by.get(tie.from), by.get(tie.to)];
  const offered = from && to ? ways(from.kind, to.kind) : [];
  const pieces = cards.filter((c) => !isSubject(c.kind) && c.id !== tie.from && c.id !== tie.to);
  const ready = from && to && from !== to && tie.how.trim() !== "" && tie.basis;
  const sentence = from && to && from !== to && tie.how.trim() ? `${titleOf(from)} ${tie.how.trim()} ${titleOf(to)}` : "";

  async function save() {
    if (!ready) return;
    const now = new Date().toISOString();
    const id = was?.id ?? fresh;
    const [basis, part] = [tie.basis!, { ...typed, how: tie.how.trim(), proof: tie.proof.filter((p) => p !== tie.from && p !== tie.to) }];
    const done = await desk.act(`${kept ? "Changed the link" : "Joined"}: ${sentence}`, (doc) => ({ ...doc, ties: { ...doc.ties, [id]: { ...(doc.ties[id] ?? lost ?? newTie(id, tie.from, tie.to, part.how, basis, now)), ...part, changed: now } } }));
    if (done) onClose();
  }

  return (
    <Window title={was ? "Change a link" : "Join two cards"} unsaved={touched} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void one(save);
        }}
      >
        {lost && (
          <p role="alert" className="rounded border border-warn bg-warn-bg px-3 py-2">
            This link was removed, perhaps in another tab. What you typed is still here. Press “Join them” to keep it.
          </p>
        )}
        <div className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_1fr]">
          <label className="font-semibold">
            This
            <select aria-label="This" value={tie.from} required onChange={(e) => set({ from: e.target.value })} className={FIELD}>
              <option value="">Pick a card</option>
              <CardOptions cards={cards} without={tie.to} />
            </select>
          </label>
          <label className="font-semibold">
            How
            <input value={tie.how} required onChange={(e) => set({ how: e.target.value })} maxLength={LONGEST.how} list={list} placeholder={offered[0] ?? "was at"} className={FIELD} />
            <datalist id={list}>
              {offered.map((w) => (
                <option key={w} value={w} />
              ))}
            </datalist>
          </label>
          <label className="font-semibold">
            That
            <select aria-label="That" value={tie.to} required onChange={(e) => set({ to: e.target.value })} className={FIELD}>
              <option value="">Pick a card</option>
              <CardOptions cards={cards} without={tie.from} />
            </select>
          </label>
        </div>
        {offered.length > 0 && (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Ways to say it">
            {offered.map((w) => (
              <button key={w} type="button" className={BUTTON} aria-pressed={tie.how === w} onClick={() => set({ how: w })}>
                {w}
              </button>
            ))}
            <button type="button" className="underline" onClick={() => set({ from: tie.to, to: tie.from })}>
              Swap the two
            </button>
          </div>
        )}
        {sentence && (
          <p className="rounded border border-line bg-paper px-3 py-2">
            It will read: <strong>{sentence}</strong>
          </p>
        )}
        <BasisPicker value={tie.basis} onChange={(basis) => set({ basis })} />
        {pieces.length > 0 && (
          <fieldset>
            <legend className="font-semibold">What shows it?</legend>
            <div className="mt-1 max-h-40 space-y-1 overflow-y-auto rounded border border-line bg-paper p-2">
              {pieces.map((c) => (
                <label key={c.id} className="flex items-start gap-2">
                  <input type="checkbox" className="mt-1" checked={tie.proof.includes(c.id)} onChange={(e) => set({ proof: e.target.checked ? [...tie.proof, c.id] : tie.proof.filter((p) => p !== c.id) })} />
                  <span>
                    {titleOf(c)} <span className="text-muted">({KINDS[c.kind].name.toLowerCase()})</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <label className="block font-semibold">
          Anything to add
          <input value={tie.note} onChange={(e) => set({ note: e.target.value })} maxLength={LONGEST.note} className={FIELD} />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className={MAIN}>
            {kept ? "Save" : "Join them"}
          </button>
          {kept && (
            <button
              type="button"
              className="underline"
              onClick={() => {
                onClose();
                void desk.act(`Removed the link: ${titleOf(by.get(kept.from))} ${kept.how} ${titleOf(by.get(kept.to))}`, (doc) => ({ ...doc, ties: Object.fromEntries(Object.entries(doc.ties).filter(([k]) => k !== kept.id)) }));
              }}
            >
              Remove this link
            </button>
          )}
        </div>
      </form>
    </Window>
  );
}
