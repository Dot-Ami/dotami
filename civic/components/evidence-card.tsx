"use client";

import { useEffect, useId, useRef, useState } from "react";

import { CoverTool } from "@/components/cover-tool";
import { Slider } from "@/components/slider";
import { SunCheck } from "@/components/sun-check";
import { caseOf } from "@/lib/case/steps";
import { clockLabel, fileLines, megabytes } from "@/lib/evidence/checks";
import { giveFile, stillFrom } from "@/lib/evidence/picture";
import { getFile, getItem, saveSaid, type EvidenceItem } from "@/lib/evidence/store";
import { NOTE_WARNING, checkText } from "@/lib/rules/moderation";

const FIELD = "mt-1 block w-full rounded border border-line bg-paper p-2";

interface Props {
  item: EvidenceItem;
  /** One level below the title of the list. */
  heading: "h3" | "h4";
  copies: string[];
  busy: boolean;
  /** Keeps the still, and answers with what went wrong, if anything. */
  onStill: (file: Blob, second: number) => Promise<string | undefined>;
  onRemove: () => void;
}

export function EvidenceCard({ item, heading: Name, copies, busy, onStill, onRemove }: Props) {
  const [file, setFile] = useState<Blob | null>(null);
  const [url, setUrl] = useState("");
  const [unseen, setUnseen] = useState(false);
  const [said, setSaid] = useState(item.said);
  const [unsaved, setUnsaved] = useState("");
  const [halfDate, setHalfDate] = useState(false);
  const [moment, setMoment] = useState("");
  // Null until "Remove" is first pressed, so the button takes the focus back only after "Keep it".
  const [sure, setSure] = useState<boolean | null>(null);
  const [look, setLook] = useState({ zoom: 1, light: 100, contrast: 100 });
  const film = useRef<HTMLVideoElement>(null);
  const making = useRef(false);
  const isVideo = item.type.startsWith("video/");
  const { details: d } = item;
  const id = useId();

  useEffect(() => {
    let made = "";
    let gone = false;
    getFile(item.id).then(
      (found) => {
        if (gone || !found) return setUnseen(!found);
        made = URL.createObjectURL(found);
        setFile(found);
        setUrl(made);
      },
      () => setUnseen(true),
    );
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [item.id]);

  // Another tab may have written here since. Read again on the way back in, unless this tab holds words it couldn't save.
  useEffect(() => {
    if (unsaved) return;
    const read = () => void getItem(item.id).then((found) => found && setSaid(found.said), () => undefined);
    window.addEventListener("focus", read);
    return () => window.removeEventListener("focus", read);
  }, [item.id, unsaved]);

  function change(patch: Partial<EvidenceItem["said"]>) {
    setSaid({ ...said, ...patch });
    saveSaid(item.id, patch).then(
      (found) => setUnsaved(found ? "" : "This file was removed in another tab, so your change wasn't kept."),
      () => setUnsaved("Your last change wasn't saved. This browser may be out of room."),
    );
  }

  async function keepStill() {
    const video = film.current;
    if (!video || busy || making.current) return;
    making.current = true; // A double click would add the picture twice.
    setMoment("");
    if (video.seeking) await new Promise((done) => video.addEventListener("seeked", done, { once: true }));
    const second = video.currentTime; // Read before the drawing starts: a playing video moves on while the picture is made.
    try {
      if (video.readyState < 2) setMoment("There is no picture to keep yet. Play the video for a moment, then stop where you want it.");
      else setMoment((await onStill(await stillFrom(video), second)) ?? `Kept the moment at ${second.toFixed(1)} s. It's at the end of this list.`);
    } catch {
      setMoment("This moment couldn't be made into a picture.");
    } finally {
      making.current = false;
    }
  }

  const flagged = checkText([said.where, said.source, said.note].join("\n"))[0];
  // Phones name photos with long numbers, which look like phone numbers.
  const inName = checkText(item.name).find((f) => f.kind !== "phone");
  const lines = fileLines(item.from ? item : { ...item, said });
  // Whole at first, whatever its shape. Enlarged, it scrolls inside its frame.
  const seen = { filter: `brightness(${look.light}%) contrast(${look.contrast}%)`, ...(look.zoom === 1 ? { maxWidth: "100%", maxHeight: "31rem" } : { width: `${look.zoom * 100}%`, maxWidth: "none" }) };

  return (
    <li className="rounded border border-line bg-paper p-3">
      <div role="group" aria-labelledby={`${id}-name`} className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <Name id={`${id}-name`} className="font-semibold">{item.name}</Name>
          <span className="text-sm text-muted">{megabytes(item.size)}</span>
        </div>
        {unseen ? (
          <p className="text-sm">This browser can&rsquo;t show this kind of file. It is kept and fingerprinted all the same, and you can save it and open it elsewhere.</p>
        ) : (
          url && (
            <div className="max-h-[32rem] overflow-auto rounded border border-line" tabIndex={0} role="region" aria-label={`${item.name}, ${isVideo ? "video" : "picture"}`}>
              {isVideo ? (
                <video ref={film} src={url} controls playsInline preload="auto" onError={() => setUnseen(true)} style={seen} />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- a file from this browser's memory, which the image optimiser can't reach
                <img src={url} alt={said.note || item.name} onError={() => setUnseen(true)} style={seen} />
              )}
            </div>
          )
        )}

        <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[max-content_1fr]">
          {item.from && <Fact name="Taken out of" value={`${item.from.name}, ${item.from.second.toFixed(1)} seconds in`} />}
          {!item.from && <Fact name="The file says it was made" value={d.taken ? clockLabel(d.taken, d.offset) : "None found"} />}
          {!item.from && <Fact name="Where" value={d.place ? `${d.place.lat}, ${d.place.lon}` : "None found"} />}
          {!item.from && d.camera && <Fact name="With" value={d.camera} />}
          <Fact name="Fingerprint" value={item.sha256} small />
        </dl>
        {(lines.length > 0 || copies.length > 0) && (
          <ul className="list-disc space-y-1 pl-5 text-sm" data-testid="file-checks">
            {lines.map((l) => (
              <li key={l}>{l}</li>
            ))}
            {copies.length > 0 && <li>It looks almost the same as {copies.join(" and ")}. If one is a copy of the other, they count as one. Two moments from one camera, or two pictures framed alike, can look like this too, so compare them yourself.</li>}
          </ul>
        )}

        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <label>
            When it was taken, as far as you know
            <input
              type="datetime-local"
              value={said.when}
              onChange={(e) => {
                if (!e.target.validity.badInput) setHalfDate(false);
                change({ when: e.target.value });
              }}
              // The browser gives no answer at all for a day without a time, so the day would vanish.
              onBlur={(e) => setHalfDate(e.target.validity.badInput)}
              aria-describedby={`${id}-half`}
              className={FIELD}
            />
            <span id={`${id}-half`} role="status" className="text-warn">
              {halfDate && "Add a time too, or this date won't be kept. A guess is fine if you say so in the note."}
            </span>
          </label>
          <label>
            Where it was taken, as far as you know
            <input value={said.where} maxLength={200} onChange={(e) => change({ where: e.target.value })} className={FIELD} />
          </label>
          <label>
            How it came to you
            <input value={said.source} maxLength={300} onChange={(e) => change({ source: e.target.value })} placeholder="I took it, or the page it was on" className={FIELD} />
          </label>
          <label>
            What it shows, and nothing more
            <textarea rows={2} value={said.note} maxLength={1000} onChange={(e) => change({ note: e.target.value })} className={FIELD} />
          </label>
        </div>
        {flagged && (
          <p role="alert" className="text-sm text-warn">
            {NOTE_WARNING[flagged.kind]} It&rsquo;s here: &ldquo;{flagged.match}&rdquo;.
          </p>
        )}
        {inName && (
          <p role="alert" className="text-sm text-warn">
            The file&rsquo;s name goes into the saved case file. {NOTE_WARNING[inName.kind]} It says &ldquo;{inName.match}&rdquo;. To change it, rename the file and add it again.
          </p>
        )}
        {unsaved && (
          <p role="alert" className="text-sm text-warn">
            {unsaved}
          </p>
        )}

        {url && !unseen && (
          <details className="text-sm">
            <summary className="cursor-pointer">Look closer</summary>
            <div className="mt-2 grid gap-3 sm:grid-cols-3">
              <Slider label="Size" min={1} max={6} step={0.5} value={look.zoom} onChange={(zoom) => setLook({ ...look, zoom })} />
              <Slider label="Light" min={50} max={400} step={10} value={look.light} onChange={(light) => setLook({ ...look, light })} />
              <Slider label="Contrast" min={50} max={300} step={10} value={look.contrast} onChange={(contrast) => setLook({ ...look, contrast })} />
            </div>
            <p className="mt-1 text-muted">This changes what you see, never the file.</p>
          </details>
        )}
        <SunCheck details={item.from ? null : d} said={said} />
        {!isVideo && file && !unseen && <CoverTool file={file} />}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          {isVideo && url && !unseen && (
            <>
              <button type="button" aria-disabled={busy} className="rounded border border-line bg-card px-3 py-1.5 font-semibold" onClick={() => void keepStill()}>
                Keep this moment as a picture
              </button>
              <span role="status">{moment}</span>
            </>
          )}
          {file && (
            <button type="button" className="underline" onClick={() => giveFile(file, item.name)}>
              Save the original<span className="sr-only">, {item.name}</span>
            </button>
          )}
          {sure ? (
            <span className="flex flex-wrap gap-x-4">
              <span id={`${id}-sure`}>
                Remove {item.name} from this browser? What you wrote beside it goes too{caseOf(item.caseId) && ", and so do its links"}. It can&rsquo;t be undone.
              </span>
              <button
              type="button"
              autoFocus
              aria-describedby={`${id}-sure`}
              // Enter held down on "Remove" repeats, and would answer the question it has just opened.
              onKeyDown={(e) => e.repeat && e.key === "Enter" && e.preventDefault()}
              className="font-semibold underline"
              onClick={onRemove}
            >
                Remove it
              </button>
              <button type="button" className="underline" onClick={() => setSure(false)}>
                Keep it
              </button>
            </span>
          ) : (
            <button type="button" autoFocus={sure === false} className="underline" onClick={() => setSure(true)}>
              Remove<span className="sr-only"> {item.name}</span>
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

function Fact({ name, value, small }: { name: string; value: string; small?: boolean }) {
  return (
    <>
      <dt className="font-semibold">{name}</dt>
      <dd className={`[overflow-wrap:anywhere] ${small ? "font-mono text-xs leading-5 text-muted" : ""}`}>{value}</dd>
    </>
  );
}
