import { daysBetween } from "../dates.ts";
import { database } from "../money/db.ts";
import { sourceById } from "../money/sources.ts";
import { today } from "../today.ts";
import { hiddenPeople, hidesNobody, holdsHiddenName } from "./hidden.ts";
import { ALSO_HIDDEN, COVERED, GAP_DAYS, HIDDEN_MINISTER, MONEY_STARTS, NEED_BOTH_NAMES, NOBODY_THAT_DAY, NOT_COVERED, NO_MINISTER, NO_ROLE, PARTLY, SIMILAR_TITLE, firstDay, heldOn, lastDay, mayShow, nameWords, namesPerson, typedNames, type Role } from "./rules.ts";
import { ministersCover } from "./words.ts";

/**
 * The only way to read who holds or held a public office. The page, the API and the MCP server all
 * call these functions, so the rules in rules.ts hold everywhere. None of them lists everyone.
 */
type Row = Role & { id: number; read_on: string };

/** Everything on record, with the people who must not be shown marked. The build keeps their posts without their names. */
function allRoles(where = "1 = 1"): (Row & { hidden: boolean })[] {
  const db = database();
  if (!db) return [];
  const [hidden, day] = [hiddenPeople(), today()];
  const rows = db.prepare(`SELECT id, person, source, given, surname, office, body, place, kind, start, start_is AS startIs, "end", end_is AS endIs, url, read_on FROM role WHERE ${where}`).all() as unknown as Row[];
  return rows.filter((r) => mayShow(r, r.read_on, day)).map((r) => ({ ...r, hidden: r.surname === "" || hidden.has(r.person) }));
}

export interface Office {
  office: string;
  body: string;
  place: string | null;
  start: string | null;
  startIs: Role["startIs"];
  end: string | null;
  endIs: Role["endIs"];
  source: { title: string; publisher: string; licence: string; url: string; readOn: string };
}

const office = (r: Row): Office => {
  const from = sourceById(r.source)!;
  return { office: r.office, body: r.body, place: r.place, start: r.start, startIs: r.startIs, end: r.end, endIs: r.endIs, source: { title: from.title, publisher: from.publisher, licence: from.licence, url: r.url, readOn: r.read_on } };
};

export interface Holder {
  /** The code that hides this record when it goes in data/hidden-people.txt. */
  code: string;
  name: string;
  /** Said when the record lacks one of the names typed. */
  note: string | null;
  offices: Office[];
}
export type RoleAnswer = { found: Holder[]; more: boolean; message: string | null };

const MOST = 10;
const newestFirst = (a: Row, b: Row) => Number(a.endIs === "ended") - Number(b.endIs === "ended") || firstDay(b.start ?? "0000").localeCompare(firstDay(a.start ?? "0000"));

/** Offices on record under a name. Needs a surname and at least the start of a first name. */
export function findOffices(typed: string): RoleAnswer {
  const names = typedNames(typed);
  if (names[0].length < 2) return { found: [], more: false, message: NEED_BOTH_NAMES };
  const people = { yes: new Map<string, Row[]>(), partly: new Map<string, Row[]>() };
  for (const row of allRoles()) {
    const fits = row.hidden ? [] : names.map((words) => namesPerson(words, row));
    const into = fits.includes("yes") ? people.yes : fits.includes("partly") ? people.partly : null;
    into?.set(row.person, [...(into.get(row.person) ?? []), row]);
  }
  const which = people.yes.size ? people.yes : people.partly;
  const found = [...which].map(([code, rows]) => ({ code, name: `${rows[0].given} ${rows[0].surname}`, note: which === people.partly ? PARTLY : null, offices: rows.sort(newestFirst).map(office) }));
  return { found: found.slice(0, MOST), more: found.length > MOST, message: found.length ? null : NO_ROLE };
}

/** Does this text hold the first and last name of someone in the list, hidden or not? Asked before an address is sent to another site. */
export const namesOfficeHolder = (text: string): boolean => {
  const words = nameWords(text);
  const kept = database()?.prepare("SELECT value FROM meta WHERE key = 'hidden-names'").get() as { value: string } | undefined;
  if (kept && holdsHiddenName(words, new Set(JSON.parse(kept.value) as string[]))) return true;
  return allRoles().some((r) => r.surname !== "" && nameWords(r.surname).every((w) => words.includes(w)) && nameWords(r.given).some((g) => g.length > 1 && words.includes(g)));
};

/** Lines of data/hidden-people.txt that hide nobody, so a slip there doesn't go unnoticed. */
export const hideSlips = (): number => {
  const codes = new Set((database()?.prepare("SELECT DISTINCT person FROM role").all() ?? []).map((r) => (r as { person: string }).person));
  return hidesNobody((code) => codes.has(code));
};

const FILLER = new Set(["minister", "ministers", "responsible", "ministry", "department", "associate", "president", "premier", "of", "and", "the", "for", "a"]);
/** Words that many titles share, so sharing one says nothing about whose work it was. */
const COMMON = new Set(["service", "services", "public", "human", "relations", "affairs", "development", "economic", "general", "corporate", "resource", "resources", "office", "commission", "council", "change", "areas", "northern"]);
/** The words of a title that say what it is about. "Service Alberta" is one name, so it stays one word. */
const titleWords = (text: string) => [...new Set(nameWords(text.replace(/service alberta/gi, "servicealberta").replace(/[’']s\b/gi, "").replace(/\bchildrens\b/gi, "children")).filter((w) => !FILLER.has(w)))];

export interface Minister extends Office {
  name: string;
  code: string;
  /** "maybe": the record gives only a month or a year, and the day falls inside it. */
  held: "yes" | "maybe";
  /** "similar": this post only shares words with the department's title, or it is an associate minister's. */
  title: "same" | "similar";
}

export interface MinisterAnswer {
  ministers: Minister[];
  /** What to say with them, or why there are none. */
  message: string | null;
}

/** The last day the list of ministers can speak for: the day it was read. Null when it isn't here. */
export const ministersUntil = (): string | null => (database()?.prepare("SELECT MAX(read_on) day FROM role WHERE source = 'ab-offices'").get() as { day: string | null } | undefined)?.day ?? null;

/**
 * Who held the cabinet post with a department's title on a day. Departments are renamed often. When no
 * post had the title that day, posts that share a telling word come back marked "similar", for a person
 * to check: a loose match shown as an answer would put the wrong name to a decision. An associate
 * minister never counts as the department's own. Cabinet only.
 */
export function ministerOn(department: string, day: string): MinisterAnswer {
  const wanted = /\bpremier\b/i.test(department) && !/deputy/i.test(department) ? ["executive", "council"] : titleWords(department.slice(0, 200));
  const until = ministersUntil();
  if (wanted.length === 0 || !until || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ministers: [], message: NO_MINISTER };
  if (day < MONEY_STARTS || day > until) return { ministers: [], message: ministersCover(until) };
  const posts = allRoles("kind = 'cabinet'").map((r) => {
    const words = titleWords(r.office);
    const shared = wanted.filter((w) => words.includes(w));
    const associate = /^associate/i.test(r.office);
    const exact = shared.length === wanted.length && words.length === wanted.length;
    return { r, held: heldOn(r, day, r.read_on), associate, exact, same: exact && !associate, all: shared.length === wanted.length, telling: shared.filter((w) => !COMMON.has(w)).length, words: words.length };
  });
  const then = posts.flatMap((p) => (p.held === "no" ? [] : [{ ...p, held: p.held }]));
  const same = then.filter((t) => t.same);
  if (same.length === 0 && emptyThen(posts.filter((p) => p.same).map((p) => p.r), day)) return { ministers: [], message: NOBODY_THAT_DAY };
  // Put in order before anyone is hidden: otherwise the next closest post would be offered as if this one didn't exist.
  const close = (same.length ? then.filter((t) => t.exact) : then.filter((t) => t.telling > 0 || t.all)).sort(
    (a, b) => Number(b.same) - Number(a.same) || b.telling - a.telling || Number(a.associate) - Number(b.associate) || a.words - b.words || a.r.start!.localeCompare(b.r.start!),
  );
  if (close.length === 0) return { ministers: [], message: NO_MINISTER };
  if (same.length ? same.every((t) => t.r.hidden) : close[0].r.hidden) return { ministers: [], message: HIDDEN_MINISTER };
  const ministers = close
    .filter((t) => !t.r.hidden)
    .slice(0, MOST)
    .map(({ r, held, same: exact }): Minister => ({ name: `${r.given} ${r.surname}`, code: r.person, held, title: exact ? "same" : "similar", ...office(r) }));
  const say = [...(same.length ? [] : [SIMILAR_TITLE]), ...(close.some((t) => t.r.hidden) ? [ALSO_HIDDEN] : [])];
  return { ministers, message: say.join(" ") || null };
}

/** Did this post stand empty that day, with someone in it shortly before and shortly after? */
function emptyThen(posts: Role[], day: string): boolean {
  const before = posts.flatMap((r) => (r.endIs === "ended" && lastDay(r.end!) < day ? [lastDay(r.end!)] : [])).sort().at(-1);
  const after = posts.flatMap((r) => (r.start && firstDay(r.start) > day ? [firstDay(r.start)] : [])).sort()[0];
  return before !== undefined && after !== undefined && daysBetween(before, after) <= GAP_DAYS;
}

/** Is there a list of offices here at all? Not with a database made before there was one. */
export const hasOffices = (): boolean => Boolean(database()?.prepare("SELECT 1 FROM role LIMIT 1").get());

/** Who the list on this computer covers. A list that failed to download is named as missing, so "not found" never leans on it. */
export function coverage(): { covers: string[]; leavesOut: string[]; cabinet: boolean } {
  const here = new Set((database()?.prepare("SELECT DISTINCT source FROM role").all() ?? []).map((r) => (r as { source: string }).source));
  const whole = (c: (typeof COVERED)[number]) => c.sources.every((s) => here.has(s));
  return {
    covers: COVERED.filter(whole).map((c) => c.who),
    leavesOut: [...COVERED.filter((c) => !whole(c)).map((c) => `${c.who} (not all downloaded yet: run npm run data)`), ...NOT_COVERED],
    cabinet: here.has("ab-offices"),
  };
}
