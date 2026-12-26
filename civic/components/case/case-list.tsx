"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { BUTTON, FIELD, MAIN } from "@/components/case/kit";
import { openBackup } from "@/lib/case/backup";
import { LONGEST, type CaseDoc } from "@/lib/case/model";
import { listCases, makeCase, putBack } from "@/lib/case/store";
import { exampleCase } from "@/lib/case/words";
import { formatDate } from "@/lib/dates";
import { albertaDay } from "@/lib/evidence/sun";

const NO_ROOM = "This browser won’t keep a case. A private window, or a setting that blocks site data, does that.";

export function CaseList() {
  const router = useRouter();
  const [cases, setCases] = useState<{ doc: CaseDoc; files: number }[] | null>(null);
  const [title, setTitle] = useState("");
  const [asking, setAsking] = useState("");
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const read = useCallback(() => listCases().then(setCases, () => (setCases([]), setProblem(NO_ROOM))), []);
  useEffect(() => void read(), [read]);

  async function start(make: () => Promise<{ id: string }>) {
    setProblem("");
    try {
      router.push(`/case/${(await make()).id}`);
    } catch {
      setProblem(NO_ROOM);
    }
  }

  async function bringBack(file: File) {
    setProblem("");
    setBusy(`Reading ${file.name}…`);
    try {
      const found = await openBackup(file);
      if (!found.ok) return setProblem(found.why);
      await putBack(found.doc, found.files, found.history);
      if (found.damaged.length > 0) {
        setProblem(`The case is open again, but these files were damaged and are left out: ${found.damaged.join(", ")}.`);
        return void read();
      }
      router.push(`/case/${found.doc.id}`);
    } catch {
      setProblem("There isn’t enough room in this browser for that case.");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="space-y-6">
      {problem && (
        <p role="alert" className="rounded border border-warn bg-warn-bg px-3 py-2 text-sm">
          {problem}
        </p>
      )}
      {cases && cases.length > 0 && (
        <section aria-labelledby="cases">
          <h2 id="cases" className="text-xl font-semibold">
            Your cases
          </h2>
          <ul className="mt-2 grid gap-3 sm:grid-cols-2" data-testid="cases">
            {cases.map(({ doc, files }) => {
              const [cards, ties] = [Object.keys(doc.cards).length + files, Object.keys(doc.ties).length];
              return (
                <li key={doc.id}>
                  <Link href={`/case/${doc.id}`} className="block h-full rounded border border-line bg-card p-3 text-ink no-underline hover:border-ink [overflow-wrap:anywhere]">
                    <span className="font-semibold underline underline-offset-2">{doc.title}</span>
                    <span className="mt-1 block text-sm text-muted">
                      {cards} card{cards === 1 ? "" : "s"}, {ties} link{ties === 1 ? "" : "s"}. Changed {formatDate(albertaDay(new Date(doc.changed)))}.{" "}
                      {doc.backedUp ? (doc.backedUp.rev === doc.rev ? "Backed up." : "Changed since its last backup.") : "Never backed up."}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <section aria-labelledby="start" className="rounded border border-line bg-card p-4">
        <h2 id="start" className="text-xl font-semibold">
          Start a case
        </h2>
        <form
          className="mt-2 max-w-2xl space-y-3 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            void start(() => makeCase(title, asking));
          }}
        >
          <label className="block font-semibold">
            A name for it
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={LONGEST.title} required className={FIELD} placeholder="Barrels behind the hall" />
          </label>
          <label className="block font-semibold">
            What are you trying to find out?
            <input value={asking} onChange={(e) => setAsking(e.target.value)} maxLength={LONGEST.asking} className={FIELD} placeholder="Who left them, and what is in them?" />
          </label>
          <button type="submit" className={MAIN}>
            Start
          </button>
        </form>
      </section>
      <section aria-labelledby="other" className="text-sm">
        <h2 id="other" className="text-xl font-semibold">
          Or
        </h2>
        <div className="mt-2 flex flex-wrap items-end gap-4">
          <button type="button" className={BUTTON} onClick={() => void start(() => { const doc = exampleCase(crypto.randomUUID(), new Date().toISOString()); return putBack(doc, [], [], "Started from the made-up example").then(() => doc); })}>
            Look around a made-up case
          </button>
          <label className="font-semibold">
            Open a backup
            <input
              type="file"
              accept=".zip"
              disabled={busy !== ""}
              className="mt-1 block max-w-full rounded border border-line bg-paper p-2 font-normal"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void bringBack(file);
              }}
            />
          </label>
        </div>
        <p role="status" className="mt-2 text-muted">
          {busy}
        </p>
      </section>
    </div>
  );
}
