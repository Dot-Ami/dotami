import { nameParts, tokens } from "./names.ts";

/**
 * Is this name an organisation, or a person?
 *
 * Alberta's grant disclosure lists tens of thousands of private people: scholarship winners,
 * people on training support, heating allowances. They are not who this tool is about, so a name
 * is kept only when there is a positive reason to believe it belongs to an organisation. Anything
 * unsure is treated as a person: the payment still counts in the totals and the name is dropped
 * while the file is read, before anything is stored.
 *
 * Two steps. Words that only organisations have decide most names. The rest go to a small model
 * (logistic regression on pieces of the name) trained on this computer, from the same public file,
 * each time the data is built; pipeline/build.ts measures it on names it never saw and refuses to
 * build if it lets too many people through. The model itself is never saved or shared, because it
 * is made from people's names.
 */
const ORG_WORDS = new Set(
  `LTD LIMITED LTEE LIMITEE INC INCORPORATED CORP CORPORATION LLP ULC LLC PLC GMBH
  SOCIETY SOCIETE ASSOCIATION ASSOC ASSN FOUNDATION FONDATION COOPERATIVE COOP CO-OP FEDERATION UNION COUNCIL CONSEIL COMMITTEE COMMISSION
  UNIVERSITY UNIVERSITE COLLEGE COLLEGIATE POLYTECHNIC INSTITUTE INSTITUTION ACADEMY SCHOOL SCHOOLS ECOLE KINDERGARTEN PRESCHOOL PLAYSCHOOL MONTESSORI
  DAYCARE CHILDCARE DAYHOME OSC NURSERY LEARNING EDUCATION EDUCATIONAL
  MUNICIPALITY MUNICIPAL COUNTY VILLAGE HAMLET METIS NATIONS TRIBAL BAND SETTLEMENT GOVERNMENT MINISTRY DEPARTMENT AUTHORITY AGENCY BOARD DISTRICT DIVISION REGIONAL PROVINCIAL
  HOSPITAL CLINIC PHARMACY HEALTH MEDICAL DENTAL HOSPICE HOUSING SENIORS
  SERVICES SOLUTIONS SYSTEMS TECHNOLOGIES TECHNOLOGY CONSULTING CONSULTANTS ENGINEERING CONTRACTING CONSTRUCTION ENTERPRISES INDUSTRIES HOLDINGS INVESTMENTS VENTURES PARTNERSHIP PARTNERS GROUP
  MANAGEMENT RESOURCES ENERGY OILFIELD PETROLEUM EXPLORATION TRUCKING TRANSPORT TRANSPORTATION LOGISTICS AVIATION AIRPORT AIRLINES RAILWAY
  FARMS RANCH RANCHES RANCHING FEEDLOT GREENHOUSE DAIRY COLONY HUTTERIAN BRETHREN AGRICULTURAL AGRI GRAIN CATTLE FEEDERS IRRIGATION
  CATHOLIC CATHOL SEPARATE DIOCESAN PARISH CHURCH TEMPLE
  CENTRE CENTER CLUB LEAGUE LIBRARY MUSEUM GALLERY THEATRE FESTIVAL ORCHESTRA ENSEMBLE PRODUCTIONS STUDIO STUDIOS PUBLISHING MEDIA FILMS ARENA RECREATION ATHLETIC MINISTRIES DIOCESE CONGREGATION MOSQUE SYNAGOGUE GURDWARA LEGION
  RESTAURANT HOTEL MOTEL CATERING BAKERY BREWING DISTILLERY REALTY PROPERTIES PROPERTY CONDOMINIUM APARTMENTS DEVELOPMENTS
  NETWORK PROGRAM PROJECT INITIATIVE COMMUNITY COMMUNITIES YOUTH FAMILY FAMILIES CHILDREN CANADIAN CALGARY EDMONTON INTERNATIONAL GLOBAL NATIONAL ASSOCIATES
  BUILDERS CONTRACTORS ARCHITECTS EXCAVATING EXCAVATION MECHANICAL PLUMBING PAVING ROOFING EQUIPMENT RENTALS SUPPLIES SECURITY SOFTWARE LABORATORIES FINANCE
  CHARTERED ACCOUNTANTS BARRISTERS SOLICITORS UNIVERSAL TRUST BANK INSURANCE BROKERS`
    .split(/\s+/)
    .filter(Boolean),
);
/** Pairs of words only an organisation has, even though each word alone could be a surname. */
const ORG_PHRASES = /\bDAY (?:HOME|CARE)S?\b|\b(?:TOWN|CITY|VILLAGE|COUNTY|HAMLET|SUMMER VILLAGE|DIOCESE|BOARD|GOVERNMENT|FRIENDS|KNIGHTS|SISTERS|BROTHERHOOD) OF\b|\bMD OF\b|\bM\.?D\.? (?:NO|NUMBER)\b/;

/** Programs that pay private people. A recipient here is a person unless the name carries a legal form. */
export const PEOPLE_PROGRAM =
  /SCHOLARSHIP|SCHLSHIP|SCHOLAR|DISABILITY SUPPORT|BURSAR|STUDENT AID|LEARNER|TUITION|SKILLS DEVELOP|FOUNDATIONAL LEARN|WORK FOUNDATIONS|\bFL ?-|HEATING ALLOW|LIVING ALLOW|CAREGIVER|KINSHIP|ADOPTION|ACHIEVEMENT AWARD|\bAWARDS?\b|\bPRIZE|PERSONAL|INDIVIDUAL|SURFACE RIGHTS|DISASTER RECOVERY.*(?:HOME|PRIVATE)|SENIORS? (?:BENEFIT|HOME)|PROPERTY TAX DEFER|APPRENTICE|TRAINING.*(?:SUPPORT|ALLOW)/;

export function hasLegalForm(raw: string): boolean {
  return nameParts(raw).legal.some((form) => form !== "CO" && form !== "PC" && form !== "LP");
}

export function saysOrganisation(raw: string): boolean {
  if (hasLegalForm(raw)) return true;
  const words = tokens(raw);
  if (ORG_PHRASES.test(words.join(" "))) return true;
  return words.some((w) => ORG_WORDS.has(w));
}

const JOINERS = new Set(["AND", "THE", "OF", "ASSOCIATE", "ASSOCIATES", "DR", "MR", "MRS", "MS", "SON", "SONS", "DAUGHTERS", "PROFESSIONAL", "PROF", "PC", "CO", "COMPANY",
  "COMMUNICATIONS", "COMMUNICATION", "DESIGN", "DESIGNS", "PUBLIC", "RELATIONS", "PHOTOGRAPHY", "ELECTRIC", "ELECTRICAL", "PSYCHOLOGY", "PSYCHOLOGICAL", "PSYCHOLOGIST", "THERAPY", "COACHING", "TRAINING", "RESEARCH", "WRITING", "EDITING", "INTERIORS", "LANDSCAPING", "WELDING", "PAINTING", "MUSIC", "ART", "ARTS",
  "ARCHITECT", "ARCHITECTURE", "BARRISTER", "SOLICITOR", "PODIATRY", "PHYSIOTHERAPY", "PHOTOGRAPHIC", "ECONOMICS", "SAFETY",
  "WATER", "WEB", "TEXT", "PIPELINE", "DOMINION"]); // the last five only so that "Pretend Pipeline Corporation" isn't read as someone's name

/**
 * "Jane Smith Consulting Ltd." is a business in the public record, and also plainly one person.
 * Patterns about such a business are shown without its name: the question is for the department
 * that made the choice, and nobody should become the face of it for owning a small firm.
 */
export function namedAfterPerson(raw: string, model: KindModel | null): boolean {
  const rest = tokens(raw).filter((w) => !ORG_WORDS.has(w) && !JOINERS.has(w) && !/\d/.test(w));
  return model !== null && rest.length >= 2 && rest.length <= 3 && rest.some((w) => w.length > 1) && model.probability(rest.join(" ")) < 0.5; // "S.I. Systems" is initials and nobody's name
}

/** What joins a business to the person behind it: "Smith, Jane o/a Tiny Tots", "Tiny Tots Trade Name of Jane Smith". */
const LINK = /\s*(?:\bo\/a\b|\bd\/?b\/?a\b|\bdoing business as\b|\boperating as\b|\bcarrying on business as\b|\btrading as\b|\btrade name of\b|\/|\s[-–]\s|\((?=[^()]*\)?\s*$))\s*/i; // a bracket counts only at the end: "Pretend Pipers (Canada) LLP" is one name
/** The same joins, without the bracket: the names on each side of them stand alone. */
export const sidesOf = (name: string) => name.split(/\s*(?:\bo\/a\b|\bd\/?b\/?a\b|\b(?:doing|carrying on) business as\b|\b(?:operating|trading) as\b|\btrade name of\b|\/|\s[-–]\s)\s*/i).filter(Boolean);
/** "PRETEND FARMS LTD QUILLFEATHER ZEPHYRINE": a business, and its owner's name run on after it with nothing between. */
const RUN_ON =
  /^(.*\b(?:LTD|LIMITED|INC|INCORPORATED|CORP|CORPORATION|LLP|LLC|ULC|AGENCY|CENTRES?|CENTER|SERVICES|CONSULTING|STUDIO|FARMS|CLINIC|ACADEMY|OPERATORS|COMMUNICATIONS|GROUP)\b\.?),?\s+(?:and\s+|&\s*)?(?!(?:of|for|the|in|at|by|on|de|du|la|le|des)\b)((?:dr\.?\s+)?[a-z.'’-]+,?\s+[a-z.'’-]+(?:\s+[a-z.'’-]+)?)$/i;
/** "TOBIAS WIMPLETHORPE UNIVERSITY OF NOWHERE": whoever does the work there, written in front of it. Only universities: "Pretend Falls College of Art" is one name. */
const PERSON_AT = /^((?:dr\.?\s+)?[a-z.'’-]+,?\s+(?:[a-z.'’-]+\s+)?[a-z.'’-]+),?\s+((?:the\s+)?university of\b.+)$/i;
const TRADES_AS = /\bo\/a\b|\bd\/?b\/?a\b|\b(?:operating|trading|(?:doing|carrying on) business) as\b|\btrade name of\b/i;
/** "c/o someone". Not the "care of" in "Pretend Day Care of Nowhere". */
const CARE_OF = /\s*(?:\bc\/o\b|(?<!\b(?:day|child|health|home|family|medical|dental|foot|skin|eye|senior|elder)\s)\bcare of\b|\battn?:?\b).*$/i;

/** A name without "c/o someone" and whatever follows it. Left alone when nothing comes before those words. */
export const withoutCareOf = (raw: string): string => raw.replace(CARE_OF, "").replace(/[\s(,-]+$/, "") || raw;

/**
 * Drops the private person from a business's name before it is stored: "Smith, Jane o/a Tiny Tots
 * Day Home" becomes "Tiny Tots Day Home". Only a part that reads as a person goes, and only when
 * something that reads as a business is left.
 */
export function withoutPerson(raw: string, model: KindModel | null): string {
  const name = withoutRunOn(raw.replace(CARE_OF, "").trim() || raw, model);
  const parts = name.split(LINK).map((part) => part.replace(/\)\s*$/, "").trim()).filter(Boolean);
  if (parts.length < 2) return name;
  const onePerson = (part: string) => {
    const words = tokens(part);
    if (words.length < 2 || words.length > 4 || /\d/.test(part) || saysOrganisation(part)) return false;
    return model === null || model.probability(part) < 0.5;
  };
  const isPerson = (part: string) => {
    // "Trade Name of Jane Smith, John Smith and Ann Lee"
    const people = part.split(/\s*(?:,|&|\band\b)\s*/i).filter(Boolean);
    return onePerson(part) || (people.length > 1 && people.every(onePerson));
  };
  const kept = parts.filter((part) => !isPerson(part));
  if (kept.length === parts.length) return name;
  // "Jane Smith and John Smith - Smith": the one word left over is more of their name, not a business.
  if (kept.length > 0) return kept.length > 1 || tokens(kept[0]).length > 1 || saysOrganisation(kept[0]) || TRADES_AS.test(name) ? kept.join(" / ") : name;
  // "Jane Smith o/a Sunny Days": both halves read like people, so go by which side is the trading name.
  if (/\btrade name of\b/i.test(name)) return parts[0];
  return TRADES_AS.test(name) ? parts[parts.length - 1] : name;
}

function withoutRunOn(name: string, model: KindModel | null): string {
  const [, business, after] = RUN_ON.exec(name) ?? [];
  const [, before, university] = PERSON_AT.exec(name) ?? [];
  const [kept, tail] = after ? [business, after] : [university, before];
  if (!tail || model === null) return name;
  const person = tail.replace(/^dr\.?\s+/i, "");
  return !saysOrganisation(person) && model.probability(person) < 0.5 ? kept : name;
}

// --- the model ---------------------------------------------------------------------------------

const BUCKETS = 1 << 18;

/** FNV-1a into a fixed number of buckets: the model never holds a readable word list. */
function bucket(feature: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < feature.length; i++) {
    hash ^= feature.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % BUCKETS;
}

/** Whole words, letter runs of 3 and 4, how many words, and whether there are digits or "&". */
export function features(raw: string): number[] {
  const words = tokens(raw).filter((w) => !["LTD", "LIMITED", "INC", "CORP", "CORPORATION", "LLP", "ULC", "LLC", "INCORPORATED"].includes(w));
  const set = new Set<number>();
  for (const word of words) {
    set.add(bucket(`w:${word}`));
    const padded = `^${word}$`;
    for (const n of [3, 4]) for (let i = 0; i + n <= padded.length; i++) set.add(bucket(`g:${padded.slice(i, i + n)}`));
  }
  if (words.length) {
    set.add(bucket(`first:${words[0]}`));
    set.add(bucket(`last:${words[words.length - 1]}`));
  }
  set.add(bucket(`count:${Math.min(words.length, 6)}`));
  if (/\d/.test(raw)) set.add(bucket("digits"));
  if (/&/.test(raw)) set.add(bucket("ampersand"));
  return [...set];
}

export interface Labelled {
  name: string;
  organisation: boolean;
}

export class KindModel {
  private readonly weights = new Float64Array(BUCKETS);
  private bias = 0;

  /** Plain logistic regression by stochastic gradient descent. Same data and seed, same model. */
  static train(examples: Labelled[], { epochs = 6, rate = 0.25, l2 = 1e-6, seed = 7 } = {}): KindModel {
    const model = new KindModel();
    const random = seeded(seed);
    const data = examples.map((e) => ({ x: features(e.name), y: e.organisation ? 1 : 0 }));
    const positives = data.filter((d) => d.y === 1).length;
    // The two groups differ in size; weight them equally so the bigger one doesn't set the answer.
    const weight = [data.length / (2 * Math.max(1, data.length - positives)), data.length / (2 * Math.max(1, positives))];
    for (let epoch = 0; epoch < epochs; epoch++) {
      shuffle(data, random);
      const step = rate / (1 + epoch);
      for (const { x, y } of data) {
        const scale = 1 / Math.sqrt(x.length);
        const error = (y - sigmoid(model.score(x) )) * weight[y] * step;
        for (const f of x) model.weights[f] += error * scale - step * l2 * model.weights[f];
        model.bias += error * 0.1;
      }
    }
    return model;
  }

  private score(x: number[]): number {
    let sum = 0;
    for (const f of x) sum += this.weights[f];
    return this.bias + sum / Math.sqrt(x.length);
  }

  /** How likely the name belongs to an organisation, 0 to 1. */
  probability(name: string): number {
    return sigmoid(this.score(features(name)));
  }

  /** The numbers it learned, to keep with the built records. They hold no names. */
  toText(): string {
    return Buffer.from(Float32Array.from([this.bias, ...this.weights]).buffer).toString("base64");
  }
  static fromText(text: string): KindModel {
    const bytes = Buffer.from(text, "base64");
    const [bias, ...weights] = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    const model = new KindModel();
    model.bias = bias;
    model.weights.set(weights);
    return model;
  }
}

export function sigmoid(z: number): number {
  return z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z));
}

/** A small repeatable random source (mulberry32), so a rebuild of the same data gives the same answer. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: T[], random: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
