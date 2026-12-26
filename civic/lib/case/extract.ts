import { isDay, isTime } from "./model.ts";

/**
 * Reads a note for the things that join notes together: days, names, phone numbers, plates, file
 * numbers and exact sums. It works by pattern, here in the browser. It never looks anything up, and it
 * only offers: a person decides what each one is.
 */
export type DetailKind = "phone" | "email" | "web" | "plate" | "number" | "money";
export const DETAIL_NAMES: Record<DetailKind, string> = { phone: "phone number", email: "email address", web: "web address", plate: "plate", number: "reference number", money: "exact sum" };
export interface Detail {
  kind: DetailKind;
  /** The same thing written two ways has one key. */
  key: string;
  shown: string;
}

const PHONE = /(?<![\w-])(?:\+?1[\s.-]?)?(?:\((\d{3})\)|(\d{3}))[\s.-]?(\d{3})[\s.-]?(\d{4})(?![\w-])/g;
const EMAIL = /[\p{L}0-9._%+-]+@[\p{L}0-9-]+(?:\.[\p{L}0-9-]+)+/giu;
const WEB = /\b(?:https?:\/\/|www\.)[^\s<>"')\]]+/gi;
/** Three capitals and three or four numbers, the way Alberta's plates run, but not a year after a space. Taken as a plate only when the sentence is about a vehicle. */
const PLATE = /(?<![A-Za-z0-9])([A-Z]{3})(?! (?:19|20)\d\d)[ -]?(\d{3,4})(?![A-Za-z0-9])/g;
const VEHICLE = /\b(?:plates?|licen[cs]e|car|truck|van|suv|vehicle|pickup|trailer|sedan)\b/i;
/** A contract, file or case number: letters or dashes with numbers, six characters or more. */
const NUMBER = /(?<![\w/.-])(?=[A-Z0-9/-]*\d[A-Z0-9/-]*\d)(?=[A-Z0-9/-]*[A-Z/-])[A-Z0-9]+(?:[/-][A-Z0-9]+)*(?![\w/-])/g;
const MONEY = /\$\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d\d))?(?!\d)(?!\s?(?:million|billion|m\b|b\b|k\b))/gi;

export function details(text: string): Detail[] {
  const found = new Map<string, Detail>();
  const add = (kind: DetailKind, key: string, shown: string) => found.has(`${kind}:${key}`) || found.set(`${kind}:${key}`, { kind, key: `${kind}:${key}`, shown: shown.trim() });
  // Each is cut out once read, so the numbers inside an address or a phone number aren't read again as something else.
  let rest = text;
  const take = (pattern: RegExp, each: (m: RegExpMatchArray) => boolean | void) => {
    rest = rest.replace(pattern, (...m) => (each(m as unknown as RegExpMatchArray) === false ? m[0] : " ".repeat(String(m[0]).length)));
  };
  take(EMAIL, (m) => void add("email", m[0].toLowerCase(), m[0]));
  take(WEB, (m) => {
    const shown = m[0].replace(/[.,;:!?]+$/, "");
    add("web", shown.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[/#?]+$/, ""), shown);
  });
  take(PHONE, (m) => void add("phone", `${m[1] ?? m[2]}${m[3]}${m[4]}`, m[0]));
  take(MONEY, (m) => {
    const whole = m[1].replace(/,/g, "");
    // $50,000 turns up everywhere. $49,875 doesn't.
    if (Number(whole) >= 1000 && (!/000$/.test(whole) || (m[2] && m[2] !== "00"))) add("money", `${whole}${m[2] && m[2] !== "00" ? `.${m[2]}` : ""}`, m[0]);
  });
  // A day is read by days(), and mustn't pass for a file number.
  rest = rest.replace(/\b\d{4}-\d\d-\d\d\b/g, "          ");
  rest = rest
    .split(/(?<=[.!?\n])/)
    .map((sentence) => (VEHICLE.test(sentence) ? sentence.replace(PLATE, (all, letters: string, digits: string) => (add("plate", `${letters}${digits}`.toUpperCase(), all), " ".repeat(all.length))) : sentence))
    .join("");
  take(NUMBER, (m) => {
    if (m[0].length < 6 || /^\d{4}[/-]\d{2,4}$/.test(m[0]) || /^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/.test(m[0])) return false; // "2024-25" is a year
    add("number", m[0].replace(/[^A-Z0-9]/g, ""), m[0]);
  });
  return [...found.values()];
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH = "(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)\\.?";
const TIME = /^[\s,]*(?:at\s+|around\s+|about\s+)*(\d{1,2})(?::(\d\d))?\s*(a\.?m\.?|p\.?m\.?)?(?![\d/-])/i;

export interface DayFound {
  day: string;
  time: string;
  shown: string;
}

/** Days written in full, with a time when one follows. A day with no year isn't guessed at. */
export function days(text: string): DayFound[] {
  const found = new Map<string, DayFound & { at: number }>();
  const add = (year: string, month: number, day: string, at: number, length: number) => {
    const iso = `${year}-${String(month).padStart(2, "0")}-${day.padStart(2, "0")}`;
    if (!isDay(iso)) return;
    const after = TIME.exec(text.slice(at + length));
    let time = "";
    if (after && (after[2] || after[3])) {
      const half = after[3]?.toLowerCase()[0];
      const hour = (Number(after[1]) % (half ? 12 : 24)) + (half === "p" ? 12 : 0);
      const clock = `${String(hour).padStart(2, "0")}:${after[2] ?? "00"}`;
      if (isTime(clock) && (!half || Number(after[1]) <= 12)) time = clock;
    }
    const key = `${iso} ${time}`;
    if (!found.has(key)) found.set(key, { day: iso, time, shown: text.slice(at, at + length), at });
  };
  const month = (name: string) => MONTHS.findIndex((m) => m.startsWith(name.toLowerCase().slice(0, 3))) + 1;
  for (const m of text.matchAll(/(?<![\d-])(\d{4})-(\d\d)-(\d\d)(?![\d-])/g)) add(m[1], Number(m[2]), m[3], m.index, m[0].length);
  for (const m of text.matchAll(new RegExp(`\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, "gi"))) add(m[3], month(m[1]), m[2], m.index, m[0].length);
  for (const m of text.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH},?\\s+(\\d{4})\\b`, "gi"))) add(m[3], month(m[2]), m[1], m.index, m[0].length);
  return [...found.values()].sort((a, b) => a.at - b.at).map(({ at: _, ...d }) => d);
}

export interface NameFound {
  name: string;
  kind: "person" | "organisation" | "place";
}

const ORGANISATION = /\b(?:(?:City|Town|Village|University) of|Ltd|Limited|Inc|Incorporated|Corp|Corporation|Company|Co|LLP|LP|ULC|Society|Association|Foundation|Institute|University|College|School|Church|Ministry|Department|Council|Commission|Board|Bank|Group|Holdings|Services|Solutions|Consulting|Construction|Contracting|Agency|Authority|Hospital|Union|Club|Trust|Partners|Industries|Enterprises)\b/;
const PLACE = /\b(?:Street|St|Avenue|Ave|Road|Rd|Drive|Highway|Hwy|Park|Hotel|Motel|Airport|Bridge|Mall|Centre|Center|Building|Tower|Lake|River|County|Station|Arena|Plaza|Square)\b/;
/** Words that start a sentence with a capital and aren't part of a name. */
const NOT_NAMES = new Set("A An And At After Before But By Call Called For From Had Has He Her His How I If In Is It Its Later Met My No Not On One Or Our Saw She So Spoke That The Their Then There They This To Today Told Tomorrow Two Was We Were What When Where Which While Who Why With Yesterday You Your January February March April May June July August September October November December Jan Feb Mar Apr Jun Jul Aug Sep Sept Oct Nov Dec Monday Tuesday Wednesday Thursday Friday Saturday Sunday Mr Mrs Ms Miss Dr Mx Constable Officer".split(" "));

/** Names of two words or more. One capital word alone is too often just the start of a sentence. */
export function names(text: string): NameFound[] {
  const found = new Map<string, NameFound>();
  // A full stop ends a name, unless it belongs to an initial or a short form.
  const WORD = "(?:(?:Ltd|Inc|Corp|Co|St|Mr|Mrs|Ms|Dr|\\p{Lu})\\.|\\p{Lu}[\\p{L}\\p{M}'’-]*)";
  for (const [run] of text.matchAll(new RegExp(`(?<![\\p{L}\\d])${WORD}(?:[ ](?:(?:of|and|the|&|de|du|la)[ ]){0,2}${WORD}){1,7}`, "gu"))) {
    let words = run.split(" ");
    while (words.length > 0 && NOT_NAMES.has(words[0].replace(/\.$/, ""))) words = words.slice(1);
    while (words.length > 0 && (NOT_NAMES.has(words.at(-1)!.replace(/\.$/, "")) || /^(?:of|and|the|&|de|du|la)$/.test(words.at(-1)!))) words = words.slice(0, -1);
    if (words.filter((w) => /^\p{Lu}/u.test(w)).length < 2) continue;
    const name = words.join(" ").replace(/(?<!\b(?:Ltd|Inc|Corp|Co|St|\p{Lu}))\.$/u, "").replace(/['’]s$/, "");
    const kind = ORGANISATION.test(name) ? "organisation" : PLACE.test(name) ? "place" : "person";
    if (kind === "person" && words.length > 4) continue;
    found.set(name.toLowerCase(), { name, kind });
  }
  return [...found.values()].slice(0, 30);
}
