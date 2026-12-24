"use client";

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

const NAME = "civic-trace-evidence";
/** What is known about each file, and the files themselves, apart: a note can be saved without writing a whole video again. */
const ITEMS = "items";
const FILES = "files";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(ITEMS, { keyPath: "id" }).createIndex("caseId", "caseId");
      request.result.createObjectStore(FILES);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** One piece of work on both stores. It counts as done only once the browser has committed it, and all of it or none. */
async function work<T>(mode: IDBTransactionMode, run: (items: IDBObjectStore, files: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction([ITEMS, FILES], mode);
      const request = run(tx.objectStore(ITEMS), tx.objectStore(FILES));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error ?? request.error);
    });
  } finally {
    db.close();
  }
}

export async function listItems(caseId?: string): Promise<EvidenceItem[]> {
  const all = await work<EvidenceItem[]>("readonly", (items) => (caseId === undefined ? items.getAll() : items.index("caseId").getAll(caseId)));
  return all.sort((a, b) => a.addedAt.localeCompare(b.addedAt));
}

export async function getItem(id: string): Promise<EvidenceItem | null> {
  return (await work<EvidenceItem | undefined>("readonly", (items) => items.get(id))) ?? null;
}

export async function getFile(id: string): Promise<Blob | null> {
  return (await work<Blob | undefined>("readonly", (_, files) => files.get(id))) ?? null;
}

export async function addItem(item: EvidenceItem, file: Blob): Promise<void> {
  await work("readwrite", (items, files) => {
    files.put(file, item.id);
    return items.put(item);
  });
}

/** Saves one answer, leaving the others as another tab may have left them. False when the file has been removed. */
export async function saveSaid(id: string, answer: Partial<EvidenceItem["said"]>): Promise<boolean> {
  const before = await work("readwrite", (items) => {
    const found = items.get(id) as IDBRequest<EvidenceItem | undefined>;
    found.onsuccess = () => found.result && items.put({ ...found.result, said: { ...found.result.said, ...answer } });
    return found;
  });
  return before !== undefined;
}

export async function removeItem(id: string): Promise<void> {
  await work("readwrite", (items, files) => {
    files.delete(id);
    return items.delete(id);
  });
}

export async function clearItems(): Promise<void> {
  await work("readwrite", (items, files) => {
    files.clear();
    return items.clear();
  });
}
