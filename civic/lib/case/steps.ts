"use client";

import type { CaseDoc, Patch } from "./model";

/** One line of a case's history. The photo store writes these too, so they live apart from both stores. */
export interface Step {
  n?: number;
  caseId: string;
  at: string;
  words: string;
  /** Empty when Undo can't take it back. */
  patches: Patch[];
  /** Done to a photo or video. Undo doesn't reach those: the file itself would have to be kept after "Remove". */
  file?: true;
  /** Set once it has been taken back. */
  undone?: true;
}

const CHANGED = "civic-trace:case-changed";

/** Every tab showing the case reads it again, this one included. */
export function tell(caseId: string) {
  const channel = new BroadcastChannel(CHANGED);
  channel.postMessage(caseId);
  channel.close();
}

/** Runs `then` soon after the case is changed anywhere, once for a burst of changes. Answers with the way to stop. */
export function whenChanged(caseId: string, then: () => void): () => void {
  let waiting: ReturnType<typeof setTimeout> | undefined;
  const channel = new BroadcastChannel(CHANGED);
  channel.onmessage = (e) => {
    if (e.data !== caseId) return;
    clearTimeout(waiting);
    waiting = setTimeout(then, 120);
  };
  return () => {
    clearTimeout(waiting);
    channel.close();
  };
}

const FILES = "board:";
/** Which files belong to a case: the photo store keeps them under this name. */
export const filesOf = (caseId: string) => `${FILES}${caseId}`;
/** The case a file belongs to, or null for one on a question or none. */
export const caseOf = (filesOf: string) => (filesOf.startsWith(FILES) ? filesOf.slice(FILES.length) : null);

/**
 * Counts something done to a case's photo as a change to the case, in the same piece of work that does
 * it. When the case has been deleted, the whole piece of work is called off, so no photo is left behind
 * where nobody can see it. `tx` must hold the cases and the steps.
 */
export function noteFile(tx: IDBTransaction, id: string, words: string) {
  const [cases, steps] = [tx.objectStore("cases"), tx.objectStore("steps")];
  const found = cases.get(id) as IDBRequest<CaseDoc | undefined>;
  found.onsuccess = () => {
    const doc = found.result;
    if (!doc) return tx.abort();
    const at = new Date().toISOString();
    const last = steps.index("caseId").openCursor(IDBKeyRange.only(id), "prev");
    last.onsuccess = () => {
      // Each letter typed beside a photo is saved. They make one line and one change, unless a backup was made in between.
      const again = last.result && (last.result.value as Step).words === words && (last.result.value as Step).file ? last.result : null;
      if (again) again.update({ ...(again.value as Step), at });
      else steps.add({ caseId: id, at, words, patches: [], file: true } satisfies Step);
      cases.put({ ...doc, rev: again && doc.rev !== doc.backedUp?.rev ? doc.rev : doc.rev + 1, changed: at });
    };
  };
}
