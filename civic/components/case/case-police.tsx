"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { MAIN, BUTTON, type Desk } from "@/components/case/kit";
import { Thumb } from "@/components/case/thumb";
import { fingerprints, policeFile, policeHtml, type Block } from "@/lib/case/police";
import type { Check } from "@/lib/case/weigh";
import { makeZip } from "@/lib/case/zip";
import { giveFile } from "@/lib/evidence/picture";
import { getFile } from "@/lib/evidence/store";
import { albertaDay } from "@/lib/evidence/sun";

/** The whole case in the order an officer reads it, to print or to put in a folder. Nothing is sent from here. */
export function CasePolice({ desk, checks }: { desk: Desk; checks: Check[] }) {
  const { doc, state, items } = desk;
  const file = useMemo(() => policeFile(doc, state, items, albertaDay(new Date())), [doc, state, items]);
  const [words, setWords] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const first = checks.filter((c) => c.order <= 4);

  async function folder() {
    setBusy(true);
    setProblem("");
    setWords("Putting the folder together…");
    try {
      const files = [];
      const missing: string[] = [];
      for (const f of file.files) {
        const kept = await getFile(f.item.id).catch(() => null);
        if (kept) files.push({ name: f.path, data: kept });
        else missing.push(f.item.name);
      }
      const page = new Blob([policeHtml(file)], { type: "text/html" });
      const zip = await makeZip([{ name: "open this first.html", data: page }, ...files, ...(files.length > 0 ? [{ name: "fingerprints.txt", data: new Blob([fingerprints(file)], { type: "text/plain" }) }] : [])], new Date());
      giveFile(zip, `case file ${albertaDay(new Date())}.zip`);
      setWords("The folder is in your downloads. Look through it before you hand it over.");
      if (missing.length > 0) setProblem(`This browser couldn’t read ${missing.join(", ")}, so the folder is missing it. Add the original by hand.`);
    } catch {
      setWords("");
      setProblem("The folder couldn’t be made. The files may be too big for this browser to put together. Print the page, and bring the originals on a memory stick.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <section aria-labelledby="hand" className="no-print space-y-3 text-sm">
        <h2 id="hand" className="text-lg font-semibold">
          Hand it to police
        </h2>
        <p className="max-w-3xl">
          Read it through, then print it or save the folder. Nothing is sent from here: you take it to them. If anyone is in danger, call 911 now and don’t finish the file first. <Link href="/report">Who to tell, and how</Link>
        </p>
        <ul className="max-w-3xl list-disc space-y-1 pl-5">
          <li>Bring the original photos and videos, on the phone or camera they were taken with if you can.</li>
          <li>Ask for a police file number, and write it on your copy.</li>
          <li>Don’t post the file or send it around. It names people, and you may be wrong. Posting it can also spoil a case.</li>
          <li>Don’t follow, question or confront anyone to finish it. Gaps are fine.</li>
        </ul>
        {first.length > 0 && (
          <p>
            {first.length === 1 ? "One thing" : `${first.length} things`} would make it stronger.{" "}
            <button type="button" className="underline" onClick={() => desk.go("sense")}>
              See what to check
            </button>
          </p>
        )}
        {file.stillNamed.length > 0 && (
          <div role="alert" className="max-w-3xl rounded border border-warn bg-warn-bg px-3 py-2 [overflow-wrap:anywhere]">
            <p className="font-semibold">You left {file.stillNamed.length === 1 ? "a card" : "some cards"} out, but the name is still in your own words:</p>
            <ul className="list-disc pl-5">
              {file.stillNamed.map((s) => (
                <li key={s.name}>
                  “{s.name}”, or part of it, is under {s.under.join(" and ")}.
                </li>
              ))}
            </ul>
            <p>If they need to stay out, change those words first.</p>
          </div>
        )}
        <div className="flex flex-wrap gap-3">
          <button type="button" className={MAIN} aria-disabled={busy} onClick={() => void (busy || folder())}>
            Save the folder
          </button>
          <button type="button" className={BUTTON} onClick={() => window.print()}>
            Print it
          </button>
        </div>
        <p role="status" className="text-muted">
          {words}
        </p>
        {problem && (
          <p role="alert" className="text-warn">
            {problem}
          </p>
        )}
      </section>
      <article aria-label="The file for police" data-testid="police-file" className="print-alone space-y-3 rounded border border-line bg-card p-4 text-sm [overflow-wrap:anywhere] print:border-0 print:p-0">
        <h2 className="text-xl font-semibold">{file.title}</h2>
        {file.blocks.map((b, i) => (
          <Piece key={i} block={b} desk={desk} />
        ))}
      </article>
    </div>
  );
}

function Piece({ block: b, desk }: { block: Block; desk: Desk }) {
  if (b.t === "h") return b.level === 2 ? <h3 className="pt-3 text-lg font-semibold">{b.text}</h3> : <h4 className="font-semibold">{b.text}</h4>;
  if (b.t === "p") return <p className={`max-w-3xl whitespace-pre-line ${b.strong ? "font-semibold" : ""}`}>{b.text}</p>;
  if (b.t === "list")
    return (
      <ul className="list-disc space-y-1 pl-5">
        {b.items.map((l, i) => (
          <li key={i} className="whitespace-pre-line">
            {l}
          </li>
        ))}
      </ul>
    );
  if (b.t === "table")
    return (
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={b.head.filter(Boolean).join(", ")}>
        <table className="w-full min-w-[40rem] border-collapse">
          <thead>
            <tr>
              {b.head.map((h, i) => (
                <th key={i} scope="col" className="whitespace-nowrap border border-line px-2 py-1 text-left">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {b.rows.map((r, i) => (
              <tr key={i} className="break-inside-avoid align-top">
                {r.map((c, j) => (
                  <td key={j} className="whitespace-pre-line border border-line px-2 py-1">
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  const item = desk.items.find((i) => i.id === b.id);
  return (
    <section className="break-inside-avoid space-y-1">
      <h4 className="font-semibold">
        File {b.n}: {b.name}
      </h4>
      {item && <Thumb item={item} alt={`File ${b.n}`} className="max-h-56 rounded border border-line" />}
      <ul className="list-disc pl-5">
        {b.lines.map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
    </section>
  );
}
