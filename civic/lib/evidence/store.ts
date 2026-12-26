"use client";

import { ask, work } from "../browser-db";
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

export async function addItem(item: EvidenceItem, file: Blob): Promise<void> {
  await work(["items", "files"], "readwrite", (tx) => {
    tx.objectStore("files").put(file, item.id);
    tx.objectStore("items").put(item);
    return () => undefined;
  });
}

/** Changes one item as it stands now, not as this tab last saw it. False when the file has been removed. */
function alter(id: string, how: (item: EvidenceItem) => EvidenceItem): Promise<boolean> {
  return work(["items"], "readwrite", (tx) => {
    const items = tx.objectStore("items");
    const found = items.get(id) as IDBRequest<EvidenceItem | undefined>;
    found.onsuccess = () => found.result && items.put(how(found.result));
    return () => found.result !== undefined;
  });
}

/** Saves one answer, leaving the others as another tab may have left them. */
export const saveSaid = (id: string, answer: Partial<EvidenceItem["said"]>) => alter(id, (item) => ({ ...item, said: { ...item.said, ...answer } }));

/** Moves a file to another question or case. The file itself isn't touched. */
export const moveItem = (id: string, caseId: string) => alter(id, (item) => ({ ...item, caseId, question: undefined }));

export async function removeItem(id: string): Promise<void> {
  await work(["items", "files"], "readwrite", (tx) => {
    tx.objectStore("files").delete(id);
    tx.objectStore("items").delete(id);
    return () => undefined;
  });
}

/** Everything the browser's database holds: photos, videos, and cases with their history. */
export async function clearEverything(): Promise<void> {
  const all = ["items", "files", "cases", "steps"] as const;
  await work([...all], "readwrite", (tx) => {
    for (const shelf of all) tx.objectStore(shelf).clear();
    return () => undefined;
  });
}
