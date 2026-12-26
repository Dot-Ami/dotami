import type { EvidenceItem } from "../evidence/store.ts";
import { albertaClock, albertaDay, momentOf } from "../evidence/sun.ts";
import { formatDate } from "../dates.ts";
import type { CaseDoc, Card, Tie } from "./model.ts";
import { newCard } from "./model.ts";

/** Which files belong to a case: the photo store keeps them under this name. */
export const filesOf = (caseId: string) => `board:${caseId}`;

/** What the person says comes first, then what the file says. A file's time is put on Alberta's clock when it gives an offset. */
export function whenTaken(item: EvidenceItem): { day: string; time: string; from: "said" | "file" | "" } {
  if (item.said.when) return { day: item.said.when.slice(0, 10), time: item.said.when.slice(11, 16), from: "said" };
  const { taken, offset } = item.details;
  if (!taken) return { day: "", time: "", from: "" };
  const at = offset === null ? null : momentOf(taken, offset);
  return at ? { day: albertaDay(at.when), time: albertaClock(at.when), from: "file" } : { day: taken.slice(0, 10), time: taken.slice(11, 16), from: "file" };
}

/** A photo or video as a card. It is worked out from the file every time, so the two can't disagree. */
export function fileCard(item: EvidenceItem): Card {
  const { day, time } = whenTaken(item);
  const place = item.details.place;
  return newCard(item.id, "file", item.addedAt, {
    title: item.said.note.split("\n")[0].slice(0, 120) || item.name,
    text: item.said.note,
    day,
    time,
    where: item.said.where || (place ? `${place.lat}, ${place.lon}` : ""),
    basis: "record",
    source: item.said.source,
  });
}

export interface Live {
  cards: Card[];
  by: Map<string, Card>;
  ties: Tie[];
}

/** The case as it stands: what was written, a card for each file, and the links whose two ends are both still here. */
export function live(doc: CaseDoc, items: EvidenceItem[]): Live {
  const cards = [...Object.values(doc.cards), ...items.map(fileCard)];
  const by = new Map(cards.map((c) => [c.id, c]));
  const ties = Object.values(doc.ties)
    .filter((t) => by.has(t.from) && by.has(t.to))
    .map((t) => (t.proof.every((p) => by.has(p)) ? t : { ...t, proof: t.proof.filter((p) => by.has(p)) }));
  return { cards, by, ties };
}

/** "About 3 March 2026 at 14:30", or nothing. */
export function whenLabel(c: Pick<Card, "day" | "time" | "until" | "roughly">): string {
  if (!c.day) return "";
  const days = c.until && c.until > c.day ? `${formatDate(c.day)} to ${formatDate(c.until)}` : `${formatDate(c.day)}${c.time ? ` at ${c.time}` : ""}`;
  return c.roughly ? `About ${days}` : days;
}

/** Earliest first. A day with no time comes before that day's times, because it could be any of them. */
export const byWhen = (a: Card, b: Card) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time) || a.made.localeCompare(b.made) || a.id.localeCompare(b.id);
