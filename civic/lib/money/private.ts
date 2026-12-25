import { tokens } from "./names.ts";
import { type KindModel, hasLegalForm, namedAfterPerson, saysOrganisation, sidesOf, withoutPerson } from "./recipient-kind.ts";

/**
 * What may be written to the database. Every piece of text from a government file passes through
 * here once, and the check is made on exactly the words that would be stored. An earlier version
 * judged the full line and then stored part of it, so "Jane Smith c/o Pretend LLP" was let through
 * on the strength of "LLP" and stored as "Jane Smith". A review of 2026-12-23 found that and more.
 */

/** Money held for somebody. Whoever is named after these words is a client, a child or an estate, unless it is itself an organisation. */
const FOR_SOMEONE = /\bin trust\b(?:\s+for\b)?|\bi\/?t\/?f\b|\bon behalf of\b|\bo\/b\/o\b|\bestate of\b|\bguardian (?:of|for)\b/i;
/** Titles that go before a person's name, not a business's. */
const TITLE = /^(?:professor|prof|dr|mr|mrs|ms|miss|rev|reverend|elder|judge|justice|sir|dame)\b\.?\s/i;
/**
 * Words one person working alone puts after their name. They say "a business", not "more than one
 * person", so with no legal form they don't outweigh a full personal name beside them.
 */
const SOLE_TRADER = new Set(
  `DAYCARE CHILDCARE DAYHOME OSC NURSERY LEARNING EDUCATION SERVICES SOLUTIONS SYSTEMS TECHNOLOGY CONSULTING CONSULTANTS ENGINEERING CONTRACTING CONSTRUCTION ENTERPRISES HOLDINGS
  INVESTMENTS VENTURES MANAGEMENT RESOURCES ENERGY OILFIELD TRUCKING TRANSPORT TRANSPORTATION LOGISTICS FARMS RANCH RANCHES RANCHING FEEDLOT GREENHOUSE DAIRY GRAIN CATTLE FEEDERS
  STUDIO STUDIOS PRODUCTIONS PUBLISHING MEDIA FILMS GALLERY CATERING BAKERY REALTY PROPERTIES PROPERTY CLINIC DENTAL MEDICAL HEALTH PHARMACY BANK YOUTH FAMILY FAMILIES CHILDREN SENIORS TRUST
  ASSOCIATES PROGRAM PROJECT BUILDERS CONTRACTORS ARCHITECTS EXCAVATING EXCAVATION MECHANICAL PLUMBING PAVING ROOFING EQUIPMENT RENTALS SUPPLIES SECURITY SOFTWARE INSURANCE BROKERS CHARTERED ACCOUNTANTS
  BARRISTERS SOLICITORS`
    .split(/\s+/)
    .filter(Boolean),
);

/**
 * Which words are people's names, counted from the people the grant files pay (scholarships and the
 * like) against the companies in the same files. Lives in memory for the length of one build.
 */
export class PersonWords {
  private readonly people = new Map<string, number>();
  private readonly companies = new Map<string, number>();
  constructor(people: Iterable<string>, companies: Iterable<string>) {
    const count = (into: Map<string, number>, names: Iterable<string>) => {
      for (const name of names) for (const word of new Set(tokens(name))) into.set(word, (into.get(word) ?? 0) + 1);
    };
    count(this.people, people);
    count(this.companies, companies);
  }
  private readonly often = (word: string, least: number) => {
    const people = this.people.get(word) ?? 0;
    return word.length > 1 && people >= least && people >= (this.companies.get(word) ?? 0);
  };
  /** One word on its own, "WIMPLETHORPE", that isn't seen in companies' names more than in people's. A rare surname is seen in neither. */
  alone(raw: string): boolean {
    const words = tokens(raw);
    return words.length === 1 && (this.companies.get(words[0]) ?? 0) <= (this.people.get(words[0]) ?? 0);
  }
  /**
   * Does it open with a given name, and then a word companies don't use? "TOBIAS WIMPLETHORPE
   * SOUND": a rare surname and an unlisted trade, which the other checks need to know. It also takes in
   * "Jasper Hikes", so it only ever keeps a name back, and never decides what is stored.
   */
  opens(raw: string): boolean {
    const [given, next] = tokens(raw.replace(/\b([a-z])\.(?=\S)/gi, "$1. "))
      .filter((w) => !["DR", "MR", "MRS", "MS", "THE"].includes(w))
      .filter((w, i) => i === 0 || w.length > 1);
    if (!next || given.length < 3 || /\d/.test(next) || saysOrganisation(next)) return false;
    const inCompanies = this.companies.get(next) ?? 0;
    const isGiven = this.often(given, 40) || (this.often(given, 10) && this.people.get(given)! >= 5 * (this.companies.get(given) ?? 0)); // a rarer name counts when companies hardly use it
    return isGiven && !(inCompanies >= 3 && inCompanies > (this.people.get(next) ?? 0));
  }
  /** Two neighbouring words that read as a given name and a surname, in either order, or initials and a surname. */
  names(raw: string): [string, string] | null {
    const words = tokens(raw.replace(/\b([a-z])\.(?=\S)/gi, "$1. ")); // "J.R. Smith": two initials, not the word "JR"
    for (let i = 0; i + 1 < words.length; i++) {
      const [a, b] = [words[i], words[i + 1]];
      if ((this.often(a, 40) && this.often(b, 3)) || (this.often(a, 3) && this.often(b, 40))) return [a, b];
    }
    const rest = words.findIndex((w) => w.length > 1 || /\d/.test(w));
    const initials = rest > 0 || /^[A-Z]{2}$/.test(raw.trim().split(/[\s.]+/)[0] ?? "") ? Math.max(1, rest) : 0;
    return initials > 0 && words[initials] && this.often(words[initials], 5) && (/^(?:[A-Z]\.?\s?){1,3}\s/i.test(raw) || rest > 0) ? [words.slice(0, initials).join(""), words[initials]] : null;
  }
}

const POSTAL = /\b[A-Z]\d[A-Z][ -]?\d[A-Z]\d\b/gi;
const PHONE = /\(?\b\d{3}\)?[-. ]?\d{3}[-. ]\d{4}\b/g;
/**
 * "PRETEND SHOES - 10235 101 STREET NW", never the start of a name: "124 Street Business Association".
 * The short forms count only where an address would end, or "Legion Branch 271 St Albert" loses its town.
 */
const STREET = /[\s,(/-]+(?:unit |suite |#)?\d+[A-Z]?(?:\s*-\s*\d+)?(?:ST|ND|RD|TH)?\s+(?:[A-Z0-9'.]+\s+){0,3}?(?:(?:STREET|AVENUE|BOULEVARD|CRESCENT)\b|(?:ST|AVE|ROAD|RD|DRIVE|DR|BLVD|TRAIL|CRES|LANE|COURT|CLOSE)\b(?=\.?\s*(?:$|[,)#(-]|(?:NW|NE|SW|SE)\b)))\.?(?:\s+(?:NW|NE|SW|SE)\b)?\)?/gi;

/** "(4809 47 AVE ROOM 103 - ROCKY MOUNTAIN HOUSE)": a bracket at the end that holds a number and then a street. */
const PREMISES = /\s*\([^()]*\d[^()]*\b(?:STREET|AVENUE|AVE?|ROAD|RD|DRIVE|TRAIL|BLVD|BOULEVARD|WAY|MALL|ST(?!\.? (?:ALBERT|PAUL|MARY|THOMAS|JOHN|FRANCIS|ANNE?)))\b[^()]*\)?\s*$/i;

/** "PRETEND SHOES LTD (WEST END STORE 12)": after a legal form, a closing bracket with a number in it says where or what for. */
const AFTER_FORM = /(\b(?:LTD|LIMITED|INC|INCORPORATED|CORP|CORPORATION|LLP|LLC|ULC)\b\.?),?\s*\(([^()]*\d[^()]*)\)?\s*$/i;
/** The whole name is an address: "1234 56 STREET / NOWHERE". "124 Street Business Association" isn't. */
const ONLY_ADDRESS =
  /^(?:unit |suite |#)?\d+[A-Z]?(?:\s*-\s*\d+)?\s+(?:[A-Z0-9'.]+\s+){0,3}?(?:STREET|AVENUE|BOULEVARD|CRESCENT|ST|AVE?|ROAD|RD|DRIVE|DR|BLVD|TRAIL|CRES|LANE|COURT|CLOSE|WAY)\.?(?:\s+(?:N|S|E|W|NW|NE|SW|SE)\.?)?(?:\s*[/,]\s*[A-Z .]+)?$/i;

/** Takes out telephone numbers, postal codes and most street addresses. Empty when nothing else is left. */
export const withoutAddress = (raw: string): string => {
  if (ONLY_ADDRESS.test(raw.trim())) return "";
  const short = raw.replace(AFTER_FORM, (all, form: string, inside: string) => (hasLegalForm(inside) ? all : form)).replace(PREMISES, " ").replace(POSTAL, " ").replace(PHONE, " ").replace(STREET, " ").replace(/\(\s*\)|[\s,(/-]+$/g, " ").replace(/\s+/g, " ").trim();
  return short.length >= 3 ? short : /[a-z]{2}/i.test(raw) ? raw : "";
};

/** A name as it may be stored: no street, phone or postal code, and no person beside a business that has its own name. */
export const storedName = (raw: string, model: KindModel | null): string => withoutAddress(withoutPerson(raw, model));

export interface Judge {
  model: KindModel | null;
  words: PersonWords;
}

/**
 * May this text be stored as an organisation's name? `vouched` is what the word rules or the model
 * say. With no legal form, a full personal name in it needs a word that only a group of people has.
 */
export function mayName(raw: string, stored: string, vouched: boolean, large: boolean, { words }: Judge): boolean {
  if (!stored) return false;
  const held = raw.split(FOR_SOMEONE);
  if (held.length > 1 && !saysOrganisation(held[held.length - 1] || held[0])) return false;
  if (!vouched) return false;
  if (hasLegalForm(stored)) return true;
  if (TITLE.test(stored)) return false;
  if (!large && words.alone(stored) && !saysOrganisation(stored)) return false;
  if (large || !words.names(stored)) return true;
  return saysOrganisation(tokens(stored).filter((w) => !SOLE_TRADER.has(w) && !["DAY", "HOME", "HOMES", "CARE"].includes(w)).join(" "));
}

/** Bodies that are never one person, whoever they are called after: "Richard Pretend Day Care Society", "Summer Village of Betula". */
const MANY_PEOPLE =
  /\b(?:SOCIETY|ASSOCIATION|ASSOCIAT|ASS'?N|CLUB|LEAGUE|COMMUNITY|VILLAGE|TOWN|CITY|COUNTY|DISTRICT|BOARD|COMMISSION|AUTHORITY|COUNCIL|FOUNDATION|CHAMBER|CO-?OP(?:ERATIVE)?|LLP|PARTNERSHIP|SCHOOL|ACADEMY|PLAYSCHOOL|PRESCHOOL|CHURCH|NATION|SETTLEMENT|MUSEUM|LIBRARY|UNIVERSITY|COLLEGE|HOSPITAL|FEDERATION|UNION|CENTRE|GOVERNMENT(?! RELATIONS)|PROVINCE OF|MINISTER OF|MINISTRY|MUNICIPALITY|RCMP|CONSEIL|M\.?D\.? OF)\b/i;

/** A company is judged on its name whatever else it says: "Jane Smith Counselling Centre Ltd." can be one person. */
const COMPANY = /\b(?:ltd|limited|lt[eé]e|inc|incorporated|corp|corporation|ulc)\b/i;

/** Does this business carry a person's name? Then patterns about it are shown without its name while it is small, and its name is never sent to another site at any size. */
export const carriesPersonsName = (name: string, { model, words }: Judge): boolean => (!MANY_PEOPLE.test(name) || COMPANY.test(name)) && [name, ...sidesOf(name)].some((part) => namedAfterPerson(part, model) || words.names(part) !== null || words.opens(part));

/** Words that go with a body set up around one person. */
const FOR_ONE_PERSON = /\b(?:FRIENDS|SUPPORTERS|MEMORY|MEMORIAL|TRIBUTE|LEGACY|BENEFIT|TRUST|FUND|FAMILY|JUSTICE|HELP|HOPE)\b/i;
/**
 * May a body on a register be listed when no public money has put it in our records? "Friends of Jane
 * Smith Society" may have been set up for a sick neighbour, so a name like that is only counted. A
 * person's name elsewhere in it, such as a school's in its parents' association, is let through.
 */
export const mayListUnpaid = (name: string, judge: Judge): boolean => storedName(name, judge.model) !== "" && !(FOR_ONE_PERSON.test(name) && judge.words.names(name)) && !carriesPersonsName(name, judge);

/** "Jane Smith Professional Corporation", "J Smith Prof. Medical Corp", "Smith Professional": one doctor, dentist or lawyer, however much passes through it. */
export const oneProfessional = (name: string): boolean => /\bprof(?:essional)?\.? (?:(?:medical|dental|law|legal|optomet\w+) )?corp|\bprof(?:essional)?\.?$/i.test(name);

/** Could a name in another register be a person's, or a family's? Judged there without the word counts, which last only as long as a build. */
export function mayBeAPerson(name: string, model: KindModel | null): boolean {
  if (oneProfessional(name) || /\bfamily\b.*\btrust\b|\bestate of\b|\btestamentary\b|\bsuccession\b|\bdr\.? /i.test(name)) return true;
  // "Jane Smith and John Smith Holdings", "Jane Ann Mary Smith", "Jane Smith Revocable Living Trust"
  return [name, ...sidesOf(name), ...name.split(/\s+(?:and|&)\s+/i)].some((part) => {
    const plain = part.replace(/\b(?:trust|irrevocable|revocable|living)\b/gi, " ");
    const words = plain.trim().split(/\s+/);
    return namedAfterPerson(plain, model) || (words.length > 3 && namedAfterPerson(words.slice(0, 2).join(" "), model));
  });
}

/** Someone against someone, a court file, or an inquiry into a named death. A bare "Fatality Inquiry" names nobody. */
const CASE = /\S\s+v(?:s|ersus)?\b\.?\s+\S|\baction (?:no|number|#)|\bRMI\b|\bstatement of claim\b|\bcourt file\b|\b(?:inquiry|inquest)\b\s*(?:[-:,(]|re\b|into\b|of\b)\s*\S|\S+\s+(?<!public |fatality |judicial |an |the )(?:fatality )?(?:inquiry|inquest)\b/i;

/** What a contract was for, unless the words name a lawsuit, an inquiry or a person. */
export function storedDescription(raw: string, reason: string, { words }: Judge): string | null {
  if (!raw) return null;
  if (CASE.test(raw) || (reason === "j" && words.names(raw))) return "Legal services (the file names a case or a person, which we don't show)";
  // A site's address stays: it says what the job was. A telephone number doesn't.
  return words.names(raw) ? "Not shown here: the description may name a person" : raw.replace(PHONE, "(phone number)");
}

/**
 * A contract number, without any part of the supplier's name that isn't shown ("2016SMITH01" → "2016…01"),
 * and never a telephone number. `shown` is what the supplier is stored as, or null when its name is
 * withheld. The row number still leads anyone to the government's own line.
 */
export function storedNumber(raw: string, vendor: string, shown: string | null): string {
  if (/^\D*\d{3}\D?\d{3}\D?\d{4}\D*$/.test(raw) && /[-. (]/.test(raw)) return "(not shown: a phone number)";
  const kept = new Set(tokens(shown ?? ""));
  const masked = tokens(vendor)
    .filter((w) => w.length >= 3 && !/\d/.test(w) && !kept.has(w))
    .reduce((text, word) => text.replace(new RegExp(word, "gi"), "…"), raw);
  // With the name withheld, any longer run of letters goes too: the number may spell a surname another way.
  return shown === null ? masked.replace(/[A-Z]{4,}/gi, "…") : masked;
}
