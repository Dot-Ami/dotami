import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { DB_FILE, database } from "../money/db.ts";
import { sourceById } from "../money/sources.ts";
import { COVERED, NEED_BOTH_NAMES, NOT_COVERED, NO_ROLE, firstDay, heldOn, mayShow, nameWords, namesPerson, type Role } from "./rules.ts";

/**
 * The only way to read who holds or held a public office. The page, the API and the MCP server all
 * call these two functions, so the rules in rules.ts hold everywhere. Neither lists everyone.
 */
type Row = Role & { id: number; read_on: string };

/** People who asked not to be shown, by the `person` code on their record: one a line, in a file git ignores. Read on every call, so hiding someone works at once. */
const HIDDEN = path.join(path.dirname(DB_FILE), "hidden-people.txt");
export const hiddenPeople = (file = HIDDEN): Set<string> => new Set(existsSync(file) ? readFileSync(file, "utf8").split(/\r?\n/).map((line) => line.trim()).filter(Boolean) : []);

/** The day this server thinks it is. Tests set CIVIC_TODAY. */
const today = () => process.env.CIVIC_TODAY ?? new Date().toISOString().slice(0, 10);

function roles(where = "1 = 1"): Row[] {
  const db = database();
  if (!db) return [];
  const hidden = hiddenPeople();
  const rows = db.prepare(`SELECT id, person, source, given, surname, office, body, place, kind, start, start_is AS startIs, "end", end_is AS endIs, url, read_on FROM role WHERE ${where}`).all() as unknown as Row[];
  return rows.filter((r) => !hidden.has(r.person) && mayShow(r, r.read_on, today())).map((r) => ({ ...r }));
}

export interface Office {
  office: string;
  body: string;
  place: string | null;
  start: string | null;
  startIs: Role["startIs"];
  end: string | null;
  endIs: Role["endIs"];
  source: { title: string; publisher: string; url: string; readOn: string };
}

const office = (r: Row): Office => {
  const from = sourceById(r.source)!;
  return { office: r.office, body: r.body, place: r.place, start: r.start, startIs: r.startIs, end: r.end, endIs: r.endIs, source: { title: from.title, publisher: from.publisher, url: r.url, readOn: r.read_on } };
};

export interface Holder {
  /** The code that hides this record when it goes in data/hidden-people.txt. */
  code: string;
  name: string;
  offices: Office[];
}
export type RoleAnswer = { found: Holder[]; more: boolean; message: string | null };

const MOST = 10;
const newestFirst = (a: Row, b: Row) => Number(a.endIs === "ended") - Number(b.endIs === "ended") || firstDay(b.start ?? "0000").localeCompare(firstDay(a.start ?? "0000"));

/** Offices on record under a name. Needs a surname and at least the start of a first name. */
export function findOffices(typed: string): RoleAnswer {
  const words = nameWords(typed.slice(0, 100));
  if (words.length < 2) return { found: [], more: false, message: NEED_BOTH_NAMES };
  const people = new Map<string, Row[]>();
  for (const row of roles()) if (namesPerson(words, row)) people.set(row.person, [...(people.get(row.person) ?? []), row]);
  const found = [...people].map(([code, rows]) => ({ code, name: `${rows[0].given} ${rows[0].surname}`, offices: rows.sort(newestFirst).map(office) }));
  return { found: found.slice(0, MOST), more: found.length > MOST, message: found.length ? null : NO_ROLE };
}

const FILLER = new Set(["minister", "ministers", "ministry", "department", "associate", "president", "premier", "of", "and", "the", "for", "a"]);
/** Words that many titles share, so sharing one says nothing about whose work it was. */
const COMMON = new Set(["service", "services", "public", "human", "relations", "affairs", "development", "economic", "general", "corporate", "resource", "resources", "office", "commission", "council", "change", "areas", "northern"]);
/** The words of a title that say what it is about. "Service Alberta" is one name, so it stays one word. */
const titleWords = (text: string) => [...new Set(nameWords(text.replace(/service alberta/gi, "servicealberta").replace(/[’']s\b/g, "")).filter((w) => !FILLER.has(w)))];

export interface Minister extends Office {
  name: string;
  code: string;
  /** "maybe": the record gives only a month or a year, and the day falls inside it. */
  held: "yes" | "maybe";
  /** "similar": no post had the department's own title that day, and this one only shares a word with it. */
  title: "same" | "similar";
}

/**
 * Who held the cabinet post with a department's title on a day. Departments are renamed often. When no
 * post had the title that day, posts that share a telling word come back marked "similar", for a person
 * to check: a loose match shown as an answer would put the wrong name to a decision. Cabinet only.
 */
export function ministerOn(department: string, day: string): Minister[] {
  const wanted = /^premier$/i.test(department.trim()) ? ["executive", "council"] : titleWords(department.slice(0, 200));
  if (wanted.length === 0 || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return [];
  const then = roles("kind = 'cabinet'").flatMap((r) => {
    const held = heldOn(r, day, r.read_on);
    const words = titleWords(r.office);
    const shared = wanted.filter((w) => words.includes(w));
    return held === "no" ? [] : [{ r, held, same: shared.length === wanted.length && words.length === wanted.length, telling: shared.filter((w) => !COMMON.has(w)).length, words: words.length }];
  });
  const same = then.filter((t) => t.same);
  return (same.length ? same : then.filter((t) => t.telling > 0))
    .sort((a, b) => b.telling - a.telling || Number(/^associate/i.test(a.r.office)) - Number(/^associate/i.test(b.r.office)) || a.words - b.words || a.r.start!.localeCompare(b.r.start!))
    .slice(0, MOST)
    .map(({ r, held, same: exact }) => ({ name: `${r.given} ${r.surname}`, code: r.person, held, title: exact ? "same" : "similar", ...office(r) }));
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
