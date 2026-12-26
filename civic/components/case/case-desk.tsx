"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { CardWindow } from "@/components/case/card-window";
import { CaseCollect, NO_NOTE, type NoteDraft } from "@/components/case/case-collect";
import { CaseMap } from "@/components/case/case-map";
import { CasePolice } from "@/components/case/case-police";
import { CaseSense } from "@/components/case/case-sense";
import { CaseStory } from "@/components/case/case-story";
import { JoinWindow } from "@/components/case/join-window";
import { BUTTON, FIELD, MAIN, Problem, Window, useOne, type Desk, type Tab } from "@/components/case/kit";
import { makeBackup } from "@/lib/case/backup";
import { live } from "@/lib/case/cards";
import { findLinks } from "@/lib/case/find";
import { BASES, LONGEST, MOST, sinceBackup, type CaseDoc, type Kind } from "@/lib/case/model";
import { whenChanged } from "@/lib/case/steps";
import { change, removeCase, undo, wholeCase, type Whole } from "@/lib/case/store";
import { toCheck } from "@/lib/case/weigh";
import { giveFile } from "@/lib/evidence/picture";
import { getFile } from "@/lib/evidence/store";
import { albertaDay } from "@/lib/evidence/sun";
import { forget, load, save } from "@/lib/local-store";

const TABS: { id: Tab; name: string }[] = [
  { id: "collect", name: "Collect" },
  { id: "map", name: "Map" },
  { id: "story", name: "Story" },
  { id: "sense", name: "Make sense" },
  { id: "police", name: "For police" },
];
/** After this many changes with no backup, it is said out loud: the browser's copy is the only one. */
const NUDGE = 15;
const WHY = {
  gone: "This case was deleted, perhaps in another tab. Nothing was saved.",
  full: `That didn’t fit. A case holds up to ${MOST.cards} cards and ${MOST.ties} links.`,
  "changed since": "Something in the last change has been changed again since, so it can’t be taken back safely. Change it by hand.",
  nothing: "There is nothing to undo.",
};

/** The note being written, kept in this browser as it is typed: it outlives a reload, a link followed by mistake and a closed tab. */
const draftOf = (id: string) => `case-note:${id}`;
function draft(id: string): NoteDraft {
  const { text, basis, source } = load<Partial<NoteDraft>>(draftOf(id), {}) ?? {};
  return { text: typeof text === "string" ? text : "", basis: basis && Object.hasOwn(BASES, basis) ? basis : null, source: typeof source === "string" ? source : "" };
}

type Open = { card: string; kind?: Kind } | { join: Parameters<Desk["join"]>[0] } | null;

export function CaseDesk({ id }: { id: string }) {
  const router = useRouter();
  const [whole, setWhole] = useState<Whole | null | undefined>(undefined);
  const [tab, setTab] = useState<Tab>("collect");
  const [open, setOpen] = useState<Open>(null);
  const [note, setNote] = useState<NoteDraft>(NO_NOTE);
  const [problem, setProblem] = useState("");
  const [said, setSaid] = useState("");
  /** The photo change that Undo has already said it can't reach. */
  const [passed, setPassed] = useState(0);
  const tabs = useRef<HTMLDivElement>(null);
  const part = useRef<HTMLDivElement>(null);
  const one = useOne();
  const { doc, items = [], steps = [] } = whole ?? {};

  // Counts this tab's own changes, so a slow reading that began before one can't put the old case back on the screen.
  const mine = useRef(0);
  const acted = useRef(false);
  const read = useCallback(async () => {
    const before = mine.current;
    try {
      const found = await wholeCase(id);
      if (before === mine.current) setWhole(found);
    } catch {
      setWhole((was) => was ?? null);
      setProblem("This browser won’t open the case. A private window, or a setting that blocks site data, does that.");
    }
  }, [id]);

  // It is read again whenever it changes, here or in another tab, and when this tab is looked at again.
  useEffect(() => {
    void read();
    const stop = whenChanged(id, () => void read());
    const again = () => void read();
    window.addEventListener("focus", again);
    return () => {
      stop();
      window.removeEventListener("focus", again);
    };
  }, [id, read]);
  useEffect(() => {
    const here = window.location.hash.slice(1);
    if (TABS.some((t) => t.id === here)) setTab(here as Tab);
    setNote(draft(id));
  }, [id]);
  const write = useCallback(
    (next: NoteDraft) => {
      setNote(next);
      if (next.text || next.source) save(draftOf(id), next);
      else forget(draftOf(id));
    },
    [id],
  );
  // A button that did its job is often gone afterwards, and the focus with it. Someone using a keyboard starts again at the top of this part, not of the page.
  useEffect(() => {
    if (!acted.current) return;
    acted.current = false;
    if (document.activeElement === document.body) part.current?.focus({ preventScroll: true });
  }, [doc]);

  const act = useCallback<Desk["act"]>(
    async (words, how) => {
      setProblem("");
      try {
        const saved = await change(id, words, how);
        if (!saved.ok) return setProblem(WHY[saved.why]), false;
        mine.current += 1;
        if (words) {
          acted.current = true;
          setSaid(`${words}.`);
        }
        setWhole((was) => was && { ...was, doc: saved.doc }); // Its history follows in a moment, when the case is read again.
        return true;
      } catch {
        setProblem("That wasn’t saved. This browser may be out of room. Save a backup, then make space.");
        return false;
      }
    },
    [id],
  );
  const go = useCallback((next: Tab) => {
    setTab(next);
    window.history.replaceState(null, "", `#${next}`);
  }, []);

  const state = useMemo(() => (doc ? live(doc, items) : null), [doc, items]);
  const possible = useMemo(() => (doc && state ? findLinks(state, items, doc.passed) : []), [doc, state, items]);
  const checks = useMemo(() => (doc && state ? toCheck(doc, state, items) : []), [doc, state, items]);

  if (whole === undefined) return <p role="status">Opening the case…</p>;
  if (!doc || !state)
    return (
      <div className="space-y-3">
        <h1 className="text-2xl font-semibold">There is no such case in this browser</h1>
        <p>{problem || "It may have been deleted, or made in another browser or on another computer. A backup can be opened from the list of cases."}</p>
        {note.text && (
          <label className="block font-semibold">
            The note you were writing here
            <textarea readOnly value={note.text} rows={5} className={FIELD} />
          </label>
        )}
        <Link href="/case">Your cases</Link>
      </div>
    );

  const desk: Desk = {
    doc, items, state, act, go,
    open: (card) => (setProblem(""), setOpen(typeof card === "string" ? { card } : { card: crypto.randomUUID(), kind: card.kind })),
    join: (given) => (setProblem(""), setOpen({ join: given })),
  };
  const last = steps.find((s) => !s.undone && s.patches.length > 0);
  const behind = sinceBackup(doc);

  async function backUp() {
    setProblem("");
    setSaid("Making the backup…");
    try {
      // Read afresh, all at one moment, so what the backup holds and what is marked as backed up are the same thing.
      const now = await wholeCase(id);
      if (!now) return setSaid(""), setProblem(WHY.gone);
      const { zip, missing } = await makeBackup(now.doc, now.items, getFile, now.steps);
      const at = new Date().toISOString();
      giveFile(zip, `case backup ${albertaDay(new Date(at))}.zip`);
      if (missing.length > 0) return setSaid(""), setProblem(`The backup was made without ${missing.join(", ")}, which this browser couldn’t read.`);
      if (!(await act("", (d) => ({ ...d, backedUp: { at, rev: now.doc.rev } })))) return setSaid("");
      setSaid("The backup is in your downloads. Keep a copy somewhere other than this computer. It has no lock: anyone who gets it can read it.");
    } catch {
      setSaid("");
      setProblem("The backup couldn’t be made. The files may be too big for this browser to put together.");
    }
  }

  async function takeBack() {
    try {
      // Undo reaches back past a photo's change. Someone who has just removed a photo expects the photo, so that is said first.
      // The history is read again for it: the one on the screen is a moment behind.
      const lines = (await wholeCase(id))?.steps ?? [];
      const [newest, next] = [lines[0], lines.find((s) => !s.undone && s.patches.length > 0)];
      if (newest?.file && next && newest.n !== passed) {
        setPassed(newest.n ?? 0);
        return setSaid(`The last thing done was to a photo or video (“${newest.words}”), and Undo can’t change that. Press Undo again to take back “${next.words}”.`);
      }
      const done = await undo(id);
      if (!done.ok) return setProblem(WHY[done.why]);
      mine.current += 1;
      setProblem("");
      setSaid(`Took back: ${done.words}.`);
      setWhole((was) => was && { ...was, doc: done.doc });
      await read();
    } catch {
      setProblem("That couldn’t be undone.");
    }
  }

  return (
    <Problem value={problem}>
      <div className="space-y-4">
        <header className="no-print space-y-2 [overflow-wrap:anywhere]">
          <p className="text-sm">
            <Link href="/case">Your cases</Link>
          </p>
          <About doc={doc} act={act} onRemove={() => void removeCase(id).then(() => (forget(draftOf(id)), router.push("/case")), () => setProblem("The case couldn’t be deleted."))} />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <span className="text-muted">
              Kept in this browser. {!doc.backedUp ? "No backup yet." : behind === 0 ? "Backed up." : `${behind} change${behind === 1 ? "" : "s"} since the last backup.`}
            </span>
            <button type="button" className={BUTTON} onClick={() => void one(backUp)}>
              Save a backup
            </button>
            <button type="button" className={BUTTON} aria-disabled={!last} onClick={() => last && void one(takeBack)}>
              Undo
            </button>
            {last && said !== `${last.words}.` && <span className="text-muted">It would take back: {last.words.length > 60 ? `${last.words.slice(0, 60).trimEnd()}…` : last.words}</span>}
          </div>
          {behind >= NUDGE && (
            <p className="rounded border border-open bg-open-bg px-3 py-2 text-sm">
              This browser holds the only copy of {behind} changes. If it is cleared or the computer breaks, they’re gone. Save a backup.
            </p>
          )}
          {problem && (
            <p role="alert" className="rounded border border-warn bg-warn-bg px-3 py-2 text-sm">
              {problem}
            </p>
          )}
          <p role="status" className="min-h-5 text-sm text-muted">
            {said}
          </p>
        </header>

        <div
          ref={tabs}
          role="tablist"
          aria-label="Parts of the case"
          className="no-print flex gap-1 overflow-x-auto border-b border-line"
          onKeyDown={(e) => {
            const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
            if (step === 0) return;
            e.preventDefault();
            const next = (TABS.findIndex((t) => t.id === tab) + step + TABS.length) % TABS.length;
            go(TABS[next].id);
            (tabs.current?.children[next] as HTMLElement).focus();
          }}
        >
          {TABS.map((t) => {
            const count = t.id === "sense" ? possible.length : 0;
            return (
              <button key={t.id} type="button" role="tab" id={`tab-${t.id}`} aria-selected={tab === t.id} aria-controls="part" tabIndex={tab === t.id ? 0 : -1} onClick={() => go(t.id)} className={`shrink-0 border-b-2 px-3 py-2 text-sm ${tab === t.id ? "border-doc font-semibold" : "border-transparent text-muted hover:text-ink"}`}>
                {t.name}
                {count > 0 && <span className="ml-1 rounded-full bg-doc-bg px-1.5 text-doc">{count}</span>}
                {count > 0 && <span className="sr-only"> possible links</span>}
              </button>
            );
          })}
        </div>

        <div role="tabpanel" id="part" ref={part} tabIndex={-1} aria-labelledby={`tab-${tab}`}>
          {tab === "collect" && <CaseCollect desk={desk} note={note} onNote={write} />}
          {tab === "map" && <CaseMap desk={desk} />}
          {tab === "story" && <CaseStory desk={desk} />}
          {tab === "sense" && <CaseSense desk={desk} possible={possible} checks={checks} />}
          {tab === "police" && <CasePolice desk={desk} checks={checks} />}
        </div>

        <details className="no-print text-sm">
          <summary className="cursor-pointer">Everything done in this case ({steps.length})</summary>
          <ol className="mt-2 max-h-72 space-y-1 overflow-y-auto rounded border border-line bg-card p-3" data-testid="history">
            {steps.slice(0, 300).map((s, i) => (
              <li key={s.n ?? i}>
                <span className="text-muted">{new Date(s.at).toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short" })}</span> <span className={s.undone ? "line-through" : ""}>{s.words}</span>
                {s.undone && " (taken back)"}
              </li>
            ))}
          </ol>
        </details>

        {open && "card" in open && <CardWindow key={open.card} desk={desk} id={open.card} kind={open.kind} onClose={() => setOpen(null)} />}
        {open && "join" in open && <JoinWindow desk={desk} given={open.join} onClose={() => setOpen(null)} />}
      </div>
    </Problem>
  );
}

function About({ doc, act, onRemove }: { doc: CaseDoc; act: Desk["act"]; onRemove: () => void }) {
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [title, setTitle] = useState("");
  const [asking, setAsking] = useState("");
  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 className="text-2xl font-semibold">{doc.title}</h1>
        <button
          type="button"
          className="text-sm underline"
          onClick={() => {
            setTitle(doc.title);
            setAsking(doc.asking);
            setRemoving(false);
            setEditing(true);
          }}
        >
          Rename or delete
        </button>
      </div>
      {doc.asking && <p className="max-w-3xl text-muted">{doc.asking}</p>}
      {editing && (
        <Window title="This case" unsaved={title !== doc.title || asking !== doc.asking} onClose={() => setEditing(false)}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void act("Changed what the case is called or about", (d) => ({ ...d, title: title.trim() || d.title, asking: asking.trim() })).then((kept) => kept && setEditing(false));
            }}
          >
            <label className="block font-semibold">
              Its name
              <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={LONGEST.title} required className={FIELD} />
            </label>
            <label className="block font-semibold">
              What are you trying to find out?
              <textarea value={asking} onChange={(e) => setAsking(e.target.value)} maxLength={LONGEST.asking} rows={3} className={FIELD} />
            </label>
            <button type="submit" className={MAIN}>
              Save
            </button>
          </form>
          <div className="border-t border-line pt-3">
            {removing ? (
              <p className="flex flex-wrap items-center gap-3">
                The case, its photos and its history will be gone from this browser for good.
                <button type="button" autoFocus className={BUTTON} onKeyDown={(e) => e.repeat && e.preventDefault()} onClick={onRemove}>
                  Delete it for good
                </button>
                <button type="button" className="underline" onClick={() => setRemoving(false)}>
                  Keep it
                </button>
              </p>
            ) : (
              <button type="button" className="underline" onClick={() => setRemoving(true)}>
                Delete this case
              </button>
            )}
          </div>
        </Window>
      )}
    </>
  );
}
