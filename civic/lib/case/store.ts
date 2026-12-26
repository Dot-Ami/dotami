"use client";

import { ask, work } from "../browser-db";
import type { EvidenceItem } from "../evidence/store";
import { filesOf } from "./cards";
import { MOST, changes, newCase, readCase, takeBack, type CaseDoc, type Patch } from "./model";

/**
 * Cases, kept in this browser. Every change is one piece of work: it reads the case as it stands, not
 * as this tab last saw it, writes the new one and the line of history together, and either both are
 * kept or neither is. So two tabs can't undo each other, and a crash can't leave half a change.
 */
export interface Step {
  n?: number;
  caseId: string;
  at: string;
  words: string;
  patches: Patch[];
  /** Set once it has been taken back. */
  undone?: true;
}

export type Saved = { ok: true; doc: CaseDoc } | { ok: false; why: "gone" | "full" | "changed since" | "nothing" };

const now = () => new Date().toISOString();

/** Other tabs showing the same case read it again. */
function tell(caseId: string) {
  const channel = new BroadcastChannel(CHANGED);
  channel.postMessage(caseId);
  channel.close();
}
export const CHANGED = "civic-trace:case-changed";

export async function listCases(): Promise<{ doc: CaseDoc; files: number }[]> {
  const [cases, items] = await Promise.all([ask<CaseDoc[]>(["cases"], (tx) => tx.objectStore("cases").getAll()), ask<EvidenceItem[]>(["items"], (tx) => tx.objectStore("items").getAll())]);
  return cases.map((doc) => ({ doc, files: items.filter((i) => i.caseId === filesOf(doc.id)).length })).sort((a, b) => b.doc.changed.localeCompare(a.doc.changed));
}

export async function getCase(id: string): Promise<CaseDoc | null> {
  return (await ask<CaseDoc | undefined>(["cases"], (tx) => tx.objectStore("cases").get(id))) ?? null;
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
      // Moving a card on the map is kept, but isn't a change to the case.
      const doc = patches.length > 0 ? { ...made, rev: before.rev + 1, changed: at } : made;
      if (made !== before) tx.objectStore("cases").put(doc);
      if (patches.length > 0) tx.objectStore("steps").add({ caseId: id, at, words, patches } satisfies Step);
      answer = { ok: true, doc };
    };
    return () => answer;
  });
  if (saved.ok) tell(id);
  return saved;
}

/** Everything done in a case, newest first. */
export async function history(id: string): Promise<Step[]> {
  return (await ask<Step[]>(["steps"], (tx) => tx.objectStore("steps").index("caseId").getAll(id))).reverse();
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
      const next = { ...back, rev: doc.rev + 1, changed: at };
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
export async function putBack(doc: CaseDoc, files: { item: EvidenceItem; file: Blob }[], steps: { at: string; words: string }[], words = "Opened from a backup"): Promise<void> {
  if (!readCase(doc, new Set(files.map((f) => f.item.id)))) throw new Error("not a case");
  await work(["cases", "steps", "items", "files"], "readwrite", (tx) => {
    tx.objectStore("cases").add(doc);
    for (const s of steps) tx.objectStore("steps").add({ caseId: doc.id, at: s.at, words: s.words, patches: [] } satisfies Step);
    tx.objectStore("steps").add({ caseId: doc.id, at: now(), words, patches: [] } satisfies Step);
    for (const { item, file } of files) {
      tx.objectStore("items").add(item);
      tx.objectStore("files").add(file, item.id);
    }
    return () => undefined;
  });
  void navigator.storage?.persist?.().catch(() => false);
}
