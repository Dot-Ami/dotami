import { daysBetween } from "../dates.ts";
import { byWhen, type Live } from "./cards.ts";
import { isSubject, weakest, type Basis, type Card, type Tie } from "./model.ts";

/**
 * The case as a storyboard: one frame for each dated thing, in order, and under them who and what was
 * there. The frames are evenly spaced and the gap is written between them, because real cases bunch
 * up: three things in one night, then nothing for a year.
 */
export interface Frame {
  card: Card;
  /** "3 weeks later", or empty for the first and for the same day. */
  gap: string;
  /** Who, what and where is joined to it. */
  who: { id: string; basis: Basis }[];
}
export interface Story {
  frames: Frame[];
  /** One row for each subject joined to at least one frame, in the order they first appear. */
  rows: { card: Card; at: ({ tie: Tie; there: boolean; basis: Basis } | null)[] }[];
  /** Events and files with no day. */
  undated: Card[];
}

/** The only words that put somebody there. Being named, or telling somebody about it, doesn't, and neither do words we don't know. */
const THERE = new Set(["was at", "saw", "took part in", "happened at", "was taken at", "shows", "is shown in"]);
export const putsThere = (tie: Tie, moment: Card) => (moment.kind === "event" || moment.kind === "file") && THERE.has(tie.how.trim().toLowerCase());

/** How well it is known that they were there. A sure link to a person who may be somebody else, or to a night that may not have happened, is no better than that. */
export const presence = (tie: Tie, moment: Card, who: Card) => weakest([tie.basis, moment.basis, ...(who.kind === "person" ? [who.basis] : [])]);

const some = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"} later`;
export function gapLabel(from: string, to: string): string {
  const days = daysBetween(from, to);
  if (days <= 0) return "";
  if (days < 14) return some(days, "day");
  if (days < 60) return some(Math.round(days / 7), "week");
  if (days < 730) return some(Math.round(days / 30.44), "month");
  return some(Math.round(days / 365.25), "year");
}

export function story({ cards, by, ties }: Live): Story {
  const moments = cards.filter((c) => !isSubject(c.kind));
  const dated = moments.filter((c) => c.day).sort(byWhen);
  const joins = (id: string) => ties.filter((t) => t.from === id || t.to === id);
  const frames = dated.map((card, i) => ({
    card,
    gap: i === 0 ? "" : gapLabel(dated[i - 1].day, card.day),
    who: joins(card.id).flatMap((t) => {
      const other = by.get(t.from === card.id ? t.to : t.from)!;
      return isSubject(other.kind) ? [{ id: other.id, basis: presence(t, card, other) }] : [];
    }),
  }));
  const seen: string[] = [];
  for (const f of frames) for (const w of f.who) if (!seen.includes(w.id)) seen.push(w.id);
  const order = { person: 0, organisation: 1, place: 2 } as Record<string, number>;
  const rows = seen
    .map((id) => by.get(id)!)
    .sort((a, b) => order[a.kind] - order[b.kind] || seen.indexOf(a.id) - seen.indexOf(b.id))
    .map((card) => ({ card, at: frames.map(({ card: moment }) => {
        const both = ties.filter((t) => (t.from === card.id && t.to === moment.id) || (t.to === card.id && t.from === moment.id));
        // The one best known, when two links say it.
        const best = both.filter((t) => putsThere(t, moment)).concat(both).reduce<Tie | null>((a, t) => (!a || (putsThere(t, moment) === putsThere(a, moment) && weakest([a.basis, t.basis]) === a.basis && t.basis !== a.basis) ? t : a), null);
        return best ? { tie: best, there: putsThere(best, moment), basis: presence(best, moment, card) } : null;
      }) }));
  return { frames, rows, undated: moments.filter((c) => !c.day && (c.kind === "event" || c.kind === "file")) };
}
