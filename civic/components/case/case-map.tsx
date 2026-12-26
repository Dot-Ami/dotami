"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { BUTTON, BasisMark, CardName, CardOptions, COLOURS, DASHES, FIELD, KindIcon, SHAPES, titleOf, type Desk } from "@/components/case/kit";
import { whenLabel } from "@/lib/case/cards";
import { BOX, layout, type Spot } from "@/lib/case/layout";
import { BASES, KINDS, type Basis, type Kind, type Tie } from "@/lib/case/model";
import { pathBetween } from "@/lib/case/weigh";

const EVERY: Kind[] = ["event", "person", "organisation", "place", "note", "record", "file"];
const EDGE = 24;
const cut = (s: string, most: number) => (s.length <= most ? s : `${s.slice(0, most - 1).trimEnd()}…`);

/** Where a line from the middle of a card leaves its box. */
function edgeOf(from: Spot, to: Spot): Spot {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  if (dx === 0 && dy === 0) return from;
  const scale = Math.min(BOX.width / 2 / Math.abs(dx || 1e-9), BOX.height / 2 / Math.abs(dy || 1e-9), 1);
  return { x: from.x + dx * scale, y: from.y + dy * scale };
}
/** A title over two lines that fit the box. */
function lines(title: string): string[] {
  const words = title.split(/\s+/);
  let first = "";
  while (words.length > 0 && `${first} ${words[0]}`.trim().length <= 21) first = `${first} ${words.shift()!}`.trim();
  return first ? [first, ...(words.length > 0 ? [cut(words.join(" "), 23)] : [])] : [cut(title, 21)];
}

/** The case as a drawing. Each line says how it is known by its look and in words, and the same links are listed under it. */
export function CaseMap({ desk }: { desk: Desk }) {
  const { doc, state, act } = desk;
  const [shown, setShown] = useState<ReadonlySet<Kind>>(new Set(EVERY));
  const [pressed, setPicked] = useState("");
  const [joining, setJoining] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [moving, setMoving] = useState<{ id: string; spot: Spot } | null>(null);
  const [ends, setEnds] = useState({ from: "", to: "" });
  const frame = useRef<HTMLDivElement>(null);
  const grip = useRef<{ id: string; x: number; y: number; spot: Spot; moved: boolean } | null>(null);
  /** The press that is ending was a drag, so its click means nothing. */
  const dragged = useRef(false);

  const spots = useMemo(() => layout(state.cards.map((c) => c.id), state.ties, doc.spots), [state, doc.spots]);
  // Once a card has been drawn it stays put, so the map a person has learned doesn't shuffle when they add to it.
  const unplaced = state.cards.some((c) => !Object.hasOwn(doc.spots, c.id));
  useEffect(() => {
    if (unplaced) void act("", (d) => ({ ...d, spots: { ...Object.fromEntries(spots), ...d.spots } }));
  }, [unplaced, spots, act]);

  const at = (id: string) => (moving?.id === id ? moving.spot : spots.get(id)!);
  const cards = state.cards.filter((c) => shown.has(c.kind));
  const ties = state.ties.filter((t) => shown.has(state.by.get(t.from)!.kind) && shown.has(state.by.get(t.to)!.kind));
  const path = useMemo(() => (ends.from && ends.to && ends.from !== ends.to ? pathBetween(state, ends.from, ends.to) : null), [state, ends]);
  const onPath = new Set(path?.steps.flatMap((s) => [s.card.id, s.tie?.id ?? ""]));
  // A card whose kind is switched off isn't on the map, so it can't dim the rest.
  const picked = pressed && shown.has(state.by.get(pressed)?.kind ?? "file") && state.by.has(pressed) ? pressed : "";
  const near = new Set(ties.flatMap((t) => (t.from === picked || t.to === picked ? [t.from, t.to] : [])));
  const faded = (id: string) => (path ? !onPath.has(id) : picked !== "" && picked !== id && !near.has(id));
  /** From where the card is kept, not from where it was last drawn, so a key held down loses no steps. */
  const nudge = (id: string, [right, down]: number[]) =>
    void act("", (d) => {
      const was = d.spots[id] ?? spots.get(id)!;
      return { ...d, spots: { ...d.spots, [id]: { x: Math.max(0, was.x + right), y: Math.max(0, was.y + down) } } };
    });

  const width = Math.max(320, ...cards.map((c) => at(c.id).x + BOX.width + EDGE));
  const height = Math.max(240, ...cards.map((c) => at(c.id).y + BOX.height + EDGE));
  const fit = () => {
    if (!frame.current) return;
    setZoom(Math.max(0.3, Math.min(1, (frame.current.clientWidth - 4) / width, (window.innerHeight * 0.7 - 4) / height)));
    frame.current.scrollTo(0, 0);
  };

  // Opens with the whole map in sight where it can still be read, and on the best joined card where it can't.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || !frame.current || state.cards.length === 0) return;
    opened.current = true;
    const size = Math.max(0.7, Math.min(1, (frame.current.clientWidth - 4) / width));
    setZoom(size);
    const links = (id: string) => state.ties.filter((t) => t.from === id || t.to === id).length;
    const main = spots.get(state.cards.reduce((a, b) => (links(b.id) > links(a.id) ? b : a)).id)!;
    const box = frame.current;
    requestAnimationFrame(() => box.scrollTo((main.x + BOX.width / 2) * size - box.clientWidth / 2, (main.y + BOX.height / 2) * size - box.clientHeight / 2));
  }, [state, spots, width]);

  function press(id: string) {
    if (joining && picked && picked !== id) {
      setJoining(false);
      return desk.join({ from: picked, to: id });
    }
    setEnds({ from: "", to: "" });
    setPicked(picked === id ? "" : id);
  }

  if (state.cards.length === 0)
    return (
      <p className="text-sm">
        Nothing to draw yet.{" "}
        <button type="button" className="underline" onClick={() => desk.go("collect")}>
          Add a few cards first
        </button>
      </p>
    );

  const card = state.by.get(picked);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <div role="group" aria-label="Show on the map" className="flex flex-wrap gap-2">
          {EVERY.filter((k) => state.cards.some((c) => c.kind === k)).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={shown.has(k)}
              onClick={() => setShown(new Set(shown.has(k) ? [...shown].filter((x) => x !== k) : [...shown, k]))}
              className={`rounded-full border px-2.5 py-1 ${shown.has(k) ? "border-ink bg-card" : "border-line text-muted line-through"}`}
            >
              <KindIcon kind={k} /> {KINDS[k].many}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Size" className="ml-auto flex gap-1">
          <button type="button" className={BUTTON} aria-label="Smaller" onClick={() => setZoom((z) => Math.max(0.3, z / 1.25))}>
            −
          </button>
          <button type="button" className={BUTTON} aria-label="Bigger" onClick={() => setZoom((z) => Math.min(2, z * 1.25))}>
            +
          </button>
          <button type="button" className={BUTTON} onClick={fit}>
            Fit
          </button>
          <button type="button" className={BUTTON} title="Lays the map out afresh. Undo puts yours back." onClick={() => void act("Tidied up the map", (d) => ({ ...d, spots: {} }))}>
            Tidy up
          </button>
        </div>
      </div>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
        <span>Lines:</span>
        <span className="inline-flex items-center gap-1">
          <Line basis="saw" /> seen or on record
        </span>
        <span className="inline-flex items-center gap-1">
          <Line basis="told" /> told
        </span>
        <span className="inline-flex items-center gap-1">
          <Line basis="guess" /> a guess
        </span>
      </p>

      <div className="space-y-4">
        <div ref={frame} tabIndex={0} role="region" aria-label="Map of the case" className="max-h-[70vh] overflow-auto rounded border border-line bg-paper">
          <svg width={width * zoom} height={height * zoom} viewBox={`0 0 ${width} ${height}`} className="block select-none" data-testid="map">
            <defs>
              <marker id="tip" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0 0.5 8 4 0 7.5Z" fill="context-stroke" />
              </marker>
            </defs>
            {ties.map((t) => {
              const twins = ties.filter((o) => (o.from === t.from && o.to === t.to) || (o.from === t.to && o.to === t.from));
              return <TieLine key={t.id} tie={t} from={at(t.from)} to={at(t.to)} turn={(twins.indexOf(t) - (twins.length - 1) / 2) * (t.from < t.to ? 1 : -1)} strong={path ? onPath.has(t.id) : t.from === picked || t.to === picked} faded={path ? !onPath.has(t.id) : picked !== "" && t.from !== picked && t.to !== picked} onOpen={() => desk.join({ tie: t.id })} />;
            })}
            {cards.map((c) => {
              const spot = at(c.id);
              const chosen = c.id === picked || (path !== null && onPath.has(c.id));
              const title = lines(titleOf(c));
              return (
                <g
                  key={c.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={c.id === picked}
                  aria-label={`${KINDS[c.kind].name}: ${titleOf(c)}. ${BASES[c.basis].short}.`}
                  transform={`translate(${spot.x} ${spot.y})`}
                  opacity={faded(c.id) ? 0.35 : 1}
                  // A finger lands on what is drawn, not on the group around it. A drag must move the card and not the page.
                  className="cursor-grab outline-none [&:focus-visible>rect]:stroke-[4] [&_*]:touch-none"
                  onPointerDown={(e) => {
                    dragged.current = false;
                    if (e.button !== 0) return;
                    grip.current = { id: c.id, x: e.clientX, y: e.clientY, spot, moved: false };
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={(e) => {
                    const held = grip.current;
                    if (held?.id !== c.id) return;
                    const [dx, dy] = [e.clientX - held.x, e.clientY - held.y];
                    if (!held.moved && Math.hypot(dx, dy) < 5) return; // A shaky press is still a press.
                    held.moved = true;
                    setMoving({ id: c.id, spot: { x: Math.max(0, Math.round(held.spot.x + dx / zoom)), y: Math.max(0, Math.round(held.spot.y + dy / zoom)) } });
                  }}
                  onPointerUp={() => {
                    const held = grip.current;
                    grip.current = null;
                    if (!held?.moved) return;
                    dragged.current = true;
                    if (moving) void act("", (d) => ({ ...d, spots: { ...d.spots, [c.id]: moving.spot } })).then(() => setMoving(null));
                  }}
                  onPointerCancel={() => {
                    grip.current = null;
                    setMoving(null);
                  }}
                  // Answered at the click, which a finger sends last. Any sooner, and what opens under the finger gets the click.
                  onClick={() => {
                    if (!dragged.current) press(c.id);
                    dragged.current = false;
                  }}
                  onDoubleClick={() => desk.open(c.id)}
                  onKeyDown={(e) => {
                    const step = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[e.key];
                    if (step) {
                      e.preventDefault();
                      nudge(c.id, step);
                    } else if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      press(c.id);
                    }
                  }}
                >
                  <title>{titleOf(c)}</title>
                  <rect width={BOX.width} height={BOX.height} rx="6" fill="var(--color-card)" stroke={chosen ? "var(--color-doc)" : "var(--color-muted)"} strokeWidth={chosen ? 3 : 1.25} strokeDasharray={c.basis === "guess" ? "2 5" : c.basis === "told" ? "9 5" : undefined} />
                  <rect x="1.5" y="6" width="5" height={BOX.height - 12} rx="2" fill={COLOURS[c.kind]} />
                  <path d={SHAPES[c.kind]} fillRule="evenodd" transform="translate(14 9)" fill={COLOURS[c.kind]} />
                  <text x="36" y="21" fontSize="11" fill="var(--color-muted)">
                    {cut(whenLabel({ ...c, time: "", until: "", roughly: false }) || KINDS[c.kind].name, 22)}
                  </text>
                  {title.map((l, i) => (
                    <text key={i} x="14" y={39 + i * 15} fontSize="12.5" fontWeight="600" fill="var(--color-ink)">
                      {l}
                    </text>
                  ))}
                </g>
              );
            })}
          </svg>
        </div>

        {/* Stays at the foot of the screen while the map is in view, so a press shows its answer without moving the page. */}
          <section aria-label="The card you picked" aria-live="polite" className={`space-y-2 rounded border border-line bg-card p-3 text-sm [overflow-wrap:anywhere] ${card ? "sticky bottom-2 z-10 max-h-[45vh] overflow-y-auto shadow-lg" : ""}`}>
            {!card ? (
              <p>Press a card to see what it’s joined to. Drag one to move it, or use the arrow keys.</p>
            ) : joining ? (
              <p>
                Now press the card to join “{titleOf(card)}” to.{" "}
                <button type="button" className="underline" onClick={() => setJoining(false)}>
                  Never mind
                </button>
              </p>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <p className="font-semibold">
                    <KindIcon kind={card.kind} /> {titleOf(card)}
                  </p>
                  <button type="button" className="shrink-0 underline" onClick={() => setPicked("")}>
                    Put it away
                  </button>
                </div>
                <p className="flex flex-wrap gap-x-3 text-muted">
                  <BasisMark basis={card.basis} />
                  {whenLabel(card)}
                </p>
                {card.text && <p>{cut(card.text, 220)}</p>}
                <ul className="space-y-1">
                  {state.ties
                    .filter((t) => t.from === picked || t.to === picked)
                    .map((t) => (
                      <li key={t.id}>
                        {t.from === picked ? "It" : <CardName desk={desk} id={t.from} />} {t.how} {t.to === picked ? "it" : <CardName desk={desk} id={t.to} />} <BasisMark basis={t.basis} />
                      </li>
                    ))}
                </ul>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={BUTTON} onClick={() => desk.open(card.id)}>
                    Open it
                  </button>
                  {state.cards.length > 1 && (
                    <button type="button" className={BUTTON} onClick={() => setJoining(true)}>
                      Join it to…
                    </button>
                  )}
                </div>
              </>
            )}
          </section>

          <section aria-labelledby="between" className="space-y-2 rounded border border-line bg-card p-3 text-sm [overflow-wrap:anywhere]">
            <h2 id="between" className="font-semibold">
              How are these two joined?
            </h2>
            <div className="grid gap-x-3 sm:grid-cols-2">
              {(["from", "to"] as const).map((end) => (
                <select key={end} aria-label={end === "from" ? "First card" : "Second card"} value={ends[end]} onChange={(e) => (setPicked(""), setEnds({ ...ends, [end]: e.target.value }))} className={FIELD}>
                  <option value="">Pick a card</option>
                  <CardOptions cards={state.cards} without={end === "from" ? ends.to : ends.from} />
                </select>
              ))}
            </div>
            <div role="status">
              {ends.from &&
                ends.to &&
                (path ? (
                  <>
                    <ol className="space-y-1" data-testid="path">
                      {path.steps.map(({ card: c, tie }) => (
                        <li key={c.id}>
                          {tie && (
                            <span className="block pl-4 text-muted">
                              {tie.to === c.id ? tie.how : `(${titleOf(c)} ${tie.how} it)`} <BasisMark basis={tie.basis} />
                            </span>
                          )}
                          <CardName desk={desk} id={c.id} />
                        </li>
                      ))}
                    </ol>
                    <p className="mt-2">
                      {path.basis === "guess" ? "This rests on a guess, so it’s a guess." : path.basis === "told" ? "This rests on something you were told." : "Every step can be shown."} Being joined says nothing about why.
                    </p>
                  </>
                ) : (
                  <p>Nothing here joins them.</p>
                ))}
            </div>
          </section>
      </div>

      <details className="text-sm">
        <summary className="cursor-pointer">The same links as a list ({state.ties.length})</summary>
        <ul className="mt-2 space-y-1">
          {state.ties.map((t) => (
            <li key={t.id}>
              <CardName desk={desk} id={t.from} /> {t.how} <CardName desk={desk} id={t.to} /> <BasisMark basis={t.basis} />{" "}
              <button type="button" className="underline" aria-label={`Change the link: ${titleOf(state.by.get(t.from))} ${t.how} ${titleOf(state.by.get(t.to))}`} onClick={() => desk.join({ tie: t.id })}>
                Change
              </button>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

function Line({ basis }: { basis: Basis }) {
  return (
    <svg width="34" height="8" aria-hidden="true">
      <line x1="2" x2="32" y1="4" y2="4" stroke="var(--color-ink)" strokeWidth="2" strokeLinecap="round" strokeDasharray={DASHES[basis]} />
    </svg>
  );
}

/** One link. Two between the same cards bow apart, so neither hides the other. */
function TieLine({ tie, from, to, turn, strong, faded, onOpen }: { tie: Tie; from: Spot; to: Spot; turn: number; strong: boolean; faded: boolean; onOpen: () => void }) {
  const middle = (s: Spot) => ({ x: s.x + BOX.width / 2, y: s.y + BOX.height / 2 });
  const [a, b] = [middle(from), middle(to)];
  const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const bend = { x: (a.x + b.x) / 2 + (-(b.y - a.y) / long) * turn * 70, y: (a.y + b.y) / 2 + ((b.x - a.x) / long) * turn * 70 };
  const [start, end] = [edgeOf(a, bend), edgeOf(b, bend)];
  const label = { x: (start.x + 2 * bend.x + end.x) / 4, y: (start.y + 2 * bend.y + end.y) / 4 };
  const colour = strong ? "var(--color-doc)" : "var(--color-muted)";
  const d = `M${start.x} ${start.y}Q${bend.x} ${bend.y} ${end.x} ${end.y}`;
  return (
    <g opacity={faded ? 0.25 : 1}>
      <path d={d} fill="none" stroke={colour} strokeWidth={strong ? 3 : 1.75} strokeLinecap="round" strokeDasharray={DASHES[tie.basis]} markerEnd="url(#tip)" />
      {/* Wider than it looks, so it can be pressed. The same link can be opened from the list and from either card. */}
      <path d={d} fill="none" stroke="transparent" strokeWidth="16" className="cursor-pointer" onClick={onOpen} />
      <text x={label.x} y={label.y + 4} textAnchor="middle" fontSize="11.5" fill="var(--color-ink)" stroke="var(--color-paper)" strokeWidth="5" paintOrder="stroke" strokeLinejoin="round" className="pointer-events-none">
        {cut(tie.how, 26)}
      </text>
    </g>
  );
}
