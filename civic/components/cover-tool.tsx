"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";

import { Slider } from "@/components/slider";
import { coveredCopy, giveFile, type Cover } from "@/lib/evidence/picture";

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const SIDES: [keyof Cover, string][] = [
  ["x", "From the left, %"],
  ["y", "From the top, %"],
  ["width", "Width, %"],
  ["height", "Height, %"],
];

/** Puts solid blocks over faces, plates and addresses, and hands back a copy that is safer to share. */
export function CoverTool({ file }: { file: Blob }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [covers, setCovers] = useState<Cover[]>([]);
  const [drawing, setDrawing] = useState<{ x: number; y: number; to: { x: number; y: number } } | null>(null);
  const [failed, setFailed] = useState(false);
  const board = useRef<HTMLDivElement>(null);

  // The board shows the copy that will be saved, not the original: a moving picture is saved as one
  // frame, and a face marked in another frame would be left bare.
  useEffect(() => {
    if (!open) return;
    let made = "";
    let gone = false;
    coveredCopy(file, []).then(
      (copy) => {
        if (gone) return;
        made = URL.createObjectURL(copy);
        setUrl(made);
      },
      () => setFailed(true),
    );
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [file, open]);

  const at = (e: PointerEvent) => {
    const box = board.current!.getBoundingClientRect();
    return { x: clamp((e.clientX - box.left) / box.width), y: clamp((e.clientY - box.top) / box.height) };
  };
  const block = (d: NonNullable<typeof drawing>): Cover => ({ x: Math.min(d.x, d.to.x), y: Math.min(d.y, d.to.y), width: Math.abs(d.x - d.to.x), height: Math.abs(d.y - d.to.y) });
  const shown = drawing ? [...covers, block(drawing)] : covers;
  const last = covers.at(-1);

  return (
    <details className="text-sm" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer">Cover faces and plates before you share it</summary>
      <p className="mt-2">
        Drag across anyone who didn&rsquo;t choose to be in it, number plates and house numbers. On a phone, start the drag sideways. Or add a block and move it with the sliders. The copy leaves out the camera&rsquo;s date and place. Your original stays as it is.
      </p>
      {url && (
        <div
          ref={board}
          data-testid="cover-board"
          // Up and down still scrolls the page, and two fingers still zoom: a tall photo can fill a phone.
          className="relative mt-2 w-fit max-w-2xl cursor-crosshair touch-pan-y touch-pinch-zoom select-none overflow-hidden"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setDrawing({ ...at(e), to: at(e) });
          }}
          onPointerMove={(e) => drawing && setDrawing({ ...drawing, to: at(e) })}
          onPointerUp={() => {
            // A tap leaves no block: too small to cover anything, and easy to miss.
            if (drawing && block(drawing).width > 0.005 && block(drawing).height > 0.005) setCovers([...covers, block(drawing)]);
            setDrawing(null);
          }}
          onPointerCancel={() => setDrawing(null)}
        >
          {/* Never taller than the screen, so a block can be seen while the sliders below move it. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- a file from this browser's memory */}
          <img src={url} alt="The picture to cover" draggable={false} className="block max-h-[60vh] max-w-full" />
          {shown.map((c, i) => (
            <span key={i} className="absolute bg-black outline outline-1 outline-white" style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%`, width: `${c.width * 100}%`, height: `${c.height * 100}%` }} />
          ))}
        </div>
      )}
      {last && (
        <fieldset className="mt-2 max-w-2xl">
          <legend className="font-semibold">The last block</legend>
          <div className="grid gap-x-3 gap-y-1 sm:grid-cols-4">
            {SIDES.map(([side, label]) => (
              <Slider key={side} label={label} min={side === "width" || side === "height" ? 1 : 0} max={100} step={1} value={Math.round(last[side] * 100)} onChange={(v) => setCovers([...covers.slice(0, -1), { ...last, [side]: v / 100 }])} />
            ))}
          </div>
        </fieldset>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          className="rounded border border-line bg-card px-3 py-1.5 font-semibold"
          // Not named after the original: phones put the date and time in a photo's name.
          onClick={() => coveredCopy(file, covers).then((copy) => (setFailed(false), giveFile(copy, "covered-picture.jpg")), () => setFailed(true))}
        >
          {covers.length > 0 ? "Save a covered copy" : "Save a copy without the date and place"}
        </button>
        <button type="button" className="underline" onClick={() => setCovers([...covers, { x: 0.4, y: 0.4, width: 0.2, height: 0.2 }])}>
          Add a block
        </button>
        {/* Not "disabled" when there is nothing to take off: that would drop a keyboard user back to the top of the page. */}
        <button type="button" aria-disabled={covers.length === 0} className="underline aria-disabled:opacity-50" onClick={() => setCovers(covers.slice(0, -1))}>
          Take off the last block
        </button>
        <span role="status">{covers.length > 0 && `${covers.length} covered.`}</span>
      </div>
      {failed && (
        <p role="alert" className="mt-1 text-warn">
          The copy couldn&rsquo;t be made in this browser.
        </p>
      )}
    </details>
  );
}
