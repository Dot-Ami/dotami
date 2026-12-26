"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { EvidenceCard } from "@/components/evidence-card";
import { CalledOff } from "@/lib/browser-db";
import { caseOf, whenChanged } from "@/lib/case/steps";
import { readDetails, sha256 } from "@/lib/evidence/details";
import { samePicture } from "@/lib/evidence/likeness";
import { pictureLikeness } from "@/lib/evidence/picture";
import { LOOSE, addItem, listItems, removeItem, type EvidenceItem } from "@/lib/evidence/store";

/** A fingerprint is worked out with the whole file in memory, and more than this can stop a browser tab. */
const LARGEST = 500_000_000;

/** The kind of file by its ending, for the ones a browser doesn't recognise. It knows ".heic" and not ".HEIC", the way an iPhone writes it. */
const BY_ENDING: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  heic: "image/heic",
  heif: "image/heif",
  avif: "image/avif",
  dng: "image/x-adobe-dng",
  tif: "image/tiff",
  tiff: "image/tiff",
  mov: "video/quicktime",
  mp4: "video/mp4",
  m4v: "video/mp4",
  "3gp": "video/3gpp",
  mts: "video/mp2t",
  m2ts: "video/mp2t",
  mkv: "video/x-matroska",
  avi: "video/x-msvideo",
};
const MEDIA = /^(?:image|video)\//;

/** Photos and videos for one question, or for none yet. Everything happens in this browser. */
export function EvidenceBox({ caseId, question, onChange }: { caseId: string; question?: string; onChange?: () => void }) {
  const [items, setItems] = useState<EvidenceItem[] | null>(null);
  const [status, setStatus] = useState("");
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const wasPicking = useRef(false);
  // On its own page the box sits right under the page title; on a question it sits inside "Follow it up".
  const Title = caseId === LOOSE ? "h2" : "h3";

  const refresh = useCallback(async () => {
    try {
      setItems(await listItems(caseId));
    } catch {
      setItems([]);
      setProblems(["This browser won't keep files. A private window, or a setting that blocks site data, does that."]);
    }
    onChange?.();
  }, [caseId, onChange]);
  useEffect(() => void refresh(), [refresh]);
  // A case's files can also be added, moved or removed somewhere else: brought in from another page, or in another tab.
  const board = caseOf(caseId);
  useEffect(() => (board ? whenChanged(board, () => void refresh()) : undefined), [board, refresh]);
  // The picker is switched off while files are read, which drops the focus. This gives it back.
  useEffect(() => {
    if (!busy && wasPicking.current && document.activeElement === document.body) picker.current?.focus();
  }, [busy]);

  /** Answers with what went wrong, one line for each file that wasn't added. */
  async function keep(files: { file: Blob; name: string; from: EvidenceItem["from"]; saysAi?: boolean }[]): Promise<string[]> {
    wasPicking.current = document.activeElement === picker.current;
    setBusy(true);
    setProblems([]); // Gone first, so the same trouble twice is heard twice.
    const wrong: string[] = [];
    let added = 0;
    for (const { file: given, name, from, saysAi } of files) {
      setStatus(`Reading ${name}…`);
      const type = MEDIA.test(given.type) ? given.type : (BY_ENDING[name.split(".").at(-1)!.toLowerCase()] ?? "");
      const file = given.type === type ? given : given.slice(0, given.size, type);
      if (!MEDIA.test(type)) wrong.push(`${name} isn't a photo or video this browser knows.`);
      else if (file.size === 0) wrong.push(`${name} is empty, so the copy or download didn't finish. Try again from the original.`);
      else if (file.size > LARGEST) wrong.push(`${name} is over 500 MB, more than this can check. Cut a copy to the part that matters, and keep the original.`);
      else
        try {
          const fingerprint = await sha256(file);
          const twin = (await listItems(caseId)).find((i) => i.sha256 === fingerprint);
          if (twin) {
            wrong.push(`${name} is already here${twin.name === name ? "" : `, as ${twin.name}`}.`);
            continue;
          }
          const read = await readDetails(file);
          const details = { ...read, saysAi: read.saysAi || saysAi === true };
          await addItem({ id: crypto.randomUUID(), caseId, question, name, type, size: file.size, sha256: fingerprint, addedAt: new Date().toISOString(), details, likeness: await pictureLikeness(file), from, said: { when: "", where: "", source: "", note: "" } }, file);
          added += 1;
        } catch (error) {
          if (error instanceof CalledOff) {
            wrong.push(`This case was deleted, so ${name} wasn't kept.`);
            break;
          }
          wrong.push(error instanceof DOMException && error.name === "QuotaExceededError" ? `There isn't enough room in this browser for ${name}.` : `${name} couldn't be added.`);
        }
    }
    // Asks the browser not to drop the files when the disk fills. Not waited for: Firefox asks the person, who may not answer.
    if (added > 0) void navigator.storage?.persist?.().catch(() => false);
    await refresh();
    if (!files[0]?.from) setProblems(wrong); // A still's own card says what went wrong with it.
    setStatus(added > 0 ? `${added} added.` : "");
    setBusy(false);
    if (picker.current) picker.current.value = "";
    return wrong;
  }

  async function remove(item: EvidenceItem) {
    try {
      await removeItem(item);
    } catch {
      return setProblems([`${item.name} couldn't be removed.`]);
    }
    await refresh();
    setProblems([]);
    setStatus(`${item.name} removed.`);
    title.current?.focus(); // The button that was pressed is gone.
  }

  return (
    <section id="evidence" aria-labelledby="evidence-title" className="space-y-3 rounded border border-line bg-card p-4 [overflow-wrap:anywhere]">
      <Title id="evidence-title" ref={title} tabIndex={-1} className="text-lg font-semibold">
        {caseId === LOOSE ? "Your files" : "Photos and videos"}
      </Title>
      <p className="max-w-3xl text-sm">
        They stay in this browser on your computer. Nothing is uploaded. Keep the originals somewhere else too, because clearing your browser deletes these copies.
      </p>
      <p role="note" className="max-w-3xl rounded border border-warn bg-warn-bg px-3 py-2 text-sm">
        <strong>Never add a sexual picture or video of anyone under 18, even as proof.</strong> Keeping one can be a crime, even to help. Don&rsquo;t save or copy it. Report where you saw it. If someone sent you one, or is threatening you with one, don&rsquo;t pass it on: ask police or Cybertip.ca what to do with it. <Link href="/report">Who to tell</Link>
      </p>
      <div>
        <label className="inline-block text-sm font-semibold">
          Add photos or videos
          <input
            ref={picker}
            type="file"
            multiple
            accept="image/*,video/*,.heic,.heif,.mov,.mts,.mkv"
            disabled={busy}
            onChange={(e) => void keep([...(e.target.files ?? [])].map((file) => ({ file, name: file.name, from: null })))}
            className="mt-1 block w-full max-w-full rounded border border-line bg-paper p-2 text-sm font-normal"
          />
        </label>
      </div>
      <p role="status" className="text-sm text-muted">
        {status}
      </p>
      {problems.length > 0 && (
        <ul role="alert" className="list-disc pl-5 text-sm text-warn">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {items && items.length > 0 && (
        <ul className="space-y-4" data-testid="evidence-list">
          {items.map((item) => (
            <EvidenceCard
              key={item.id}
              item={item}
              heading={caseId === LOOSE ? "h3" : "h4"}
              copies={items.filter((other) => other.id !== item.id && samePicture(other.likeness, item.likeness)).map((other) => other.name)}
              busy={busy}
              onStill={async (file, second) => (await keep([{ file, name: `${item.name.replace(/\.\w+$/, "")} at ${second.toFixed(1)}s.png`, from: { name: item.name, sha256: item.sha256, second }, saysAi: item.details.saysAi }]))[0]}
              onRemove={() => void remove(item)}
            />
          ))}
        </ul>
      )}
      <details className="max-w-3xl text-sm">
        <summary className="cursor-pointer">Ways to check a picture further</summary>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          <li>Ask for the original file, straight from the camera or phone. A copy sent through an app has lost its date and place.</li>
          <li>The fingerprint is worked out from the whole file. Change anything and it no longer matches, so it shows that a file is still the one you were given.</li>
          <li>Match what doesn&rsquo;t move: signs, hills, roof lines, power poles. Two that line up from the same angle fix the spot.</li>
          <li>
            Look for older copies with a reverse image search, such as <a href="https://tineye.com/">TinEye</a>. An old picture is sometimes passed off as a new one. This sends the picture to them, so don&rsquo;t do it with a private person&rsquo;s photo.
          </li>
          <li>Say what the picture shows, and stop there. &ldquo;A truck at the gate&rdquo; is what it shows. Why it was there isn&rsquo;t.</li>
        </ul>
        <p className="mt-2">There is no face search here, and nothing that finds where a person lives or is. A face match can point at the wrong person, and finding someone is a job for police.</p>
      </details>
    </section>
  );
}
