/**
 * The rules for showing a person because of a public office they hold or held. Every screen, API
 * answer and MCP tool goes through lib/roles/queries.ts, which keeps to these:
 *
 *  - Only people an official list names as holding office. Never donors, grant recipients, staff,
 *    candidates who lost, or anyone's family, and never an address, phone number, photo or birth date.
 *  - A name is compared with that list and nothing else. It isn't saved or sent anywhere, and "not
 *    found" is one fixed sentence that says nothing more about the person.
 *  - Two sources are never joined on a name: they may be two people.
 *  - Nothing here sits beside a pattern or a question. Those are about departments and suppliers.
 */

/** A day, a month or a year, as exact as the source gives it: "2019-05-21", "2024-10" or "2015". Never filled in. */
export type PartDate = string;

export type RoleKind = "cabinet" | "assembly" | "opposition" | "parliament" | "council" | "trustee";

export interface Role {
  /** One source's own person, such as "ab-offices:0757". Never shared between sources. */
  person: string;
  source: string;
  /** Given name and surname as the source prints them, without titles. */
  given: string;
  surname: string;
  office: string;
  body: string;
  /** Riding or ward, when the source gives one. */
  place: string | null;
  kind: RoleKind;
  start: PartDate | null;
  /** What `start` is. An election day isn't the day someone took office. */
  startIs: "started" | "elected" | null;
  end: PartDate | null;
  /** "listed": the source says who holds the office and gives no end date. */
  endIs: "ended" | "current" | "listed";
  url: string;
}

/** The money records start in April 2014, so that is how far back "who was responsible?" needs to reach. */
export const MONEY_STARTS: PartDate = "2014-04-01";
/** A list that gives no dates stops counting this long after we read it. */
const LIST_LASTS_YEARS = 5;

/** The earliest and the latest day a date can mean. */
export const firstDay = (date: PartDate) => (date + "-01-01".slice(date.length - 4)).slice(0, 10);
export function lastDay(date: PartDate): string {
  if (date.length === 4) return `${date}-12-31`;
  if (date.length > 7) return date;
  const [year, month] = date.split("-").map(Number);
  return `${date}-${new Date(Date.UTC(year, month, 0)).getUTCDate()}`;
}

/** May this role be shown? `readOn` is the day its source was downloaded. */
export function mayShow(role: Pick<Role, "end" | "endIs">, readOn: string, today: string): boolean {
  if (role.endIs === "ended") return role.end !== null && lastDay(role.end) >= MONEY_STARTS;
  const until = `${Number(readOn.slice(0, 4)) + LIST_LASTS_YEARS}${readOn.slice(4)}`;
  return today <= until;
}

/** Was the role held on this day? "maybe" when the record is only exact to the month or the year. */
export function heldOn(role: Pick<Role, "start" | "end" | "endIs">, day: string, readOn: string): "yes" | "maybe" | "no" {
  if (!role.start) return "no";
  if (day < firstDay(role.start)) return "no";
  if (role.endIs === "ended" ? day > lastDay(role.end!) : day > readOn) return "no";
  return day >= lastDay(role.start) && (role.endIs !== "ended" || day <= firstDay(role.end!)) ? "yes" : "maybe";
}

export const nameWords = (text: string): string[] =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f'’`".]/g, "")
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);

const SURNAME_LINKS = new Set(["de", "la", "le", "du", "van", "von", "der", "den", "di", "da", "st", "al", "el"]);

/**
 * Does what was typed name this person? The whole surname (or, for a double one, either part) must be
 * there, and at least one more word that starts a given name, or that a given name starts ("Rob" and
 * "Robert"). A surname alone doesn't match, so the list can't be read out one surname at a time.
 */
export function namesPerson(typed: string[], person: Pick<Role, "given" | "surname">): boolean {
  const given = nameWords(person.given);
  const surname = nameWords(person.surname);
  const surnames = [surname, ...(surname.length > 1 ? surname.filter((w) => w.length > 2 && !SURNAME_LINKS.has(w)).map((w) => [w]) : [])];
  return surnames.some((parts) => {
    const rest = [...typed];
    for (const part of parts) {
      const at = rest.indexOf(part);
      if (at < 0) return false;
      rest.splice(at, 1);
    }
    const others = rest.filter((w) => !surname.includes(w));
    return others.length > 0 && others.every((w) => given.some((g) => g.startsWith(w) || (g.length > 1 && w.startsWith(g))));
  });
}

export const NEED_BOTH_NAMES = "Type a first name (or its first letter) and a last name.";
export const NO_ROLE = "No public office in our records.";
export const SAME_NAME = "Records from different sources that share a name may be about different people. Check each source.";
export const HOLDING_OFFICE = "Holding an office is not a sign of anything wrong.";

/** What a search can't find, said every time, so "none" never reads as "never held office". */
/** Said above ministers whose title only resembles the department's. */
export const SIMILAR_TITLE = "No cabinet post had exactly that title that day, perhaps because the department was renamed. These share a word with it. The work may have been under one of them or none, so check before you name anyone.";
export const NO_MINISTER = "No cabinet post on record that day has a title like that. Departments change names, so try a related one.";

export const COVERED: { who: string; sources: string[] }[] = [
  { who: "Alberta MLAs, ministers and Assembly officers who held the role at any time since April 2014", sources: ["ab-offices"] },
  { who: "Alberta’s current federal MPs", sources: ["represent-house-of-commons"] },
  {
    who: "current mayors and councillors of Calgary, Edmonton, Grande Prairie (the city and the county), Lethbridge, Strathcona County and Wood Buffalo",
    sources: ["calgary-city", "edmonton-city", "grande-prairie-city", "county-of-grande-prairie-no-1", "lethbridge-city", "strathcona-county", "wood-buffalo-municipal"].map((c) => `represent-${c}-council`),
  },
  { who: "school trustees elected in October 2025", sources: ["ab-trustees-2025"] },
];
export const NOT_COVERED = [
  "senators, past MPs and federal ministers",
  "every other town, village and county",
  "past councillors and trustees, and trustees who were appointed",
  "people appointed to agencies, boards and commissions",
  "deputy ministers and other senior staff",
  "lobbyists",
];
