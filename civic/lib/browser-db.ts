"use client";

/**
 * The browser's own database on this computer, where photos, videos and cases are kept. Nothing in it
 * is ever sent: the app has no address that would take it (tests/external-actions.spec.ts), and the
 * browser policy blocks sending to any other site.
 */
const NAME = "civic-trace-evidence";
/** What is known about each file, and the files themselves, apart: a note can be saved without writing a whole video again. */
export type Shelf = "items" | "files" | "cases" | "steps";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 2);
    request.onupgradeneeded = ({ oldVersion }) => {
      const db = request.result;
      if (oldVersion < 1) {
        db.createObjectStore("items", { keyPath: "id" }).createIndex("caseId", "caseId");
        db.createObjectStore("files");
      }
      if (oldVersion < 2) {
        db.createObjectStore("cases", { keyPath: "id" });
        db.createObjectStore("steps", { keyPath: "n", autoIncrement: true }).createIndex("caseId", "caseId");
      }
    };
    request.onsuccess = () => {
      // A newer version of the app in another tab needs this one out of the way.
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  });
}

/** The work itself decided not to go on. Nothing of it was kept. */
export class CalledOff extends Error {}

/** One piece of work on some of the stores. It counts as done only once the browser has committed it, and all of it or none. */
export async function work<T>(shelves: Shelf[], mode: IDBTransactionMode, run: (tx: IDBTransaction) => () => T): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(shelves, mode);
      const answer = run(tx);
      tx.oncomplete = () => resolve(answer());
      tx.onabort = () => reject(tx.error ?? new CalledOff("Nothing was kept."));
    });
  } finally {
    db.close();
  }
}

export const ask = <T,>(shelves: Shelf[], run: (tx: IDBTransaction) => IDBRequest<T>): Promise<T> =>
  work(shelves, "readonly", (tx) => {
    const request = run(tx);
    return () => request.result;
  });
