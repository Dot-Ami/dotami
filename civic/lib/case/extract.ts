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

/** A name with its accents, case and marks taken off, to compare by. */
export const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/['’`]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const BREAK = /(?<!(?<![\p{L}\p{N}])(?:St|Ltd|Inc|Corp|Co|Mr|Mrs|Ms|Dr|\p{Lu}))\.(?=\s|$)|[,;:!?()\n]/gu;
/** Words to look for a name in. A comma or the end of a sentence still stands, so “…said Barnaby. Nonesuch Bakery…” holds no Barnaby Nonesuch. */
export const phrases = (s: string) => ` ${s.split(BREAK).map(plain).filter(Boolean).join(" | ")} `;

const PHONE = /(?<![\w-])(?:\+?1[\s.-]?)?(?:\((\d{3})\)|(\d{3}))[\s.-]?(\d{3})[\s.-]?(\d{4})(?![\w-])/g;
const EMAIL = /[\p{L}0-9._%+-]+@[\p{L}0-9-]+(?:\.[\p{L}0-9-]+)+/giu;
const WEB = /\b(?:https?:\/\/|www\.)[^\s<>"')\]]+/gi;
/** Three capitals and three or four numbers, the way Alberta's plates run, but not a year after a space. */
const PLATE = /(?<![A-Za-z0-9])([A-Z]{3})(?! (?:19|20)\d\d)([ -]?)(\d{3,4})(?![A-Za-z0-9])/g;
/** With a space it could be a model or a road, so it's a plate only when the sentence says so. */
const SAYS_PLATE = /\b(?:plates?|licen[cs]e)\b/i;
const VEHICLE = /\b(?:car|truck|van|suv|vehicle|pickup|trailer|sedan)\b/i;
/** Makes, models, roads and forms written the same way. A RAM 1500 is on every street. */
const NOT_PLATES = new Set("RAM GMC BMW KIA AMC MAN JCB CAT GLA GLB GLC GLE GLS CLA CLS CLK SLK AMG SRT MKZ MKX MKC HWY TWP RGE SEC AVE STE APT RTE BOX BAY LOT PMB TAX GST PST TPS SIN QTY INV REF TEL EXT FAX PSI KPA RPM LBS".split(" "));
/** A contract, file or case number: letters or dashes with numbers, six characters or more. */
const NUMBER = /(?<![\w/.-])(?=[A-Z0-9/-]*\d[A-Z0-9/-]*\d)(?=[A-Z0-9/-]*[A-Z/-])[A-Z0-9]+(?:[/-][A-Z0-9]+)*(?![\w/-])/g;
/** The word just before one that says it is a number for something. Without it, short codes and plain numbers are left alone: they are forms, models, bylaws and street addresses. */
const LABEL = /\b(?:file|case|invoice|inv|permit|licen[cs]e|contract|claim|reference|ref|order|docket|receipt|cheque|number|no)\b\.?[\s:#]*(?:(?:number|no)\b\.?[\s:#]*)?$|#\s*$/i;
const MONTH_CODE = /(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)/;
const isDate = (s: string) => /^(?:\d{1,4}[/-]\d{1,2}[/-]\d{1,4}|\d{4}[/-]\d{2,4})$/.test(s) || new RegExp(`^\\d{1,4}[/-]${MONTH_CODE.source}[A-Z]*[/-]\\d{1,4}$`).test(s);
const POSTAL = /^[A-Z]\d[A-Z]-?\d[A-Z]\d$/;
const MONEY = /\$\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d\d))?(?!\d)(?!\s?(?:million|billion|m\b|b\b|k\b))/gi;

export const details = (text: string): Detail[] => read(text).found;

/** The details, and the text with them blanked out, so a plate isn't read again as part of a name. */
function read(text: string): { found: Detail[]; rest: string } {
  const found = new Map<string, Detail>();
  const add = (kind: DetailKind, key: string, shown: string) => found.has(`${kind}:${key}`) || found.set(`${kind}:${key}`, { kind, key: `${kind}:${key}`, shown: shown.trim() });
  // Each is cut out once read, so the numbers inside an address or a phone number aren't read again as something else.
  let rest = text;
  const take = (pattern: RegExp, each: (m: RegExpMatchArray, before: string) => boolean | void) => {
    rest = rest.replace(pattern, (...m) => (each(m as unknown as RegExpMatchArray, m.at(-1).slice(Math.max(0, m.at(-2) - 30), m.at(-2))) === false ? m[0] : " ".repeat(String(m[0]).length)));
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
    .map((sentence) => {
      const says = SAYS_PLATE.test(sentence);
      if (!says && !VEHICLE.test(sentence)) return sentence;
      return sentence.replace(PLATE, (all, letters: string, between: string, digits: string) => {
        if (NOT_PLATES.has(letters) || (between === " " && !says)) return all;
        add("plate", `${letters}${digits}`, all);
        return " ".repeat(all.length);
      });
    })
    .join("");
  take(NUMBER, (m, before) => {
    const numbers = m[0].replace(/\D/g, "").length;
    if (m[0].length < 6 || isDate(m[0]) || POSTAL.test(m[0])) return false; // "2024-25" is a year
    if (!LABEL.test(before) && (numbers < 5 || !/[A-Z]/.test(m[0]))) return false;
    add("number", m[0].replace(/[^A-Z0-9]/g, ""), m[0]);
  });
  return { found: [...found.values()], rest };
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
  /** Empty when the words could be a person's or a body's: “Jordan Bank” is either. */
  kind: "person" | "organisation" | "place" | "";
}

/** Words nobody has for a surname. */
const ORGANISATION = /\b(?:(?:City|Town|Village|University) of|Ltd|Limited|Inc|Incorporated|Corp|Corporation|Company|Co|LLP|LP|ULC|Society|Association|Foundation|Institute|University|College|Ministry|Department|Council|Commission|Holdings|Services|Solutions|Consulting|Construction|Contracting|Agency|Authority|Hospital|Partners|Industries|Enterprises|Police|Government|Court|Health)\b/;
const PLACE = /\b(?:Street|Avenue|Ave|Road|Rd|Drive|Highway|Hwy|Hotel|Motel|Airport|Mall|Centre|Center|Building|Tower|County|Station|Arena|Plaza|Square)\b|\bSt\.?$/;
/** Words that are surnames too, so two words with one of these say nothing sure. */
const EITHER = /\b(?:Church|Bank|School|Board|Group|Union|Club|Trust|Park|Bridge|Lake|River|Hall)\b/;
/** Two-word towns and a few names everybody knows, which would pass for a person's. */
const TOWNS = new Set("red deer|fort mcmurray|medicine hat|grande prairie|spruce grove|sherwood park|fort saskatchewan|st albert|high river|high level|high prairie|slave lake|cold lake|peace river|drayton valley|stony plain|swan hills|pincher creek|crowsnest pass|turner valley|black diamond|diamond valley|fox creek|fort macleod|bow island|three hills|two hills|elk point|smoky lake|wood buffalo|lake louise|lac la biche|rocky mountain house|british columbia|new brunswick|nova scotia|prince edward island".split("|"));
const BODIES = new Set("royal canadian mounted police|tim hortons|canadian tire|home depot|service canada|service alberta|legal aid|crime stoppers|shoppers drug mart|canada post|canada revenue agency".split("|"));
const isShort = (w: string) => /^(?:\p{Lu}\.)+$|^\p{Lu}{1,2}$/u.test(w);

/** True only when the name says so itself: “Pretend Haulage Ltd.” */
export const isPlainlyOrganisation = (name: string) => ORGANISATION.test(name) || BODIES.has(plain(name));
function kindOf(name: string, words: string[]): NameFound["kind"] {
  const key = plain(name);
  if (TOWNS.has(key)) return "place";
  if (isPlainlyOrganisation(name)) return "organisation";
  if (PLACE.test(name)) return "place";
  return EITHER.test(name) && !words.some(isShort) ? "" : "person";
}
/** Words that start a sentence with a capital and aren't part of a name. */
const NOT_NAMES = new Set("A An And At After Before But By Call Called For From Had Has He Her His How I If In Is It Its Later Met My No Not On One Or Our Saw She So Spoke That The Their Then There They This To Today Told Tomorrow Two Was We Were What When Where Which While Who Why With Yesterday You Your January February March April May June July August September October November December Jan Feb Mar Apr Jun Jul Aug Sep Sept Oct Nov Dec Monday Tuesday Wednesday Thursday Friday Saturday Sunday Mr Mrs Ms Miss Dr Mx Constable Officer Sergeant Plate Plates Invoice Truck Van Car Trailer File Case Contract Permit Receipt Note Photo Video Unit Room Suite Box Lot Bay Phone Email Witness Driver Owner Manager Neighbour Neighbor Also Both Either Maybe Someone Nobody Everyone".split(" "));

/** Names of two words or more. One capital word alone is too often just the start of a sentence. */
export function names(text: string): NameFound[] {
  const found = new Map<string, NameFound>();
  // A full stop ends a name, unless it belongs to an initial or a short form. A word with a number stuck to it is a code, not a name.
  const WORD = "(?:(?:Ltd|Inc|Corp|Co|St|Mr|Mrs|Ms|Dr|\\p{Lu}(?:\\.\\p{Lu})*)\\.|\\p{Lu}[\\p{L}\\p{M}'’-]*(?![\\p{L}\\p{M}\\d'’-])(?<!-))";
  const runs = [...read(text).rest.matchAll(new RegExp(`(?<![\\p{L}\\d])${WORD}(?:[ ](?:(?:of|and|the|&|de|du|la)[ ]){0,2}${WORD}){1,7}`, "gu"))].map(([run]) => run);
  // “Zephyrine Church and Barnaby Quillfeather” is two people. “Pretend Roofing and Siding Ltd” is one firm, and so is “Society of Arts and Imaginary Crafts”.
  const split = (run: string) => {
    const parts = run.split(/ (?:and|&) /);
    return / of /.test(run) || parts.some((part) => part.split(" ").length < 2 || (part.split(" ").length === 2 && /\b(?:Ltd|Limited|Inc|Corp|Co|LLP|LP|ULC)\b/.test(part))) ? [run] : parts;
  };
  const isStart = (w: string) => NOT_NAMES.has(/^\p{Lu}\.$/u.test(w) ? w : w.replace(/\.$/, "")); // “A.” is an initial, “A” isn't.
  for (const run of runs.flatMap(split)) {
    let words = run.split(" ");
    while (words.length > 0 && isStart(words[0])) words = words.slice(1);
    while (words.length > 0 && (isStart(words.at(-1)!) || /^(?:of|and|the|&|de|du|la)$/.test(words.at(-1)!))) words = words.slice(0, -1);
    if (words.filter((w) => /^\p{Lu}/u.test(w)).length < 2) continue;
    const name = words.join(" ").replace(/(?<!\b(?:Ltd|Inc|Corp|Co|St|\p{Lu}))\.$/u, "").replace(/['’]s$/, "");
    const kind = kindOf(name, words);
    if (kind === "person" && words.length > 4) continue;
    // A word all in capitals beside one that isn't is short for something: a make of truck, an office.
    const loud = words.filter((w) => /^\p{Lu}{3,}$/u.test(w)).length;
    if (kind === "person" && loud > 0 && loud < words.length) continue;
    // Written once with its full stop and once without, it is still one name. The fuller spelling is kept.
    const key = plain(name);
    if ((found.get(key)?.name.length ?? 0) < name.length) found.set(key, { name, kind });
  }
  return [...found.values()].slice(0, 30);
}
