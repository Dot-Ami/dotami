"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { CardWindow } from "@/components/case/card-window";
import { CaseCollect } from "@/components/case/case-collect";
import { CaseMap } from "@/components/case/case-map";
import { CasePolice } from "@/components/case/case-police";
import { CaseSense } from "@/components/case/case-sense";
import { CaseStory } from "@/components/case/case-story";
import { JoinWindow } from "@/components/case/join-window";
import { BUTTON, FIELD, MAIN, Window, type Desk, type Tab } from "@/components/case/kit";
import { makeBackup } from "@/lib/case/backup";
import { filesOf, live } from "@/lib/case/cards";
import { findLinks } from "@/lib/case/find";
import { LONGEST, MOST, type CaseDoc, type Kind } from "@/lib/case/model";
import { CHANGED, change, getCase, history, removeCase, undo, type Step } from "@/lib/case/store";
import { toCheck } from "@/lib/case/weigh";
import { giveFile } from "@/lib/evidence/picture";
import { getFile, listItems, type EvidenceItem } from "@/lib/evidence/store";
import { albertaDay } from "@/lib/evidence/sun";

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

type Open = { card: string; kind?: Kind } | { join: Parameters<Desk["join"]>[0] } | null;

export function CaseDesk({ id }: { id: string }) {
  const router = useRouter();
  const [doc, setDoc] = useState<CaseDoc | null | undefined>(undefined);
  const [items, setItems] = useState<EvidenceItem[]>([]);
  const [steps, setSteps] = useState<Step[]>([]);
  const [tab, setTab] = useState<Tab>("collect");
  const [open, setOpen] = useState<Open>(null);
  const [problem, setProblem] = useState("");
  const [said, setSaid] = useState("");
  const tabs = useRef<HTMLDivElement>(null);

  const read = useCallback(async () => {
    try {
      const [found, files, done] = await Promise.all([getCase(id), listItems(filesOf(id)), history(id)]);
      setDoc(found);
      setItems(files);
      setSteps(done);
    } catch {
      setDoc((was) => was ?? null);
      setProblem("This browser won’t open the case. A private window, or a setting that blocks site data, does that.");
    }
  }, [id]);

  // Another tab may be working on the same case. This one reads it again when told, and when it is looked at again.
  useEffect(() => {
    void read();
    const channel = new BroadcastChannel(CHANGED);
    channel.onmessage = (e) => e.data === id && void read();
    const again = () => void read();
    window.addEventListener("focus", again);
    return () => {
      channel.close();
      window.removeEventListener("focus", again);
    };
  }, [id, read]);
  useEffect(() => {
    const here = window.location.hash.slice(1);
    if (TABS.some((t) => t.id === here)) setTab(here as Tab);
  }, []);

  const act = useCallback<Desk["act"]>(
    async (words, how) => {
      setProblem("");
      try {
        const saved = await change(id, words, how);
        if (!saved.ok) return setProblem(WHY[saved.why]), false;
        setDoc(saved.doc);
        if (words) {
          setSaid(`${words}.`);
          setSteps(await history(id));
        }
        return true;
      } catch {
        setProblem("That wasn’t saved. This browser may be out of room. Save a backup, then make space.");
        return false;
      }
    },
    [id],
  );
  const go = useCallback(
    (next: Tab) => {
      setTab(next);
      window.history.replaceState(null, "", `#${next}`);
      void read(); // Words typed beside a photo are saved there, not here.
    },
    [read],
  );

  const state = useMemo(() => (doc ? live(doc, items) : null), [doc, items]);
  const possible = useMemo(() => (doc && state ? findLinks(state, items, doc.passed) : []), [doc, state, items]);
  const checks = useMemo(() => (doc && state ? toCheck(doc, state, items) : []), [doc, state, items]);

  if (doc === undefined) return <p role="status">Opening the case…</p>;
  if (doc === null || !state)
    return (
      <div className="space-y-3">
        <h1 className="text-2xl font-semibold">There is no such case in this browser</h1>
        <p>{problem || "It may have been deleted, or made in another browser or on another computer. A backup can be opened from the list of cases."}</p>
        <Link href="/case">Your cases</Link>
      </div>
    );

  const desk: Desk = {
    doc, items, state, act, go,
    open: (card) => setOpen(typeof card === "string" ? { card } : { card: crypto.randomUUID(), kind: card.kind }),
    join: (given) => setOpen({ join: given }),
  };
  const last = steps.find((s) => !s.undone && s.patches.length > 0);
  const added = doc.backedUp ? items.filter((i) => i.addedAt > doc.backedUp!.at).length : items.length;
  const behind = doc.rev - (doc.backedUp?.rev ?? 0) + added;

  async function backUp() {
    setProblem("");
    setSaid("Making the backup…");
    try {
      const { zip, missing } = await makeBackup(doc!, items, getFile, steps);
      const at = new Date().toISOString();
      giveFile(zip, `case backup ${albertaDay(new Date(at))}.zip`);
      if (missing.length > 0) return setProblem(`The backup was made without ${missing.join(", ")}, which this browser couldn’t read.`);
      const rev = doc!.rev;
      await act("", (d) => ({ ...d, backedUp: { at, rev } }));
      setSaid("The backup is in your downloads. Keep a copy somewhere other than this computer.");
    } catch {
      setSaid("");
      setProblem("The backup couldn’t be made. The files may be too big for this browser to put together.");
    }
  }

  return (
    <div className="space-y-4">
      <header className="no-print space-y-2 [overflow-wrap:anywhere]">
        <p className="text-sm">
          <Link href="/case">Your cases</Link>
        </p>
        <About doc={doc} act={act} onRemove={() => void removeCase(id).then(() => router.push("/case"), () => setProblem("The case couldn’t be deleted."))} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <span className="text-muted">
            Kept in this browser. {!doc.backedUp ? "No backup yet." : behind === 0 ? "Backed up." : `${behind} change${behind === 1 ? "" : "s"} since the last backup.`}
          </span>
          <button type="button" className={BUTTON} onClick={() => void backUp()}>
            Save a backup
          </button>
          <button
            type="button"
            className={BUTTON}
            disabled={!last}
            title={last?.words}
            onClick={() =>
              void undo(id).then(async (done) => {
                if (!done.ok) return setProblem(WHY[done.why]);
                setProblem("");
                setDoc(done.doc);
                setSaid(`Took back: ${done.words}.`);
                setSteps(await history(id));
              }, () => setProblem("That couldn’t be undone."))
            }
          >
            Undo
          </button>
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

      <div role="tabpanel" id="part" aria-labelledby={`tab-${tab}`}>
        {tab === "collect" && <CaseCollect desk={desk} onFiles={() => void read()} />}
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
                <button type="button" className={BUTTON} onClick={onRemove}>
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
