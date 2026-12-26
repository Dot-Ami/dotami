"use client";

import { ask, work } from "../browser-db";
import type { EvidenceItem } from "../evidence/store";
import { live } from "./cards";
import { MOST, changes, newCase, readCase, takeBack, type CaseDoc } from "./model";
import { filesOf, tell, type Step } from "./steps";

/**
 * Cases, kept in this browser. Every change is one piece of work: it reads the case as it stands, not
 * as this tab last saw it, writes the new one and the line of history together, and either both are
 * kept or neither is. So two tabs can't undo each other, and a crash can't leave half a change.
 */
export type Saved = { ok: true; doc: CaseDoc } | { ok: false; why: "gone" | "full" | "changed since" | "nothing" };

const now = () => new Date().toISOString();

export async function listCases(): Promise<{ doc: CaseDoc; cards: number; ties: number }[]> {
  const [cases, items] = await Promise.all([ask<CaseDoc[]>(["cases"], (tx) => tx.objectStore("cases").getAll()), ask<EvidenceItem[]>(["items"], (tx) => tx.objectStore("items").getAll())]);
  return cases
    .map((doc) => {
      const { cards, ties } = live(doc, items.filter((i) => i.caseId === filesOf(doc.id)));
      return { doc, cards: cards.length, ties: ties.length };
    })
    .sort((a, b) => b.doc.changed.localeCompare(a.doc.changed));
}

export interface Whole {
  doc: CaseDoc;
  /** Earliest added first. */
  items: EvidenceItem[];
  /** Newest first. */
  steps: Step[];
}
/** The case, its files and its history as they all stood at one moment. Null when there is no such case. */
export function wholeCase(id: string): Promise<Whole | null> {
  return work(["cases", "items", "steps"], "readonly", (tx) => {
    const doc = tx.objectStore("cases").get(id) as IDBRequest<CaseDoc | undefined>;
    const items = tx.objectStore("items").index("caseId").getAll(filesOf(id)) as IDBRequest<EvidenceItem[]>;
    const steps = tx.objectStore("steps").index("caseId").getAll(id) as IDBRequest<Step[]>;
    return () => (doc.result ? { doc: doc.result, items: items.result.sort((a, b) => a.addedAt.localeCompare(b.addedAt)), steps: steps.result.reverse() } : null);
  });
}

export async function makeCase(title: string, asking: string): Promise<CaseDoc> {
  const at = now();
  const doc = newCase(crypto.randomUUID(), title, asking, at);
  await work(["cases", "steps"], "readwrite", (tx) => {
    tx.objectStore("cases").add(doc);
    tx.objectStore("steps").add({ caseId: doc.id, at, words: "Started the case", patches: [] } satisfies Step);
    return () => undefined;
  });
  void navigator.storage?.persist?.().catch(() => false); // Asks the browser not to drop it when the disk fills.
  return doc;
}

/** Changes a case and writes down what was done. `how` gets the case as it is now, and must only return a new one. */
export async function change(id: string, words: string, how: (doc: CaseDoc) => CaseDoc): Promise<Saved> {
  const saved = await work<Saved>(["cases", "steps"], "readwrite", (tx) => {
    let answer: Saved = { ok: false, why: "gone" };
    const found = tx.objectStore("cases").get(id) as IDBRequest<CaseDoc | undefined>;
    found.onsuccess = () => {
      const before = found.result;
      if (!before) return;
      const made = how(before);
      const patches = changes(before, made);
      const over = (part: "cards" | "ties" | "ideas" | "jobs") => Object.keys(made[part]).length > MOST[part] && Object.keys(made[part]).length > Object.keys(before[part]).length;
      if (over("cards") || over("ties") || over("ideas") || over("jobs")) return void (answer = { ok: false, why: "full" });
      const at = now();
      // Moving a card on the map is kept, but isn't a change to the case. Tidying the map can be taken back, and the case itself is as old as it was.
      const doc = patches.length > 0 ? { ...made, rev: before.rev + 1, changed: patches.some((p) => p.part !== "spots") ? at : before.changed } : made;
      if (made !== before) tx.objectStore("cases").put(doc);
      if (patches.length > 0) tx.objectStore("steps").add({ caseId: id, at, words, patches } satisfies Step);
      answer = { ok: true, doc };
    };
    return () => answer;
  });
  if (saved.ok) tell(id);
  return saved;
}

/** Takes back the last change that still stands. Nothing is wiped: the history shows both. */
export async function undo(id: string): Promise<Saved & { words?: string }> {
  const saved = await work<Saved & { words?: string }>(["cases", "steps"], "readwrite", (tx) => {
    let answer: Saved & { words?: string } = { ok: false, why: "gone" };
    const [cases, steps] = [tx.objectStore("cases"), tx.objectStore("steps")];
    const found = cases.get(id) as IDBRequest<CaseDoc | undefined>;
    const done = steps.index("caseId").getAll(id) as IDBRequest<Step[]>;
    done.onsuccess = () => {
      const doc = found.result;
      const last = done.result.filter((s) => !s.undone && s.patches.length > 0).at(-1);
      if (!doc) return;
      if (!last) return void (answer = { ok: false, why: "nothing" });
      const back = takeBack(doc, last.patches);
      if (!back) return void (answer = { ok: false, why: "changed since" });
      const at = now();
      const next = { ...back, rev: doc.rev + 1, changed: last.patches.some((p) => p.part !== "spots") ? at : doc.changed };
      cases.put(next);
      steps.put({ ...last, undone: true });
      steps.add({ caseId: id, at, words: `Took back: ${last.words}`, patches: [] } satisfies Step);
      answer = { ok: true, doc: next, words: last.words };
    };
    return () => answer;
  });
  if (saved.ok) tell(id);
  return saved;
}

/** Deletes a case with its history, photos and videos. */
export async function removeCase(id: string): Promise<void> {
  await work(["cases", "steps", "items", "files"], "readwrite", (tx) => {
    tx.objectStore("cases").delete(id);
    const steps = tx.objectStore("steps");
    const mine = steps.index("caseId").getAllKeys(id);
    mine.onsuccess = () => mine.result.forEach((n) => steps.delete(n));
    const files = tx.objectStore("items").index("caseId").getAllKeys(filesOf(id));
    files.onsuccess = () =>
      files.result.forEach((key) => {
        tx.objectStore("items").delete(key);
        tx.objectStore("files").delete(key);
      });
    return () => undefined;
  });
  tell(id);
}

/** Puts back a case from a backup: the case, its files and its history, all or nothing. */
export async function putBack(doc: CaseDoc, files: { item: EvidenceItem; file: Blob }[], steps: Pick<Step, "at" | "words" | "undone">[], words = "Opened from a backup"): Promise<void> {
  if (!readCase(doc, new Set(files.map((f) => f.item.id)))) throw new Error("not a case");
  await work(["cases", "steps", "items", "files"], "readwrite", (tx) => {
    tx.objectStore("cases").add(doc);
    for (const s of steps) tx.objectStore("steps").add({ caseId: doc.id, at: s.at, words: s.words, patches: [], ...(s.undone ? { undone: true } : {}) } satisfies Step);
    tx.objectStore("steps").add({ caseId: doc.id, at: now(), words, patches: [] } satisfies Step);
    for (const { item, file } of files) {
      tx.objectStore("items").add(item);
      tx.objectStore("files").add(file, item.id);
    }
    return () => undefined;
  });
  void navigator.storage?.persist?.().catch(() => false);
}
