import type { EvidenceItem } from "../evidence/store.ts";
import type { Live } from "./cards.ts";
import { BASES, isFirm, isSubject, weakest, type Basis, type Card, type CaseDoc, type Idea, type Tie } from "./model.ts";
import { putsThere } from "./story.ts";

/**
 * How well a case holds together. It weighs links, never people: which one everything hangs on, what
 * can't both be true, and what is missing. Each answer is something to go and check.
 */

// --- How two cards are joined ----------------------------------------------------------------------

/** A guess is a long way round. So the path shown is the one best shown, not the shortest on paper. */
const COST: Record<Basis, number> = { saw: 1, record: 1, told: 3, guess: 8 };

export interface Path {
  steps: { card: Card; tie: Tie | null }[];
  /** As good as its worst link. */
  basis: Basis;
}

export function pathBetween({ by, ties }: Live, from: string, to: string): Path | null {
  if (from === to || !by.has(from) || !by.has(to)) return null;
  const cost = new Map([[from, 0]]);
  const came = new Map<string, { id: string; tie: Tie }>();
  const waiting = new Set([from]);
  while (waiting.size > 0) {
    const here = [...waiting].reduce((a, b) => (cost.get(b)! < cost.get(a)! ? b : a));
    waiting.delete(here);
    if (here === to) break;
    for (const t of ties) {
      if (t.from !== here && t.to !== here) continue;
      const next = t.from === here ? t.to : t.from;
      const total = cost.get(here)! + COST[t.basis];
      if (total < (cost.get(next) ?? Infinity)) {
        cost.set(next, total);
        came.set(next, { id: here, tie: t });
        waiting.add(next);
      }
    }
  }
  if (!came.has(to)) return null;
  const steps: Path["steps"] = [];
  for (let id: string = to; ; id = came.get(id)!.id) {
    steps.unshift({ card: by.get(id)!, tie: came.get(id)?.tie ?? null });
    if (id === from) break;
  }
  return { steps, basis: weakest(steps.flatMap((s) => (s.tie ? [s.tie.basis] : []))) };
}

// --- The link everything hangs on ------------------------------------------------------------------

export interface Hinge {
  tie: Tie;
  /** How many cards would come loose from the rest without it. */
  loose: number;
}

/** Links that are the only thing joining two parts of the case, where both parts have at least two cards. */
export function hinges({ cards, ties }: Live): Hinge[] {
  const next = new Map<string, { to: string; tie: Tie }[]>(cards.map((c) => [c.id, []]));
  for (const t of ties) {
    next.get(t.from)!.push({ to: t.to, tie: t });
    next.get(t.to)!.push({ to: t.from, tie: t });
  }
  const seen = new Map<string, number>();
  const low = new Map<string, number>();
  const size = new Map<string, number>();
  const found: { tie: Tie; below: number; root: string }[] = [];
  const whole = new Map<string, number>();
  // Walked with a list and not by calling itself, so a long chain can't run out of room.
  for (const { id: root } of cards) {
    if (seen.has(root)) continue;
    const stack: { id: string; by: Tie | null; at: number }[] = [{ id: root, by: null, at: 0 }];
    seen.set(root, seen.size);
    low.set(root, seen.get(root)!);
    size.set(root, 1);
    while (stack.length > 0) {
      const top = stack.at(-1)!;
      const edge = next.get(top.id)![top.at];
      if (edge) {
        top.at += 1;
        if (edge.tie.id === top.by?.id) continue;
        if (seen.has(edge.to)) low.set(top.id, Math.min(low.get(top.id)!, seen.get(edge.to)!));
        else {
          seen.set(edge.to, seen.size);
          low.set(edge.to, seen.get(edge.to)!);
          size.set(edge.to, 1);
          stack.push({ id: edge.to, by: edge.tie, at: 0 });
        }
        continue;
      }
      stack.pop();
      const up = stack.at(-1);
      if (!up) {
        whole.set(root, size.get(root)!);
        continue;
      }
      low.set(up.id, Math.min(low.get(up.id)!, low.get(top.id)!));
      size.set(up.id, size.get(up.id)! + size.get(top.id)!);
      if (low.get(top.id)! > seen.get(up.id)!) found.push({ tie: top.by!, below: size.get(top.id)!, root });
    }
  }
  return found
    .map((f) => ({ tie: f.tie, loose: Math.min(f.below, whole.get(f.root)! - f.below) }))
    .filter((h) => h.loose >= 2)
    .sort((a, b) => b.loose - a.loose || a.tie.id.localeCompare(b.tie.id));
}

// --- What to check ---------------------------------------------------------------------------------

export interface Check {
  id: string;
  /** What is wrong or missing, then what would settle it. */
  text: string;
  todo: string;
  card?: string;
  tie?: string;
  /** Every card its words name. */
  about: string[];
  /** 1 first. */
  order: number;
}

const minutes = (c: Card) => (c.time ? Number(c.time.slice(0, 2)) * 60 + Number(c.time.slice(3)) : null);
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const named = (c: Card) => `“${c.title || "No title"}”`;

export const tieWords = (t: Tie, by: Live["by"]) => `${named(by.get(t.from)!)} ${t.how} ${named(by.get(t.to)!)}`;

export function toCheck(doc: CaseDoc, state: Live, items: EvidenceItem[]): Check[] {
  const { cards, by, ties } = state;
  const found: Check[] = [];
  const add = (order: number, id: string, text: string, todo: string, at: Partial<Pick<Check, "card" | "tie" | "about">> = {}) => {
    const tie = at.tie && ties.find((t) => t.id === at.tie);
    found.push({ id, text, todo, order, about: tie ? [tie.from, tie.to] : at.card ? [at.card] : [], ...at });
  };

  const hanging = hinges(state).filter((h) => !isFirm(h.tie.basis));
  for (const h of hanging)
    add(1, `hinge|${h.tie.id}`, `${h.loose} cards are joined to the rest only by this: ${tieWords(h.tie, by)}. You marked it “${BASES[h.tie.basis].short.toLowerCase()}”.`, "Check this link before any other. If it’s wrong, that whole part comes away.", { tie: h.tie.id });

  // One person put in two places at once: one of the two is wrong, or it isn't the same person. Only links that say they were there count, and a guess says nothing.
  const at = (id: string) =>
    ties.flatMap((t) => {
      const c = t.from === id ? by.get(t.to)! : t.to === id ? by.get(t.from)! : null;
      return c && t.basis !== "guess" && c.basis !== "guess" && putsThere(t, c) && c.day && c.time && c.where && !c.roughly ? [c] : [];
    });
  for (const who of cards.filter((c) => c.kind === "person" && c.basis !== "guess")) {
    const list = [...new Set(at(who.id))];
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const [a, b] = [list[i], list[j]];
        if (a.day === b.day && Math.abs(minutes(a)! - minutes(b)!) <= 10 && plain(a.where) !== plain(b.where)) add(1, `clash|${who.id}|${a.id}|${b.id}`, `Your cards put ${named(who)} at “${a.where}” and “${b.where}” within ten minutes: ${named(a)} and ${named(b)}. Is one of them wrong?`, "Both may be right if the two names are for one place. If not, a time is off, or it isn’t the same person.", { card: who.id, about: [who.id, a.id, b.id] });
      }
  }

  const photos = new Set(cards.filter((c) => c.kind === "file").map((c) => c.id));
  for (const who of cards.filter((c) => c.kind === "person" && !c.sure)) {
    const shown = ties.find((t) => (t.from === who.id && photos.has(t.to)) || (t.to === who.id && photos.has(t.from)));
    if (shown) add(2, `sure|${who.id}`, `${named(who)} is joined to a photo or video, and nothing says how you know it’s them.`, "Write how you know: you’ve met them, someone who knows them told you, or it’s only a likeness. A likeness is a guess.", { card: who.id });
  }

  for (const t of ties) {
    if (t.basis === "record" && t.proof.length === 0 && [t.from, t.to].every((id) => isSubject(by.get(id)!.kind))) add(3, `proof|${t.id}`, `You say a record shows that ${tieWords(t, by)}, and none is attached.`, "Add the record or photo that shows it, or change how you know.", { tie: t.id });
    if (t.basis === "guess" && !hanging.some((h) => h.tie.id === t.id)) add(5, `guess|${t.id}`, `Still a guess: ${tieWords(t, by)}.`, "What would show it, or rule it out? Write that down as a job.", { tie: t.id });
  }

  for (const c of cards) {
    if (c.basis === "told" && !c.source) add(3, `who|${c.id}`, `${named(c)} is something you were told, and it doesn’t say by whom.`, "Write who told you, and when. Police will ask.", { card: c.id });
    if (c.basis === "guess" && (c.kind === "person" || c.kind === "event")) add(4, `part|${c.id}`, `${named(c)} is marked as a guess, so the file for police sets it apart from what you know.`, c.kind === "person" ? "Open the card and say how you know they’re part of this. If you can’t yet, leave it as a guess." : "Open the card and say how you know it happened. If you can’t yet, leave it as a guess.", { card: c.id });
    if (c.kind === "event" && !c.day) add(4, `day|${c.id}`, `${named(c)} has no day.`, "A rough day is fine if you mark it as rough.", { card: c.id });
    if (c.kind === "file" && !c.day) add(4, `day|${c.id}`, `The file ${named(c)} has no date in it, and you haven’t given one.`, "Ask whoever took it for the original, or write what you know.", { card: c.id });
    if (c.kind === "file" && !c.source) add(4, `came|${c.id}`, `Nothing says how the file ${named(c)} came to you.`, "Say who took it and how you got it.", { card: c.id });
    if (c.kind === "organisation" && !c.records) add(6, `look|${c.id}`, `You haven’t looked ${named(c)} up in the public records.`, "Open its card and press “Look it up”.", { card: c.id });
  }

  // Everything known about someone or something comes from one mouth.
  for (const s of cards.filter((c) => isSubject(c.kind) && c.kind !== "place")) {
    const about = [...new Set(ties.flatMap((t) => (t.from === s.id ? [t.to] : t.to === s.id ? [t.from] : [])))].map((id) => by.get(id)!).filter((c) => !isSubject(c.kind) && c.basis === "told" && c.source);
    const firm = ties.some((t) => (t.from === s.id || t.to === s.id) && !isSubject(by.get(t.from === s.id ? t.to : t.from)!.kind) && isFirm(by.get(t.from === s.id ? t.to : t.from)!.basis));
    if (about.length >= 2 && !firm && new Set(about.map((c) => plain(c.source))).size === 1) add(3, `one|${s.id}`, `All ${about.length} things you have on ${named(s)} come from one source: ${about[0].source}.`, "Told twice by one person counts once. Look for someone or something else that shows it.", { card: s.id });
  }

  const ideas = Object.values(doc.ideas);
  if (cards.length >= 5 && !ideas.some((i) => i.ordinary)) add(2, "ordinary", "You haven’t written an ordinary explanation yet.", "Write the most innocent story that fits, then see what goes against it. If nothing does, that matters.");
  for (const i of items) if (i.details.saysAi) add(1, `ai|${i.id}`, `The file ${named(by.get(i.id)!)} says AI made it, or part of it.`, "Don’t use it as evidence of something that happened.", { card: i.id });
  return found.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}

// --- Which explanation is left standing ------------------------------------------------------------

/** The cards marked for and against each, by their ids. */
export interface Weighed {
  idea: Idea;
  against: string[];
  for: string[];
}

/**
 * Explanations by how much goes against each, fewest first. What fits an explanation counts for
 * little, because most things fit several. A guess can't count against anything.
 */
export function weighIdeas(doc: CaseDoc, { by }: Live): Weighed[] {
  return Object.values(doc.ideas)
    .map((idea) => {
      const marks = Object.entries(idea.marks).filter(([id]) => by.has(id) && by.get(id)!.basis !== "guess");
      const marked = (as: "for" | "against") => marks.flatMap(([id, m]) => (m === as ? [id] : []));
      return { idea, against: marked("against"), for: marked("for") };
    })
    .sort((a, b) => a.against.length - b.against.length || a.idea.made.localeCompare(b.idea.made) || a.idea.id.localeCompare(b.idea.id));
}

/** Where the explanations stand, in one or two sentences. It never says one is true. */
export function ideaSummary(weighed: Weighed[], pieces: number): string {
  if (weighed.length === 0) return "Write at least two explanations: the one you suspect, and the most innocent one that fits.";
  if (weighed.length === 1) return "One explanation can’t be tested against anything. Add another, and make it an ordinary one.";
  const marked = weighed.reduce((n, w) => n + w.against.length + w.for.length, 0);
  if (marked === 0) return pieces === 0 ? "Add notes, records or photos first. Then mark what each one says about each explanation." : "Go through the pieces below and mark what goes against each explanation.";
  const [first, second] = weighed;
  const least = first.against.length;
  const ties = weighed.filter((w) => w.against.length === least);
  const said = (n: number) => (n === 0 ? "Nothing" : n === 1 ? "One thing" : `${n} things`);
  if (ties.length > 1) return `${said(least)} ${least <= 1 ? "goes" : "go"} against ${ties.length === 2 ? "either" : "any of"} ${ties.map((t) => `“${t.idea.text}”`).join(ties.length === 2 ? " or " : ", ")}. So your evidence doesn’t tell them apart yet. Look for something that fits one and not the other.`;
  return `“${first.idea.text}” has the least against it (${least}, and the next has ${second.against.length}). That makes it the one to test next. It doesn’t make it true.`;
}

