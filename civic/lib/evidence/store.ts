"use client";

import { ask, work, type Shelf } from "../browser-db";
import { caseOf, noteFile, tell } from "../case/steps";
import type { FileDetails } from "./details";

/**
 * Photos and videos, kept in this browser's own database on this computer. There is no upload: the
 * app has no address that would accept one (tests/external-actions.spec.ts), and the browser policy
 * blocks sending to any other site. The browser may drop them if the disk fills, so the screen asks
 * the person to keep the originals.
 */
export interface EvidenceItem {
  id: string;
  /** The question this belongs to, or LOOSE. */
  caseId: string;
  name: string;
  type: string;
  size: number;
  sha256: string;
  addedAt: string;
  details: FileDetails;
  likeness: string | null;
  /** Set on a still taken out of a video, so it can be traced back. */
  from: { name: string; sha256: string; second: number } | null;
  /** The question in words, for a list of questions that have files. */
  question?: string;
  /** What the person says about it, kept apart from what the file says. */
  said: { when: string; where: string; source: string; note: string };
}

/** Files not tied to a question yet. */
export const LOOSE = "loose";

export async function listItems(caseId?: string): Promise<EvidenceItem[]> {
  const all = await ask<EvidenceItem[]>(["items"], (tx) => (caseId === undefined ? tx.objectStore("items").getAll() : tx.objectStore("items").index("caseId").getAll(caseId)));
  return all.sort((a, b) => a.addedAt.localeCompare(b.addedAt));
}

export async function getItem(id: string): Promise<EvidenceItem | null> {
  return (await ask<EvidenceItem | undefined>(["items"], (tx) => tx.objectStore("items").get(id))) ?? null;
}

export async function getFile(id: string): Promise<Blob | null> {
  return (await ask<Blob | undefined>(["files"], (tx) => tx.objectStore("files").get(id))) ?? null;
}

/** A file on a case is part of that case, so whatever is done to one is counted and written down there in the same piece of work. */
const SHELVES: Shelf[] = ["items", "files", "cases", "steps"];

/** Keeps a file. Refused when it is for a case that has been deleted meanwhile. */
export async function addItem(item: EvidenceItem, file: Blob): Promise<void> {
  const board = caseOf(item.caseId);
  await work(SHELVES, "readwrite", (tx) => {
    tx.objectStore("files").put(file, item.id);
    tx.objectStore("items").put(item);
    if (board) noteFile(tx, board, `Added ${item.name}`);
    return () => undefined;
  });
  if (board) tell(board);
}

/** Changes one item as it stands now, not as this tab last saw it. False when the file has been removed. */
async function alter(id: string, words: (name: string) => string, how: (item: EvidenceItem) => EvidenceItem): Promise<boolean> {
  let board: string | null = null;
  const kept = await work(SHELVES, "readwrite", (tx) => {
    const items = tx.objectStore("items");
    const found = items.get(id) as IDBRequest<EvidenceItem | undefined>;
    found.onsuccess = () => {
      if (!found.result) return;
      const next = how(found.result);
      items.put(next);
      board = caseOf(next.caseId);
      if (board) noteFile(tx, board, words(next.name));
    };
    return () => found.result !== undefined;
  });
  if (board) tell(board);
  return kept;
}

/** Saves one answer, leaving the others as another tab may have left them. */
export const saveSaid = (id: string, answer: Partial<EvidenceItem["said"]>) => alter(id, (name) => `Wrote beside ${name}`, (item) => ({ ...item, said: { ...item.said, ...answer } }));

/** Moves a file to another question or case. The file itself isn't touched. */
export const moveItem = (id: string, caseId: string) => alter(id, (name) => `Brought in ${name}`, (item) => ({ ...item, caseId, question: undefined }));

/** Takes a file out for good. */
export async function removeItem({ id, name, caseId }: Pick<EvidenceItem, "id" | "name" | "caseId">): Promise<void> {
  const board = caseOf(caseId);
  await work(SHELVES, "readwrite", (tx) => {
    tx.objectStore("files").delete(id);
    tx.objectStore("items").delete(id);
    if (board) noteFile(tx, board, `Removed ${name}`);
    return () => undefined;
  });
  if (board) tell(board);
}

/** Everything the browser's database holds: photos, videos, and cases with their history. */
export async function clearEverything(): Promise<void> {
  const all = ["items", "files", "cases", "steps"] as const;
  await work([...all], "readwrite", (tx) => {
    for (const shelf of all) tx.objectStore(shelf).clear();
    return () => undefined;
  });
}
