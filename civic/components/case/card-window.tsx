"use client";

import { useMemo, useState } from "react";

import { FoundIn } from "@/components/case/found-in";
import { BUTTON, BasisMark, BasisPicker, CardName, FIELD, MAIN, Window, titleOf, type Desk } from "@/components/case/kit";
import { LookUp } from "@/components/case/look-up";
import { Thumb } from "@/components/case/thumb";
import { whenLabel } from "@/lib/case/cards";
import { KINDS, LONGEST, ROLES, newCard, safeLink, withoutCard, type Card, type Kind, type Role } from "@/lib/case/model";
import { ASKS } from "@/lib/case/words";
import { NOTE_WARNING, checkText } from "@/lib/rules/moderation";

/** One card: everything on it, what it is joined to, and what its words hold. */
export function CardWindow({ desk, id, kind, onClose }: { desk: Desk; id: string; kind?: Kind; onClose: () => void }) {
  const kept = desk.state.by.get(id);
  if (kind === undefined && !kept)
    return (
      <Window title="This card is gone" onClose={onClose}>
        <p>It was removed, perhaps in another tab.</p>
      </Window>
    );
  return kept?.kind === "file" ? <FileWindow desk={desk} card={kept} onClose={onClose} /> : <WrittenWindow key={id} desk={desk} id={id} kind={kept?.kind ?? kind!} kept={kept} onClose={onClose} />;
}

function WrittenWindow({ desk, id, kind, kept, onClose }: { desk: Desk; id: string; kind: Kind; kept?: Card; onClose: () => void }) {
  // Only what was typed here is written, so a change made in another tab to the rest of the card stays.
  const [typed, setTyped] = useState<Partial<Card>>({});
  const [also, setAlso] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const card: Card = { ...(kept ?? newCard(id, kind, "")), ...typed };
  const set = (part: Partial<Card>) => setTyped((was) => ({ ...was, ...part }));
  const asks = ASKS[kind as keyof typeof ASKS];
  const unsaved = Object.keys(typed).length > 0 || also !== null;
  const subject = kind === "person" || kind === "organisation" || kind === "place";
  const badLink = card.link.trim() !== "" && safeLink(card.link.trim()) === "";
  const warning = useMemo(() => {
    const found = checkText([card.text, card.where].join("\n")).find((f) => f.kind === "street-address" || f.kind === "personal-details" || f.kind === "accusation");
    return found && (found.kind === "accusation" ? `“${found.match}” says someone did wrong, as a fact. Write what you saw or what the record shows, and let police draw the conclusion.` : NOTE_WARNING[found.kind]);
  }, [card.text, card.where]);

  async function save() {
    const now = new Date().toISOString();
    const given: Partial<Card> = { ...typed };
    if (given.title !== undefined) given.title = given.title.trim();
    if (given.link !== undefined) given.link = safeLink(given.link.trim());
    if (also !== null) given.also = [...new Set(also.split(",").map((n) => n.trim()).filter(Boolean))].slice(0, 12).map((n) => n.slice(0, LONGEST.title));
    const name = titleOf({ ...card, ...given });
    if (await desk.act(`${kept ? "Changed" : "Added"} “${name}”`, (doc) => ({ ...doc, cards: { ...doc.cards, [id]: { ...(doc.cards[id] ?? newCard(id, kind, now)), ...given, changed: now } } }))) {
      setTyped({});
      setAlso(null);
      if (!kept) onClose();
    }
  }

  return (
    <Window title={kept ? `${KINDS[kind].name}: ${titleOf(kept)}` : `New ${KINDS[kind].name.toLowerCase()}`} unsaved={unsaved} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="block font-semibold">
          {asks.title}
          <input value={card.title} onChange={(e) => set({ title: e.target.value })} maxLength={LONGEST.title} required={kind !== "note"} autoFocus={!kept} className={FIELD} />
        </label>
        <label className="block font-semibold">
          {asks.text}
          {asks.hint && <span className="block font-normal text-muted">{asks.hint}</span>}
          <textarea value={card.text} onChange={(e) => set({ text: e.target.value })} maxLength={LONGEST.text} rows={kind === "note" || kind === "record" || kind === "event" ? 5 : 3} className={FIELD} />
        </label>
        {warning && (
          <p role="alert" className="text-warn">
            {warning}
          </p>
        )}
        {!subject && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="font-semibold">
              Day
              <input type="date" value={card.day} max="2100-12-31" onChange={(e) => set({ day: e.target.value, ...(e.target.value ? {} : { time: "", until: "" }) })} className={FIELD} />
            </label>
            <label className="font-semibold">
              Time, if you know it
              <input type="time" value={card.time} disabled={!card.day} onChange={(e) => set({ time: e.target.value })} className={FIELD} />
            </label>
            {kind === "event" && (
              <label className="font-semibold">
                Last day, if it ran on
                <input type="date" value={card.until} min={card.day} max="2100-12-31" disabled={!card.day} onChange={(e) => set({ until: e.target.value })} className={FIELD} />
              </label>
            )}
            <label className="font-semibold">
              Where
              <input value={card.where} onChange={(e) => set({ where: e.target.value })} maxLength={LONGEST.where} className={FIELD} />
            </label>
            <label className="flex items-center gap-2 sm:col-span-2">
              <input type="checkbox" checked={card.roughly} onChange={(e) => set({ roughly: e.target.checked })} />
              The day is a best guess
            </label>
          </div>
        )}
        {kind === "person" && (
          <>
            <label className="block font-semibold">
              Who they are to this
              <select value={card.role} onChange={(e) => set({ role: e.target.value as Role })} className={FIELD}>
                {(Object.keys(ROLES) as Role[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLES[r]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block font-semibold">
              How do you know it’s them?
              <span className="block font-normal text-muted">“I’ve met them”, “their neighbour told me”, “it only looks like them”. Nothing here can tell you who is in a photo.</span>
              <input value={card.sure} onChange={(e) => set({ sure: e.target.value })} maxLength={LONGEST.sure} className={FIELD} />
            </label>
          </>
        )}
        {subject && (
          <label className="block font-semibold">
            Other names or spellings, with commas between
            <input
              value={also ?? card.also.join(", ")}
              onChange={(e) => setAlso(e.target.value)}
              maxLength={500}
              className={FIELD}
            />
          </label>
        )}
        <BasisPicker value={card.basis} onChange={(basis) => set({ basis })} legend={subject ? "How do you know they’re part of this?" : "How do you know?"} />
        <label className="block font-semibold">
          {card.basis === "told" ? "Who told you, and when?" : "Where it came from"}
          <input value={card.source} onChange={(e) => set({ source: e.target.value })} maxLength={LONGEST.source} className={FIELD} />
        </label>
        {(kind === "record" || kind === "organisation" || kind === "place") && (
          <label className="block font-semibold">
            A web page for it
            <input value={card.link} onChange={(e) => set({ link: e.target.value })} maxLength={2000} inputMode="url" placeholder="https://" aria-invalid={badLink} className={FIELD} />
            {badLink && <span className="block font-normal text-warn">Start it with https://</span>}
          </label>
        )}
        {kind === "organisation" && <LookUp name={card.title} records={card.records} onChange={(records) => set({ records })} />}
        <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center gap-3 border-t border-line bg-card px-4 py-3">
          <button type="submit" className={MAIN} disabled={kept !== undefined && !unsaved}>
            {kept ? "Save" : "Add"}
          </button>
          {kept && !unsaved && <span className="text-muted">Saved</span>}
          {kept &&
            (removing ? (
              <span className="flex flex-wrap items-center gap-3">
                It goes with its links. You can undo it.
                <button
                  type="button"
                  className={BUTTON}
                  onClick={() => {
                    onClose();
                    void desk.act(`Removed “${titleOf(kept)}”`, (doc) => withoutCard(doc, id));
                  }}
                >
                  Remove it
                </button>
                <button type="button" className="underline" onClick={() => setRemoving(false)}>
                  Keep it
                </button>
              </span>
            ) : (
              <button type="button" className="underline" onClick={() => setRemoving(true)}>
                Remove
              </button>
            ))}
        </div>
      </form>
      {kept && !unsaved && <FoundIn desk={desk} card={kept} />}
      {kept && <JoinedTo desk={desk} card={kept} />}
      {kept && <LeaveOut desk={desk} card={kept} />}
    </Window>
  );
}

function FileWindow({ desk, card, onClose }: { desk: Desk; card: Card; onClose: () => void }) {
  const item = desk.items.find((i) => i.id === card.id)!;
  return (
    <Window title={`${KINDS.file.name}: ${titleOf(card)}`} onClose={onClose}>
      <Thumb item={item} alt={card.title} className="max-h-72 rounded border border-line" />
      <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[max-content_1fr]">
        <dt className="text-muted">When</dt>
        <dd>{whenLabel(card) || "Not known"}</dd>
        <dt className="text-muted">Where</dt>
        <dd>{card.where || "Not known"}</dd>
        <dt className="text-muted">How it came to you</dt>
        <dd>{card.source || "Not written down"}</dd>
        <dt className="text-muted">File</dt>
        <dd>{item.name}</dd>
      </dl>
      <button
        type="button"
        className={BUTTON}
        onClick={() => {
          onClose();
          desk.go("collect");
        }}
      >
        Change these, or look closer
      </button>
      <FoundIn desk={desk} card={card} />
      <JoinedTo desk={desk} card={card} />
      <LeaveOut desk={desk} card={card} />
    </Window>
  );
}

function JoinedTo({ desk, card }: { desk: Desk; card: Card }) {
  const ties = desk.state.ties.filter((t) => t.from === card.id || t.to === card.id);
  return (
    <section aria-label="Joined to">
      <h3 className="font-semibold">Joined to</h3>
      {ties.length === 0 ? (
        <p className="text-muted">Nothing yet.</p>
      ) : (
        <ul className="mt-1 divide-y divide-line">
          {ties.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <span>
                {t.from === card.id ? "It" : <CardName desk={desk} id={t.from} />} {t.how} {t.to === card.id ? "it" : <CardName desk={desk} id={t.to} />}
              </span>
              <BasisMark basis={t.basis} />
              <button type="button" className="underline" aria-label={`Change the link: ${titleOf(desk.state.by.get(t.from))} ${t.how} ${titleOf(desk.state.by.get(t.to))}`} onClick={() => desk.join({ tie: t.id })}>
                Change
              </button>
            </li>
          ))}
        </ul>
      )}
      {desk.state.cards.length > 1 && (
        <button type="button" className={`${BUTTON} mt-2`} onClick={() => desk.join({ from: card.id })}>
          Join it to another card
        </button>
      )}
    </section>
  );
}

function LeaveOut({ desk, card }: { desk: Desk; card: Card }) {
  const out = Object.hasOwn(desk.doc.out, card.id);
  return (
    <label className="flex items-start gap-2">
      <input
        type="checkbox"
        className="mt-1"
        checked={out}
        onChange={() =>
          void desk.act(`${out ? "Put back" : "Left out"} “${titleOf(card)}” ${out ? "in" : "of"} the file for police`, (doc) => {
            const { [card.id]: was, ...rest } = doc.out;
            return { ...doc, out: was ? rest : { ...doc.out, [card.id]: true } };
          })
        }
      />
      Leave this out of the file for police. The file will say that something was left out.
    </label>
  );
}
