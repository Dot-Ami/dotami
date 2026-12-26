"use client";

import { createContext, useContext, useEffect, useId, useRef, type ReactNode } from "react";

import type { Live } from "@/lib/case/cards";
import { BASES, KINDS, type Basis, type Card, type CaseDoc, type Kind } from "@/lib/case/model";
import type { EvidenceItem } from "@/lib/evidence/store";

export type Tab = "collect" | "map" | "story" | "sense" | "police";

/** What every part of a case gets: the case as it stands, and the ways to change it. */
export interface Desk {
  doc: CaseDoc;
  items: EvidenceItem[];
  state: Live;
  /** Makes one change, with the words that go in the history. False when it wasn't kept. */
  act: (words: string, how: (doc: CaseDoc) => CaseDoc) => Promise<boolean>;
  /** Opens a card, or the form for a new one. */
  open: (card: string | { kind: Kind }) => void;
  /** Opens the form that joins two cards, or changes how they are joined. */
  join: (given: { from?: string; to?: string } | { tie: string }) => void;
  go: (tab: Tab) => void;
}

export const FIELD = "mt-1 block w-full rounded border border-line bg-paper p-2 font-normal";
export const BUTTON = "rounded border border-line bg-card px-3 py-1.5 text-sm font-semibold hover:border-ink disabled:opacity-60";
export const MAIN = "rounded border border-doc bg-doc-bg px-3 py-1.5 text-sm font-semibold hover:border-ink disabled:opacity-60";
export const SMALL = "text-sm underline";

/** Colour says who, what or where. Things that only show it stay grey. */
export const COLOURS: Record<Kind, string> = { person: "var(--color-person)", organisation: "var(--color-organisation)", place: "var(--color-place)", event: "var(--color-event)", note: "var(--color-muted)", record: "var(--color-muted)", file: "var(--color-muted)" };

/** One shape for each kind, in a 16 by 16 box, so none depends on its colour. */
export const SHAPES: Record<Kind, string> = {
  person: "M8 1.5a3 3 0 1 1 0 6 3 3 0 0 1 0-6ZM2 14.5c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5Z",
  organisation: "M2 14.5V3l6-1.5V6l6 1.5v7H9.5V11h-3v3.5ZM4 5v1.5h2V5Zm0 3v1.5h2V8Zm6 1v1.5h2V9Z",
  place: "M8 1a5 5 0 0 1 5 5c0 3.5-5 9-5 9S3 9.5 3 6a5 5 0 0 1 5-5Zm0 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z",
  event: "M2 3h2V1.5h2V3h4V1.5h2V3h2v11.5H2Zm1.5 4v6h9V7Z",
  note: "M2 2h12v12H2Zm1.5 1.5v9h9v-9ZM5 5.5h6V7H5Zm0 3h4V10H5Z",
  record: "M3 1h7l3 3v11H3Zm1.5 1.5v11h7V5H9V2.5ZM6 7h4v1.5H6Zm0 3h4v1.5H6Z",
  file: "M1.5 2.5h13v11h-13ZM3 4v6l3-3 2.5 2.5L10.5 8 13 10.5V4Zm7.5 1a1 1 0 1 1 0 2 1 1 0 0 1 0-2Z",
};

export function KindIcon({ kind }: { kind: Kind }) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" className="inline-block shrink-0 align-[-0.15em]" style={{ fill: COLOURS[kind] }}>
      <path d={SHAPES[kind]} fillRule="evenodd" />
    </svg>
  );
}

/** How a line is drawn for each way of knowing. Whole when it can be shown, broken when it can't yet. */
export const DASHES: Record<Basis, string | undefined> = { saw: undefined, record: undefined, told: "9 5", guess: "1.5 6" };

export function BasisMark({ basis }: { basis: Basis }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-sm text-muted">
      <svg width="24" height="8" aria-hidden="true">
        <line x1="1" x2="23" y1="4" y2="4" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeDasharray={DASHES[basis]} />
      </svg>
      {BASES[basis].short}
    </span>
  );
}

export const titleOf = (c: Card | undefined) => c?.title || (c ? `${KINDS[c.kind].name} with no title` : "A card that is gone");

/** A card's name as a button that opens it. */
export function CardName({ desk, id }: { desk: Desk; id: string }) {
  const card = desk.state.by.get(id);
  if (!card) return null;
  return (
    <button type="button" className="inline text-left font-semibold [overflow-wrap:anywhere]" onClick={() => desk.open(id)}>
      <KindIcon kind={card.kind} /> <span className="underline underline-offset-2">{titleOf(card)}</span>
    </button>
  );
}

const ORDER: Kind[] = ["event", "person", "organisation", "place", "note", "record", "file"];
/** Every card, sorted by kind, to pick one from. */
export function CardOptions({ cards, without }: { cards: Card[]; without?: string }) {
  return ORDER.map((kind) => {
    const some = cards.filter((c) => c.kind === kind && c.id !== without).sort((a, b) => a.title.localeCompare(b.title));
    return (
      some.length > 0 && (
        <optgroup key={kind} label={KINDS[kind].many}>
          {some.map((c) => (
            <option key={c.id} value={c.id}>
              {titleOf(c).slice(0, 70)}
            </option>
          ))}
        </optgroup>
      )
    );
  });
}

/** Nothing is picked until the person picks it: how a thing is known is the first thing police ask, so it can't be left to a default. */
export function BasisPicker({ value, onChange, legend = "How do you know?" }: { value: Basis | null; onChange: (basis: Basis) => void; legend?: string }) {
  const name = useId();
  return (
    <fieldset>
      <legend className="font-semibold">{legend}</legend>
      <div className="mt-1 grid gap-1 sm:grid-cols-2">
        {(Object.keys(BASES) as Basis[]).map((b) => (
          <label key={b} className="flex items-start gap-2">
            <input type="radio" name={name} required checked={value === b} onChange={() => onChange(b)} className="mt-1" />
            <span>{BASES[b].name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** What went wrong with the last change. A window lies over the page's own message, so it says it too. */
export const Problem = createContext("");

/** One thing at a time: a second press while the first is being saved does nothing. */
export function useOne(): (what: () => Promise<unknown>) => Promise<void> {
  const running = useRef(false);
  return async (what) => {
    if (running.current) return;
    running.current = true;
    try {
      await what();
    } finally {
      running.current = false;
    }
  };
}

const LEAVE = "Leave without saving what you typed?";
/** While `unsaved`, closing or reloading the page asks first, and so does following a link. */
function useKeepWords(unsaved: boolean) {
  useEffect(() => {
    if (!unsaved) return;
    const closing = (e: BeforeUnloadEvent) => e.preventDefault();
    const link = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest("a[href]") : null;
      if (!a || a.getAttribute("target") === "_blank" || e.ctrlKey || e.metaKey || e.shiftKey || window.confirm(LEAVE)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("beforeunload", closing);
    document.addEventListener("click", link, true);
    return () => {
      window.removeEventListener("beforeunload", closing);
      document.removeEventListener("click", link, true);
    };
  }, [unsaved]);
}

/**
 * A window over the page. It holds the focus while it is open and gives it back when it closes. With
 * `unsaved`, Escape and the close button ask first, so a slip doesn't lose what was typed.
 */
export function Window({ title, unsaved = false, onClose, children }: { title: string; unsaved?: boolean; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  const problem = useContext(Problem);
  const alert = useRef<HTMLParagraphElement>(null);
  useEffect(() => void (problem && alert.current?.scrollIntoView({ block: "nearest" })), [problem]);
  useKeepWords(unsaved);
  const wasOn = useRef<Element | null>(null);
  useEffect(() => {
    wasOn.current = document.activeElement;
    const dialog = box.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (wasOn.current instanceof HTMLElement || wasOn.current instanceof SVGElement) wasOn.current.focus();
    };
  }, []);
  const leave = () => {
    if (!unsaved || window.confirm(LEAVE)) onClose();
  };
  return (
    <dialog
      ref={box}
      aria-label={title}
      // Handled here and not left to the browser: Chrome lets a page say no to Escape once, then closes the window anyway.
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.nativeEvent.isComposing) return;
        e.preventDefault();
        leave();
      }}
      onCancel={(e) => {
        if (e.target !== box.current) return; // A file picker inside was cancelled.
        e.preventDefault();
        leave();
      }}
      onClose={() => {
        // Closed by the browser without asking, as a phone's Back button can.
        if (!unsaved) return onClose();
        box.current?.showModal();
        leave();
      }}
      className="m-auto max-h-[92vh] w-[min(44rem,calc(100vw-1rem))] overflow-y-auto rounded border border-line bg-card p-4 text-ink [overflow-wrap:anywhere] backdrop:bg-black/50"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        <button type="button" className={BUTTON} onClick={leave}>
          Close
        </button>
      </div>
      {problem && (
        <p ref={alert} role="alert" className="mt-3 rounded border border-warn bg-warn-bg px-3 py-2 text-sm">
          {problem}
        </p>
      )}
      <div className="mt-3 space-y-4 text-sm">{children}</div>
    </dialog>
  );
}
