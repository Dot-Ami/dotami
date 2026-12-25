import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { DB_FILE } from "../money/db.ts";
import { nameWords, type Role } from "./rules.ts";

/**
 * People who must not be shown, by the record code on their entry, in a file git ignores. It is read
 * on every call, so hiding someone works at once. A code is found wherever it sits in a line, and in
 * the text format Windows PowerShell writes, because a line quietly skipped leaves someone at risk on
 * the screen.
 */
const FILE = path.join(path.dirname(DB_FILE), "hidden-people.txt");
const CODE = /[a-z0-9-]+:[a-z0-9-]+/g;

function lines(file: string): string[] {
  if (!existsSync(file)) return [];
  const bytes = readFileSync(file);
  const text = bytes[0] === 0xff && bytes[1] === 0xfe ? bytes.toString("utf16le") : bytes.toString("utf8");
  return text.toLowerCase().split(/\r?\n/).filter((line) => /[a-z0-9]/.test(line) && !line.trim().startsWith("#"));
}

export const hiddenPeople = (file = FILE): Set<string> => new Set(lines(file).flatMap((line) => line.match(CODE) ?? []));

/** Lines that hide nobody: ones with no code in them, and codes that aren't in the list. */
export function hidesNobody(isListed: (code: string) => boolean, file = FILE): number {
  return lines(file).filter((line) => !(line.match(CODE) ?? []).some(isListed)).length;
}

const check = (surname: string[], given: string) => createHash("sha256").update(`${surname.join(" ")}|${given}`).digest("hex");
/** What the build keeps of a hidden person's name: enough to know it again in an address, and not the name. */
export const nameChecks = (role: Pick<Role, "given" | "surname">): string[] => nameWords(role.given).filter((g) => g.length > 1).map((g) => check(nameWords(role.surname), g));
/** Do these words hold a name the build kept only checks of? */
export function holdsHiddenName(words: string[], checks: Set<string>): boolean {
  return checks.size > 0 && words.some((_, at) => [1, 2, 3].some((long) => words.some((given, i) => given.length > 1 && (i < at || i >= at + long) && checks.has(check(words.slice(at, at + long), given)))));
}

const plain = (text: string | null) => nameWords(text ?? "").join(" ");
/** Is this row of the MLA contact list a person from the office list? It has no record codes, so the surname decides, with the given name or the riding. */
export function sameMember(role: Pick<Role, "given" | "surname" | "place">, mla: { name: string; riding: string }): boolean {
  const words = nameWords(mla.name);
  const surname = nameWords(role.surname);
  return surname.length > 0 && surname.every((w) => words.includes(w)) && (nameWords(role.given).some((w) => words.includes(w)) || plain(role.place).includes(plain(mla.riding)));
}
