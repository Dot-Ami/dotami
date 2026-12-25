import type { DataSource } from "../money/sources.ts";
import { LISTED_PEOPLE, fingerprint } from "../money/withheld.ts";

/**
 * Canada's own lists of organisations it has sanctioned or named as terrorist, read from the
 * regulations themselves. The Department of Justice keeps them as open XML files.
 *
 * The same files list people. Those parts are never read into anything: only lists whose heading says
 * "Entities" are taken, and the terrorist list. That one is of groups, except for two people, who are
 * left out (lib/money/withheld.ts). Regulations that mix people and bodies in one list (Zimbabwe) or
 * list only people are left out whole.
 */
const REGULATIONS: [id: string, about: string][] = [
  ["SOR-2002-284", "Listed terrorist entities"],
  ["SOR-2007-285", "Sanctions: Myanmar"],
  ["SOR-2010-165", "Sanctions: Iran"],
  ["SOR-2011-114", "Sanctions: Syria"],
  ["SOR-2014-58", "Sanctions: Russia"],
  ["SOR-2014-60", "Sanctions: Ukraine"],
  ["SOR-2020-214", "Sanctions: Belarus"],
  ["SOR-2021-49", "Sanctions: People's Republic of China"],
  ["SOR-2023-109", "Sanctions: Moldova"],
  ["SOR-2024-17", "Sanctions: Hamas attacks"],
  ["SOR-2024-61", "Sanctions: Sudan"],
  ["SOR-2024-91", "Sanctions: extremist settler violence"],
];
const TERRORIST = "SOR-2002-284";

export const LIST_SOURCES: DataSource[] = REGULATIONS.map(([id, about]) => ({
  id: `ca-listed-${id}`,
  title: about,
  publisher: "Department of Justice Canada",
  page: `https://laws-lois.justice.gc.ca/eng/regulations/${id}/`,
  url: `https://raw.githubusercontent.com/justicecanada/laws-lois-xml/main/eng/regulations/${id}.xml`,
  file: `ca-listed-${id}.xml`,
  licence: "Open Government Licence – Canada",
  licenceUrl: "https://open.canada.ca/en/open-government-licence-canada",
  covers: "The organisations named in the regulation, with the other names it gives them.",
  leavesOut: "People, whom we don't read in. The list gives no address or company number, so a name alone can't show it is the same body. The copy can run a few weeks behind.",
  wait: 1,
}));

export interface Listed {
  name: string;
  others: OtherName[];
}
export interface OtherName {
  /** What to look it up by. */
  name: string;
  /** What the regulation prints. The same, unless `name` is a piece of it. */
  printed: string;
  /** A piece of the name the body is listed under, such as "PKK" from "Kurdistan Workers Party (PKK)". */
  own: boolean;
}

const plain = (xml: string) =>
  xml
    .replace(/<Repealed>[\s\S]*?<\/Repealed>/g, "")
    .replace(/<(HistoricalNote|FootnoteRef|Label)\b[\s\S]*?<\/\1>/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&(amp|lt|gt|quot|apos|#(\d+)|#x([\da-f]+));/gi, (_, name: string, dec?: string, hex?: string) => (dec || hex ? String.fromCodePoint(parseInt((dec ?? hex)!, dec ? 10 : 16)) : { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[name.toLowerCase()]!))
    .replace(/\s+/g, " ")
    .trim();

/** Legal endings, and the same ones as Russian writes them, so "Limited" and "Ltd." are one. */
const ENDINGS = new Map(
  Object.entries({ LTD: "LIMITED LTEE LIMITEE", INC: "INCORPORATED", CORP: "CORPORATION", CO: "COMPANY", LLC: "OOO ООО", JSC: "AO АО", PJSC: "PAO ПАО", OJSC: "OAO ОАО", CJSC: "ZAO ЗАО", LLP: "", LP: "", ULC: "", PLC: "", GMBH: "" }).flatMap(([form, same]) => [form, ...same.split(" ")].filter(Boolean).map((w) => [w, form] as const)),
);
/** The words of a name in any alphabet, without marks. "P.J.S.C." is one word, and so is "T.S.S.". */
const wordsOf = (name: string) =>
  name
    .replace(/\s*\([^()]*\)[\s.]*$/, "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/(?<![\p{L}\p{N}])(?:\p{L}\.){2,}(?:\p{L}(?![\p{L}\p{N}]))?/gu, (initials) => `${initials.replace(/\./g, "")} `)
    .replace(/&/g, " AND ")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((w) => ENDINGS.get(w) ?? SPELT.get(w) ?? w);
/** Names whose everyday spelling isn't the regulation's. */
const SPELT = new Map([["QAEDA", "QAIDA"], ["SHABAB", "SHABAAB"]]);
const isEnding = (word: string) => [...ENDINGS.values()].includes(word);

/** What two names on a list are first looked up by: every word but "The" and the legal ending. */
export const listKey = (name: string) => {
  const words = wordsOf(name);
  const telling = words.filter((w, i) => !isEnding(w) && !(i === 0 && w === "THE"));
  return (telling.length ? telling : words).join(" ");
};

/**
 * How alike two names with one key are. "same": every word agrees, the legal ending too. "ending":
 * one leaves its ending off, which people do. Null: two endings that differ are two bodies, and one
 * word with something added, "Base Corp." beside "The Base", says nothing.
 */
export function sameListName(asked: string, listed: string): "same" | "ending" | null {
  const [a, b] = [asked, listed].map((name) => wordsOf(name).filter((w, i, all) => !(i === 0 && w === "THE" && all.length > 2)));
  if (a.join(" ") === b.join(" ")) return "same";
  const [ea, eb] = [a.filter(isEnding), b.filter(isEnding)];
  if (ea.length && eb.length && !ea.some((w) => eb.includes(w))) return null;
  // "Avtotech" for "LLC Avtotech" is a name typed short, and only Russian firms are a "PJSC". "Alliance Corporation" for "Alliance" is another firm.
  return listKey(asked).includes(" ") || a.join(" ") === listKey(asked) || (ea.some((w) => w.endsWith("JSC")) && b[0] !== "THE") ? "ending" : null;
}

/** Can part of "A and B" be a name of its own? Only an acronym, or two words or more with a legal ending or a telling word from the main name. */
function standsAlone(part: string, main: string): boolean {
  if (/^[A-Z][A-Z0-9.&-]{1,9}$/.test(part)) return true;
  const words = wordsOf(part);
  const mains = new Set(wordsOf(main).filter((w) => w.length > 3 && !GENERAL.has(w) && !isEnding(w)));
  return words.length > 1 && (words.some(isEnding) || words.some((w) => mains.has(w)));
}
const GENERAL = new Set("BANK CENTER CENTRE COMMERCIAL COMPANY CORPORATION DESIGN DEVELOPMENT ENGINEERING ENTERPRISE FACTORY FEDERAL GROUP INDUSTRIAL INDUSTRIES INDUSTRY INSTITUTE INSTRUMENTS INTERNATIONAL MECHANICS NATIONAL ORGANIZATION PLANT PRODUCTION RESEARCH RUSSIAN SCIENCE SCIENTIFIC SERVICES STATE SYSTEMS TECHNICAL TECHNOLOGICAL TECHNOLOGIES TECHNOLOGY TRADING UNITED WITH ARMY BRANCH BRIGADE COMBAT GUARDIANS JIHAD".split(" "));

/** Brackets at the end of a name, and what stands before them. One in the middle, "Club (City) Ltd.", is part of the name. */
const AT_THE_END = /^(.*?)((?:\s*\([^()]*\))+)[\s.]*$/;
/** "Hamas (Harakat Example) (“Example Movement”)": the name without its brackets, and what is in each. */
function ownPieces(name: string, oneWord: boolean): string[] {
  const [, before, brackets] = AT_THE_END.exec(name) ?? [];
  if (!before) return [];
  const inside = [...brackets.matchAll(/\(([^()]*)\)/g)].map(([, text]) => text.replace(/^(?:and|or)\s+/, "").replace(/[“”"]/g, "").trim());
  // "(PKK)" is a name, and "(Kolomna)" or "(Belarus)" only says where. One plain word counts only on a list that gives no places.
  return [before.trim(), ...inside.filter((t) => t.length > 2 && !/^P?JSC?$/.test(t) && (oneWord || /\s/.test(t) || /\p{Lu}.*\p{Lu}/u.test(t)))];
}

/** "Bank Example (also known as Example Bank and EB)" as its name and its others. */
export function splitNames(text: string, { oneWord = false } = {}): Listed {
  const name = text.replace(/\s*\((?=[^()]*\b(?:also known|a\.?k\.?a|formerly|known as|including|other names?)\b)[\s\S]*$/i, "").trim();
  const inside = text.slice(name.length).replace(/[()]/g, " ; ").replace(/\b(?:also known(?: among other names)?(?: as)?|a\.?k\.?a\.?|formerly(?: known as)?|known as|including|among other names|other names?)\b:?/gi, ";");
  const parts = inside.split(/\s*[;,]\s*/).map((t) => t.replace(/^(?:and|or)\s+/, "").trim()).filter(Boolean);
  // "A, B and C": the last "and" ends the list, or belongs to a name, as in "Unity and Holy Struggle". Both
  // halves can be looked up, but only where both are plainly names is a half shown as one.
  const last = parts.at(-1) ?? "";
  const halves = last.split(/\s+or\s+/).flatMap((t) => {
    const both = /^(.+)\s+and\s+(.+)$/.exec(t)?.slice(1) ?? []; // at the last "and"
    const sure = both.every((half) => standsAlone(half, name));
    return [{ name: t, printed: t }, ...both.map((half) => ({ name: half, printed: sure ? half : t }))];
  });
  const mains = new Set(wordsOf(name));
  const others = [...parts.map((t) => ({ name: t, printed: t })), ...halves]
    .filter((o) => o.name.length > 2 && /\p{L}{2}/u.test(o.name))
    // One everyday word, or a legal ending left by a comma, is a piece of a name.
    .filter((o) => wordsOf(o.name).length > 1 || !wordsOf(o.name).some((w) => GENERAL.has(w) || isEnding(w)))
    // "… Needy – Canada": one word out of its own name isn't another name for it.
    .filter((o) => /\s/.test(o.name) || !mains.has(wordsOf(o.name)[0]))
    .map((o) => ({ ...o, own: false }));
  const own = ownPieces(name, oneWord).map((piece) => ({ name: piece, printed: name, own: true }));
  // The same name can come up twice: a piece of the listed name counts first, then a name printed whole.
  const once = new Map([...own, ...others].reverse().map((o) => [o.name, o]));
  return { name: name.replace(/[;,]+$/, ""), others: [...once.values()].filter((o) => o.name !== name).reverse() };
}

/** Words that only a group has, on these lists. "Abdullah Example Brigades" is a group's name, whoever it honours. */
const A_GROUP = /\b(?:brigades?|battalions?|army|front|forces?|movement|party|group|network|organi[sz]ation|command|council|committee|foundation|society|association|bank|compan(?:y|ies)|corporation|institute|industries|jihad|martyrs|squadron|unit|cell|province|state|branch|bureau|faction|gang|products)\b/i;
/** The same in the other languages these lists print: "Ansar" is helpers, "Harakat" a movement, "Jund" soldiers. One alone, "Ansar", is also a person's name. */
const A_GROUP_ABROAD = /(?<![\p{L}\p{N}])(?:ansar|ansaru|harakat|harkat|jama|jama['’]?ah?|jama['’]?at|jamiat|jaish|jund|lashkar|nusrat|nusrah|nosrat|saraya|dawla|ahl|shabaab|groupe|rassemblement|soldats|partido|organización)(?![\p{L}\p{N}])/iu;
/** May one of a listed body's other names be shown, or could it be a person's? `person` is the build's own test. */
export const mayShowOther = (other: string, person: (name: string) => boolean): boolean => A_GROUP.test(other) || (wordsOf(other).length > 1 && A_GROUP_ABROAD.test(other)) || wordsOf(other).some(isEnding) || !person(other);

/** The organisations in one regulation. Stops if there are none, since that means the file has changed its shape. */
export function readListed(id: string, xml: string): Listed[] {
  const terrorist = id === TERRORIST;
  const found: Listed[] = [];
  let heading = "";
  // In the order written: a heading holds for every list until the next one.
  for (const [, tag, inside] of xml.matchAll(/<(Heading|ScheduleFormHeading|Item)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
    if (tag !== "Item") heading = plain(inside) || heading;
    if (tag !== "Item" || inside.includes("<Repealed")) continue;
    if (!terrorist && (!/\bentit/i.test(heading) || /\bindividuals?\b|\bpersons?\b|\bforeign national/i.test(heading))) continue;
    const text = plain(inside);
    if (!text) continue;
    const entry = splitNames(text, { oneWord: terrorist });
    if (!LISTED_PEOPLE.has(fingerprint(entry.name))) found.push(entry);
  }
  if (found.length === 0) throw new Error(`${id}: no organisations found, so the file's layout may have changed`);
  return found;
}
