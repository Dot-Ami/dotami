import { listKey, sameListName } from "../further/lists.ts";
import { bracketPlace, branchesApart } from "./match.ts";
import { nameParts } from "./names.ts";

/**
 * Alberta's list of non-profits: who is registered, as what, and whether they still are. It holds no
 * money and no company number, so a line is put beside an organisation in our records only by its
 * exact name. The list says how things stand today, not how they stood when a payment was made.
 */
export interface Nonprofit {
  kind: string;
  name: string;
  status: string;
  /** The day it was registered, YYYY-MM-DD. */
  registered: string | null;
  city: string | null;
}

/** What each status means, shortened from the province's own definitions (a second file on the same page), read 2026-12-25. */
const STATUS: Record<string, { says: string; stands: boolean }> = {
  Active: { says: "Active", stands: true },
  "Active, Limited Time, Court Order": { says: "Active for a limited time, by court order", stands: true },
  "Temporary Restore": { says: "Active for a limited time, by court order", stands: true },
  Liquid: { says: "Winding up: selling what it owns to pay its debts", stands: true },
  Start: { says: "Hasn’t filed its yearly papers for at least a year, so the province has started to close it", stands: true },
  "Pending Revival/Restoration": { says: "Closed, and asking to be brought back", stands: false },
  Struck: { says: "Closed by the province for not filing its yearly papers", stands: false },
  Dissolved: { says: "Closed by its own choice", stands: false },
  Cancelled: { says: "No longer registered in Alberta. It may still exist elsewhere", stands: false },
  Amalgamated: { says: "Joined with another body, under a new registration", stands: false },
  "Con Out": { says: "Moved to another place’s register", stands: false },
  Inactive: { says: "Not active", stands: false },
};
/** A status in plain words. `stands`: it still exists or is still registered here, as far as the list says. */
export const nonprofitStatus = (status: string): { says: string; stands: boolean | null } => STATUS[status] ?? { says: status, stands: null };

const COLUMNS = ["Legal Entity Type Description", "Legal Entity Name", "Status", "Registration Date", "City"];

/** The list as published. Postal codes are left behind: a small society's can be somebody's home. Lines registered by mistake ("Deleted") are too. */
export function readNonprofits(rows: string[][]): Nonprofit[] {
  const heading = rows.findIndex((r) => r.some((cell) => cell.trim() === COLUMNS[1]));
  const at = COLUMNS.map((name) => rows[heading]?.findIndex((cell) => cell.trim() === name) ?? -1);
  if (at.includes(-1)) throw new Error("ab-nonprofits: the columns have changed");
  return rows.slice(heading + 1).flatMap((row) => {
    const [kind, name, status, date, city] = at.map((i) => (row[i] ?? "").replace(/\s+/g, " ").trim());
    if (!name || status === "Deleted") return [];
    const day = /^(\d{4})\/(\d\d)\/(\d\d)$/.exec(date);
    return [{ kind, name, status, registered: day ? day.slice(1).join("-") : null, city: /[a-z]/i.test(city) && !/^n\/?a$/i.test(city) ? city : null }];
  });
}

/** Provinces other than Alberta, and the words a part of a larger body has in its bracket. */
const ELSEWHERE = /\b(?:british columbia|b\.?c\.?|saskatchewan|manitoba|ontario|qu[eé]bec|nova scotia|new brunswick|newfoundland|prince edward island|yukon|nunavut|northwest territories)\b|\b(?:branch|chapter|region)\b/i;
const PROVINCE_CODE = /\((?:NF|NFLD|NL|NS|NB|PEI|PE|QC|PQ|ON|ONT|MB|SK|SASK|BC|YT|NT|NWT|NU)\)/i;
/** What a name ends with in brackets, in capitals. "" when nothing. */
const endNote = (raw: string) => /\(([^()]+)\)[\s.]*$/.exec(raw)?.[1].trim().toUpperCase() ?? "";
/** Does the register's bracket name a part of a body, "(Lethbridge Region)", where our records say nothing about one? */
function isBranch(ours: string, theirs: string): boolean {
  // "Pretend Care Society (NF) Inc." is another province's, wherever the bracket stands.
  if (PROVINCE_CODE.test(theirs) && !PROVINCE_CODE.test(ours)) return true;
  if (endNote(ours) === endNote(theirs)) return false;
  // And "Pretend Care Society (Calgary Region)" in our records isn't the whole society.
  if (endNote(theirs) === "" && /\b(?:branch|chapter|region)\b/i.test(endNote(ours))) return true;
  // "Kids Foundation (Calgary)" is one part, and "(Canada)" the national body or "(Ottawa)" another part. A year only says when it was registered again.
  if (bracketPlace(ours) && endNote(theirs) !== "" && !/^\d{4}$/.test(endNote(theirs))) return true;
  return !bracketPlace(ours) && (bracketPlace(theirs) !== null || ELSEWHERE.test(endNote(theirs)));
}

/**
 * Is a line on a register about the organisation we know by this name? The names must be the same
 * once capitals, marks and "Society"/"Soc." are evened out. A legal ending must agree too: "Pretend
 * Care Ltd." and a society called "Pretend Care" are two bodies. School boards are left out, because
 * their names are cut down to the place, and a parents' society would match its board.
 */
export function sameBody(ours: string, theirs: string): boolean {
  const [a, b] = [nameParts(ours), nameParts(theirs)];
  if (a.board || b.board || a.key !== b.key || branchesApart(ours, theirs) || isBranch(ours, theirs)) return false;
  return a.legal.length === 0 || a.legal.some((form) => b.legal.includes(form));
}

const words = (text: string) => text.toUpperCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** "(CADTH)" only repeats the first letters of the name it follows. */
function isInitials(note: string, name: string): boolean {
  let at = 0;
  const first = words(name).map((w) => w[0]);
  return /^\p{L}{2,}$/u.test(note) && [...note].every((l) => (at = first.indexOf(l, at) + 1) > 0);
}

/** A name, and the same without its apostrophes: "Pretend's" is also typed "Pretends", and "Tsuut'ina" "Tsuut' Ina". */
const typedWays = (name: string) => [...new Set([name, name.replace(/['’`´]/g, "")])];
/** What a name is first looked up by on the federal register. */
export const companyKeys = (name: string) => [...new Set(typedWays(name).map(listKey))];

/**
 * The same question for the federal register. It holds 1.6 million bodies, so a loose test would find a
 * namesake for almost anything: here every word has to agree, the legal ending too, and a bracket at the
 * end of the register's name may add nothing but its initials, a year, "Canada" or "Alberta".
 */
export function sameCompany(ours: string, theirs: string): boolean {
  const everyWord = typedWays(ours).some((a) => typedWays(theirs).some((b) => sameListName(a, b) === "same"));
  if (!everyWord || nameParts(ours).board || nameParts(theirs).board || branchesApart(ours, theirs) || isBranch(ours, theirs)) return false;
  const note = endNote(theirs);
  return /^(?:\d{4}|CANADA|ALBERTA|)$/.test(note) || words(note).every((w) => words(ours).includes(w)) || isInitials(note, theirs.slice(0, theirs.lastIndexOf("(")));
}
