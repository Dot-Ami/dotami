import type { EvidenceItem } from "../evidence/store.ts";
import { samePicture } from "../evidence/likeness.ts";
import type { Live } from "./cards.ts";
import { DETAIL_NAMES, details, phrases, plain } from "./extract.ts";
import { isSubject, sameTie, weakest, type Basis, type Card } from "./model.ts";

/**
 * Looks through one case for links the person may have missed. Each is a suggestion with its reason
 * and what else could explain it. Nothing joins two cards until the person says yes, and a "no" is
 * remembered. It compares only what is already in the case: it can't look anyone up.
 */
export type FindRule = "named" | "detail" | "copy" | "near" | "same-spot" | "together";
export interface Possible {
  /** The same suggestion always has the same id, so a "no" holds. */
  id: string;
  rule: FindRule;
  from: string;
  to: string;
  how: string;
  basis: Basis;
  proof: string[];
  because: string;
  /** What else it could be. */
  but: string;
  /** 3: look at this first. 1: worth a glance. */
  strength: 1 | 2 | 3;
}

const words = (c: Card) => [c.title, c.text, c.where, c.source].join("\n");

/** What a card can be found by in someone's words. One short word would turn up everywhere. */
export function callNames(c: Card): string[] {
  return [c.title, ...c.also].map((n) => phrases(n).trim()).filter((n) => n.length >= 4 && (n.includes(" ") || n.length >= 6 || c.kind !== "person"));
}

/** Metres between two points, near enough over a few kilometres. */
export function metresApart(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const north = (a.lat - b.lat) * 111_320;
  const east = (a.lon - b.lon) * 111_320 * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  return Math.hypot(north, east);
}

/** Two pieces from one mouth, or one file, are one piece. */
const sourceOf = (c: Card) => plain(c.source) || c.id;

export function findLinks({ cards, by, ties }: Live, items: EvidenceItem[], passed: Readonly<Record<string, true>> = {}): Possible[] {
  const found = new Map<string, Possible>();
  const joined = (from: string, to: string) => ties.some((t) => sameTie(t, { from, to }));
  const add = (p: Omit<Possible, "id">, mark = "") => {
    const id = `${p.rule}|${p.from}|${p.to}${mark && `|${mark}`}`;
    if (p.from !== p.to && !Object.hasOwn(passed, id) && !joined(p.from, p.to) && !found.has(id)) found.set(id, { id, ...p });
  };
  const subjects = cards.filter((c) => isSubject(c.kind));
  const pieces = cards.filter((c) => !isSubject(c.kind));

  // A name that is in a note, but not joined to it.
  for (const piece of cards) {
    const said = (isSubject(piece.kind) ? [piece.text] : [piece.title, piece.text, piece.where, piece.source]).map(phrases).join("|");
    for (const s of subjects) {
      if (s.id === piece.id) continue;
      const name = callNames(s).find((n) => said.includes(` ${n} `));
      if (!name) continue;
      const where = s.kind === "place" && phrases(piece.where).includes(` ${name} `);
      const alone = s.kind === "person" && !name.includes(" ");
      const ends = where && piece.kind === "event" ? { from: piece.id, to: s.id, how: "happened at" } : { from: s.id, to: piece.id, how: "is named in" };
      add({ rule: "named", ...ends, basis: piece.basis, proof: [], because: `“${s.title}” is named in “${piece.title}”.`, but: alone ? "One name by itself can be a town, a street or someone else." : s.kind === "person" ? "Two people can share a name. Check that it’s the same one." : "Being named isn’t the same as being involved.", strength: alone ? 1 : 2 });
    }
  }

  // The same number, plate, address or exact sum in two places.
  const holders = new Map<string, { shown: string; kind: keyof typeof DETAIL_NAMES; at: string[] }>();
  for (const c of cards)
    for (const d of details(words(c) + (c.link.startsWith("http") ? `\n${c.link}` : ""))) {
      const held = holders.get(d.key) ?? holders.set(d.key, { shown: d.shown, kind: d.kind, at: [] }).get(d.key)!;
      held.at.push(c.id);
    }
  for (const [key, { shown, kind, at }] of holders)
    for (let i = 0; i < at.length; i++)
      for (let j = i + 1; j < at.length; j++)
        add({ rule: "detail", from: at[i], to: at[j], how: `has the same ${DETAIL_NAMES[kind]} as`, basis: weakest([by.get(at[i])!.basis, by.get(at[j])!.basis]), proof: [], because: `Both have the ${DETAIL_NAMES[kind]} ${shown}.`, but: kind === "money" ? "The same sum can be chance, a set price or one payment written down twice." : kind === "plate" ? "One may have been copied from the other. More than one person can drive a vehicle, too." : "One may have been copied from the other. An office, a family or a public line can share one too.", strength: kind === "money" || kind === "web" ? 2 : 3 }, key);

  // Pictures that may be one picture, or were taken close together.
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++) {
      const [a, b] = [items[i], items[j]];
      if (!by.has(a.id) || !by.has(b.id)) continue;
      if (a.from?.sha256 === b.sha256 || b.from?.sha256 === a.sha256) continue; // A still and its own video.
      if (samePicture(a.likeness, b.likeness)) add({ rule: "copy", from: a.id, to: b.id, how: "may be a copy of", basis: "guess", proof: [], because: "The two pictures look almost the same.", but: "If one is a copy of the other, they count as one. Two moments from one camera look like this too.", strength: 2 });
      const [p, q] = [a.details.place, b.details.place];
      const apart = p && q ? metresApart(p, q) : Infinity;
      if (apart <= 200) add({ rule: "near", from: a.id, to: b.id, how: "was taken close to", basis: "record", proof: [], because: `The files put them about ${Math.max(10, Math.round(apart / 10) * 10)} metres apart.`, but: "A phone’s idea of where it is can be off by a street or more.", strength: 1 });
    }

  // Two events at one spot, when nobody has made a card for the place.
  const spots = new Map<string, Card[]>();
  for (const c of pieces) if (c.kind === "event" && plain(c.where).length >= 4) spots.set(plain(c.where), [...(spots.get(plain(c.where)) ?? []), c]);
  for (const at of spots.values())
    for (let i = 1; i < at.length; i++) {
      const sameDay = at[i].day !== "" && at[i].day === at[i - 1].day;
      add({ rule: "same-spot", from: at[i - 1].id, to: at[i].id, how: sameDay ? "was the same day and place as" : "was in the same place as", basis: weakest([at[i - 1].basis, at[i].basis]), proof: [], because: `Both were at “${at[i].where}”${sameDay ? " on the same day" : ""}.`, but: "A busy place has many things happen in it.", strength: sameDay ? 2 : 1 });
    }

  // Two people or bodies that keep turning up in the same places, by accounts that don't come from one mouth.
  const met = new Map<string, Set<string>>(subjects.filter((s) => s.kind !== "place").map((s) => [s.id, new Set<string>()]));
  for (const t of ties) {
    if (met.has(t.from) && !isSubject(by.get(t.to)!.kind)) met.get(t.from)!.add(t.to);
    if (met.has(t.to) && !isSubject(by.get(t.from)!.kind)) met.get(t.to)!.add(t.from);
  }
  const all = [...met.entries()].filter(([, at]) => at.size >= 2);
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++) {
      const shared = [...all[i][1]].filter((id) => all[j][1].has(id));
      const mouths = new Set(shared.map((id) => sourceOf(by.get(id)!)));
      if (mouths.size < 2) continue;
      add({ rule: "together", from: all[i][0], to: all[j][0], how: "turns up alongside", basis: "guess", proof: shared.slice(0, 50), because: `They are both joined to ${shared.length} of the same cards: ${shared.slice(0, 3).map((id) => `“${by.get(id)!.title}”`).join(", ")}${shared.length > 3 ? " and more" : ""}.`, but: "Neighbours, co-workers and family turn up together too. It says nothing about why.", strength: mouths.size >= 3 ? 2 : 1 });
    }

  return [...found.values()].sort((a, b) => b.strength - a.strength || a.id.localeCompare(b.id));
}
