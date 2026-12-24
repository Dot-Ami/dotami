"use client";

import Link from "next/link";
import { useCallback, useState } from "react";

import { EvidenceBox } from "@/components/evidence-box";
import { LOOSE, listItems } from "@/lib/evidence/store";

/** Files not tied to a question, and the way back to the questions that have some. */
export function EvidenceDesk() {
  const [cases, setCases] = useState<[string, { files: number; question?: string }][]>([]);
  const count = useCallback(() => {
    listItems().then(
      (items) => {
        const by = new Map<string, { files: number; question?: string }>();
        for (const i of items) if (i.caseId !== LOOSE) by.set(i.caseId, { files: (by.get(i.caseId)?.files ?? 0) + 1, question: by.get(i.caseId)?.question ?? i.question });
        setCases([...by]);
      },
      () => setCases([]), // The box below says why nothing can be kept.
    );
  }, []);
  return (
    <>
      <EvidenceBox caseId={LOOSE} onChange={count} />
      {cases.length > 0 && (
        <section>
          <h2 className="text-xl font-semibold">On your questions</h2>
          <ul className="mt-1 list-disc pl-5">
            {cases.map(([id, { files, question }]) => (
              <li key={id}>
                <Link href={`/questions/${id}#evidence`}>
                  {question ?? `Question ${id}`} ({files} file{files === 1 ? "" : "s"})
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
