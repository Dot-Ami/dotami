import type { Charity } from "../charities/queries.ts";
import { database } from "../money/db.ts";
import { type organisation, readsAsPerson } from "../money/queries.ts";
import { LIST_SOURCES, listKey, sameListName } from "./lists.ts";
import { placesFor } from "./places.ts";

export interface SameName {
  list: string;
  page: string;
  /** What the regulation prints. */
  name: string;
  /** What the body is listed under, when `name` is one of its other names. */
  listedAs: string | null;
}

/** Said with every answer from the lists. */
export const LISTS_CAUTION =
  "The lists give names only, so an entry with the same name isn't shown to be the same body. Check the address and the dates before you say anything. Finding no entry isn't a clean bill of health. These are Canada's own lists of organisations. The United Nations' lists, which Canada also applies, aren't here. Nor is Canada's Zimbabwe list, which mixes people and organisations. A listed body's own companies may not be on any of them. A few of the other names they give were left out, because they read like a person's.";

/**
 * Entries on Canada's sanctions and terrorist lists with exactly this name, and apart from those, the
 * ones that agree but for a legal ending one of the two leaves off. Null when the records aren't here.
 */
export function sameNameOnLists(name: string) {
  const db = database();
  const key = listKey(name);
  if (!db || !key) return null;
  const read = db.prepare("SELECT COUNT(DISTINCT list) lists, COUNT(DISTINCT list || ' ' || entry) organisations, COALESCE(SUM(name = ''), 0) otherNamesLeftOut FROM listed").get() as { lists: number; organisations: number; otherNamesLeftOut: number };
  const here = new Set((db.prepare("SELECT DISTINCT list FROM listed").all() as { list: string }[]).map((r) => r.list));
  // "VTB Bank (Belarus)" is printed "VTB Bank (Belarus) JSC", so a name is also looked up with its brackets opened.
  const asked = [name, name.replace(/[()]/g, " ")];
  const rows = db.prepare("SELECT list, entry, name, main, whole FROM listed WHERE key IN (?, ?) AND name <> '' ORDER BY list, entry, rowid").all(key, listKey(asked[1]) || key) as { list: string; entry: number; name: string; main: string; whole: string }[];
  const agrees = (listed: string) => (["same", "ending"] as const).find((how) => asked.some((a) => sameListName(a, listed) === how));
  const about = new Map(LIST_SOURCES.map((s) => [s.id, s]));
  // One line for each entry, by whichever of its names comes closest.
  const best = new Map<string, { how: "same" | "ending"; row: (typeof rows)[number] }>();
  for (const row of rows) {
    const [id, how] = [`${row.list} ${row.entry}`, agrees(row.name)];
    if (how && (how === "same" || !best.has(id)) && best.get(id)?.how !== "same") best.set(id, { how, row });
  }
  const like = (how: "same" | "ending"): SameName[] =>
    [...best.values()].filter((b) => b.how === how).map(({ row: r }) => ({ list: about.get(r.list)?.title ?? r.list, page: about.get(r.list)?.page ?? "", name: r.whole, listedAs: r.whole === r.main ? null : r.main }));
  return {
    read: { ...read },
    /** Lists whose file isn't on this computer, so nothing was checked against them. */
    notChecked: LIST_SOURCES.filter((s) => !here.has(s.id)).map((s) => s.title),
    sameName: like("same"),
    sameButForTheEnding: like("ending"),
    caution: LISTS_CAUTION,
  };
}

/** What *Look further* is about: an organisation, or a charity. A name that may be a person's is never put in a link for them, whichever way it was reached. */
export function lookFurther(org: ReturnType<typeof organisation>, listed: Charity | null) {
  const name = org?.name ?? listed?.name ?? null;
  const heldBack = org ? Boolean(org.maybe_person) : Boolean(listed && (listed.organisation?.maybe_person || readsAsPerson(listed.name)));
  return { name, heldBack, site: org ? (org.charities.find((c) => c.site)?.site ?? null) : (listed?.site ?? null), federal: (org ?? listed)?.corporations ?? [], places: placesFor(heldBack ? null : name) };
}
