import { nameParts, type NameParts } from "./names.ts";
import { sigmoid } from "./recipient-kind.ts";

/**
 * Are these two names the same organisation? Following money means adding up what one organisation
 * received across records that spell it differently, and a wrong join is worse than a missed one:
 * it would put one organisation's money beside another's name. So the rule is lopsided on purpose.
 *
 * A small model scores each pair from a handful of plain comparisons. It learns from pairs the
 * records themselves settle: a contract and its amendment share a contract number, so their vendor
 * is one organisation however it is spelled. Names are joined only above JOIN_AT; pairs between
 * ASK_AT and JOIN_AT are shown as "possibly the same organisation", never added together.
 */
export const JOIN_AT = 0.95;
export const ASK_AT = 0.6;

export interface Named {
  raw: string;
  parts: NameParts;
  /** Postal codes and cities this spelling appears with; empty when the source gives none (grants). */
  postal: Set<string>;
  city: Set<string>;
  /** How many records use this spelling. */
  records: number;
}

/** How telling each word is: "SOCIETY" says little, "SIKSIKA" a lot. */
export class WordWeights {
  private readonly counts = new Map<string, number>();
  private readonly total: number;
  constructor(names: Iterable<NameParts>) {
    let total = 0;
    for (const name of names) {
      total += 1;
      for (const word of new Set(name.words)) this.counts.set(word, (this.counts.get(word) ?? 0) + 1);
    }
    this.total = Math.max(1, total);
  }
  weight(word: string): number {
    return Math.log(1 + this.total / (this.counts.get(word) ?? 0.5));
  }
  frequency(word: string): number {
    return this.counts.get(word) ?? 0;
  }
}

export const FEATURE_NAMES = ["spelling", "sharedWords", "contained", "firstWord", "numbers", "postal", "city", "legalForm", "length"] as const;

export function compare(a: Named, b: Named, weights: WordWeights): number[] {
  const wa = new Set(a.parts.words);
  const wb = new Set(b.parts.words);
  let shared = 0;
  let onlyA = 0;
  let onlyB = 0;
  // A misspelt word ("Potentential") still counts as shared when it is nearly the same letters.
  const unmatchedB = new Set(wb);
  for (const word of wa) {
    const weight = weights.weight(word);
    const twin = wb.has(word) ? word : [...unmatchedB].find((w) => nearlySpelled(w, word));
    if (twin) {
      shared += weight;
      unmatchedB.delete(twin);
    } else onlyA += weight;
  }
  for (const word of unmatchedB) onlyB += weights.weight(word);
  const numbersDiffer = a.parts.numbers.join() !== b.parts.numbers.join();
  const lengths = [a.parts.key.length, b.parts.key.length];
  return [
    jaroWinkler(a.parts.key, b.parts.key),
    shared / Math.max(1e-9, shared + onlyA + onlyB),
    shared / Math.max(1e-9, shared + Math.min(onlyA, onlyB)),
    a.parts.words[0] === b.parts.words[0] ? 1 : 0,
    numbersDiffer ? (a.parts.numbers.length && b.parts.numbers.length ? 1 : 0.5) : 0,
    overlap(a.postal, b.postal),
    overlap(a.city, b.city),
    legalConflict(a.parts, b.parts),
    Math.min(...lengths) / Math.max(1, ...lengths),
  ];
}

/** Same word with a slip in it. The cheap checks come first: this runs millions of times. */
function nearlySpelled(a: string, b: string): boolean {
  return a.length > 4 && b.length > 4 && a[0] === b[0] && Math.abs(a.length - b.length) <= 2 && jaroWinkler(a, b) > 0.92;
}

/** 1 when they share one, -1 when both have some and share none, 0 when either is unknown. */
function overlap(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  for (const item of a) if (b.has(item)) return 1;
  return -1;
}

function legalConflict(a: NameParts, b: NameParts): number {
  if (a.legal.length === 0 || b.legal.length === 0) return 0;
  return a.legal.some((form) => b.legal.includes(form)) ? 0 : 1;
}

export interface LabelledPair {
  x: number[];
  same: boolean;
}

export class MatchModel {
  // Written out rather than as constructor parameters: node runs this file by stripping its types,
  // and parameter properties are the one common TypeScript shorthand that can't be stripped.
  readonly weights: number[];
  readonly bias: number;
  private readonly mean: number[];
  private readonly spread: number[];
  constructor(weights: number[], bias: number, mean: number[], spread: number[]) {
    this.weights = weights;
    this.bias = bias;
    this.mean = mean;
    this.spread = spread;
  }

  /**
   * Plain logistic regression, run until it settles. Every step uses every pair, so the answer doesn't
   * depend on their order: an earlier version took them one at a time, and a change to a few names
   * moved enough scores across the line to split or join dozens of organisations.
   */
  static train(pairs: LabelledPair[], { steps = 3000, rate = 0.5, l2 = 1e-4 } = {}): MatchModel {
    const width = pairs[0].x.length;
    const mean = Array.from({ length: width }, (_, i) => pairs.reduce((s, p) => s + p.x[i], 0) / pairs.length);
    const spread = mean.map((m, i) => Math.sqrt(pairs.reduce((s, p) => s + (p.x[i] - m) ** 2, 0) / pairs.length) || 1);
    const weights = new Array<number>(width).fill(0);
    let bias = 0;
    const data = pairs.map((p) => ({ x: p.x.map((v, i) => (v - mean[i]) / spread[i]), y: p.same ? 1 : 0 }));
    for (let step = 0; step < steps; step++) {
      const slope = new Array<number>(width).fill(0);
      let lean = 0;
      for (const { x, y } of data) {
        let z = bias;
        for (let i = 0; i < width; i++) z += x[i] * weights[i];
        const error = y - sigmoid(z);
        for (let i = 0; i < width; i++) slope[i] += error * x[i];
        lean += error;
      }
      for (let i = 0; i < width; i++) weights[i] += rate * (slope[i] / data.length - l2 * weights[i]);
      bias += (rate * lean) / data.length;
    }
    return new MatchModel(weights, bias, mean, spread);
  }

  probability(x: number[]): number {
    return sigmoid(this.bias + x.reduce((s, v, i) => s + ((v - this.mean[i]) / this.spread[i]) * this.weights[i], 0));
  }
}

/** Two different numbers in the names mean two different organisations: not even "possibly the same". */
export function neverSame(a: NameParts, b: NameParts): boolean {
  return a.numbers.length > 0 && b.numbers.length > 0 && a.numbers.join() !== b.numbers.join();
}

type Kind = "company" | "partnership" | "member-run" | "foundation";
function kinds(parts: NameParts): Set<Kind> {
  const found = new Set<Kind>();
  for (const form of parts.legal) {
    if (["LTD", "INC", "CORP", "ULC", "PLC", "LLC", "GMBH"].includes(form)) found.add("company");
    if (["LLP", "LP"].includes(form)) found.add("partnership");
  }
  if (parts.words.includes("PARTNERSHIP")) found.add("partnership");
  if (parts.words.includes("ASSOCIATION") || parts.words.includes("SOCIETY")) found.add("member-run");
  if (parts.words.includes("FOUNDATION")) found.add("foundation");
  return found;
}

/** Places and regions that tell two branches of one movement apart: "L'Arche Calgary", "L'Arche Lethbridge". */
const PLACES = `AIRDRIE|ATHABASCA|BANFF|BARRHEAD|BASSANO|BEAUMONT|BLACKFALDS|BONNYVILLE|BOW VALLEY|BROOKS|CALGARY|CAMROSE|CANMORE|CARDSTON|CENTRAL|
CHESTERMERE|CLARESHOLM|COCHRANE|COLD LAKE|CROWSNEST|DEVON|DIDSBURY|DRAYTON VALLEY|DRUMHELLER|EAST|EDMONTON|EDSON|FAIRVIEW|FALHER|FORT MACLEOD|FORT MCKAY|
FORT MCMURRAY|FORT SASKATCHEWAN|FORT VERMILION|GRANDE CACHE|GRANDE PRAIRIE|HANNA|HIGH LEVEL|HIGH PRAIRIE|HIGH RIVER|HINTON|INNISFAIL|JASPER|LAC LA BICHE|
LACOMBE|LAKELAND|LEDUC|LETHBRIDGE|LLOYDMINSTER|MANITOBA|MEDICINE HAT|MORINVILLE|NORTH|NORTHERN|NORTHWEST|OKOTOKS|OLDS|ONTARIO|PEACE RIVER|PINCHER CREEK|
PONOKA|PROVOST|RED DEER|REDWATER|RIMBEY|ROCKY MOUNTAIN HOUSE|SASKATCHEWAN|SHERWOOD PARK|SLAVE LAKE|SOUTH|SOUTHERN|SPRUCE GROVE|SAINT ALBERT|SAINT PAUL|STETTLER|
STONY PLAIN|STRATHCONA|STRATHMORE|SUNDRE|SYLVAN LAKE|TABER|THREE HILLS|TOFIELD|VALLEYVIEW|VEGREVILLE|VERMILION|VIKING|VULCAN|WAINWRIGHT|WEST|WESTLOCK|
WETASKIWIN|WHITECOURT|WOOD BUFFALO|YELLOWHEAD`
  .replace(/\n/g, "")
  .split("|");

function places(parts: NameParts): Set<string> {
  const text = ` ${parts.words.join(" ")} `;
  return new Set(PLACES.filter((place) => text.includes(` ${place} `)));
}

/** The town in a bracket at the end of a name: "Kids Foundation (Calgary)". */
export function bracketPlace(raw: string): string | null {
  const note = /\(([^()]+)\)[\s.]*$/.exec(raw)?.[1].trim().toUpperCase();
  return (note && PLACES.find((p) => note === p || note.startsWith(`${p} `))) || null;
}

/**
 * "Kids Foundation (Calgary)" and "Kids Foundation (Edmonton)" are two charities. A company that
 * writes its branch in brackets is still one company, so names with a legal form don't count.
 */
export function branchesApart(a: string, b: string): boolean {
  const [pa, pb] = [bracketPlace(a), bracketPlace(b)];
  return Boolean(pa && pb && pa !== pb) && ![a, b].some((raw) => nameParts(raw).legal.some((form) => form !== "CO"));
}

/** Sister bodies that no general rule tells apart, checked one by one on 2026-12-24, by an AI. */
const KEPT_APART: [string, string][] = [
  ["ENMAX POWER", "ENMAX POWER SERVICES"],
  ["SIKSIKA FAMILY SERVICES", "SIKSIKA HEALTH SERVICES"],
];

/**
 * One word that makes a different body, where the model sees only a small change in spelling:
 * another place, a college and a university, a Métis body and a First Nation, a public and a
 * Catholic school division. Reading judged joins found eight of these on 2026-12-23 and 16 more the day
 * after, one of which put $21 million of other bodies' money on a county's page.
 */
function toldApart(a: NameParts, b: NameParts): boolean {
  const [pa, pb] = [places(a), places(b)];
  if ([...pa].some((p) => !pb.has(p)) && [...pb].some((p) => !pa.has(p))) return true;
  const only = (one: string[], other: string[]) => (a.words.some((w) => one.includes(w)) && b.words.some((w) => other.includes(w)) && !a.words.some((w) => other.includes(w)) && !b.words.some((w) => one.includes(w)));
  const either = (one: string[], other: string[]) => only(one, other) || only(other, one);
  const onlyOne = (test: (parts: NameParts) => boolean) => test(a) !== test(b);
  // A Catholic board beside one that doesn't say so, and a First Nation beside the company it owns.
  if (onlyOne((p) => p.words.includes("CATHOLIC"))) return true;
  const nation = (p: NameParts) => p.words.some((w) => ["NATION", "BAND", "TRIBE", "SETTLEMENT"].includes(w));
  if ((nation(a) || nation(b)) && onlyOne((p) => p.legal.some((form) => form !== "CO") || p.words.some((w) => ["ENTERPRISES", "HOLDINGS", "DEVELOPMENT", "DEVELOPMENTS", "CONSTRUCTION", "CONTRACTING", "VENTURES", "INDUSTRIES", "RESOURCES"].includes(w)))) return true;
  // A town, county or district is never the society, company or college that shares its name.
  if (onlyOne((p) => p.words.some((w) => ["TOWN", "CITY", "VILLAGE", "COUNTY", "MUNICIPAL", "MUNICIPALITY", "MD"].includes(w)))) return true;
  // Nor is a college its own students' association or its faculty's.
  const memberRun = (p: NameParts) => p.words.includes("SOCIETY") || p.words.includes("ASSOCIATION");
  if (onlyOne(memberRun) && (memberRun(a) ? b : a).words.includes("COLLEGE")) return true;
  if (KEPT_APART.some((pair) => pair.includes(a.key) && pair.includes(b.key) && a.key !== b.key)) return true;
  return either(["COLLEGE"], ["UNIVERSITY"]) || either(["METIS"], ["FIRST", "CREE"]) || either(["CATHOLIC", "SEPARATE"], ["PUBLIC"]);
}

/**
 * Names that must not be added together however alike they are, because their legal forms say they
 * are separate bodies: a partnership and a company, a society and a company, a hospital and that
 * hospital's foundation. Both wrong joins that independent readers found among 260 were of this
 * kind. "Ltd." against "Inc." is a common slip of the pen, so that one is allowed when the records
 * also put both at the same postal code.
 */
export function separateBodies(a: Named, b: Named): boolean {
  if (toldApart(a.parts, b.parts) || branchesApart(a.raw, b.raw)) return true;
  const ka = kinds(a.parts);
  const kb = kinds(b.parts);
  if (ka.has("foundation") !== kb.has("foundation")) return true;
  if (ka.size && kb.size && ![...ka].some((kind) => kb.has(kind))) return true;
  return legalConflict(a.parts, b.parts) === 1 && overlap(a.postal, b.postal) !== 1;
}

/** A name's own key, and for "X trade name of Y" the key of Y. A match on either is exact. */
const exactKeys = ({ key, also }: NameParts) => (also ? [key, also] : [key]);
const sameKey = (a: NameParts, b: NameParts) => exactKeys(a).some((key) => exactKeys(b).includes(key));

/** Names whose words are all the same are always compared, however common the words. */
const EXACT = "=";

/**
 * Which names are worth comparing: those sharing a telling word, a postal code, or their opening
 * letters. Comparing every name with every other would be hundreds of millions of pairs.
 */
export function* candidatePairs(names: Named[], weights: WordWeights, largestBlock = 60): Generator<[number, number]> {
  const blocks = new Map<string, number[]>();
  const put = (key: string, i: number) => {
    const block = blocks.get(key);
    if (block) block.push(i);
    else blocks.set(key, [i]);
  };
  names.forEach((name, i) => {
    const telling = [...new Set(name.parts.words)].sort((x, y) => weights.weight(y) - weights.weight(x)).slice(0, 3);
    for (const word of telling) put(`w:${word}`, i);
    // Two common words together are still telling ("UNIVERSITY ALBERTA"), where each alone is not.
    if (telling.length > 1) put(`t:${telling.slice(0, 2).join(" ")}`, i);
    for (const key of exactKeys(name.parts)) put(`${EXACT}${key}`, i);
    put(`p:${name.parts.key.replace(/ /g, "").slice(0, 8)}`, i);
    for (const code of name.postal) put(`c:${code}`, i);
  });
  const seen = new Set<number>();
  for (const [key, block] of blocks) {
    // A huge block means the word or address isn't telling after all (a tower, "MINISTRIES").
    if (block.length < 2 || (block.length > largestBlock && !key.startsWith(EXACT))) continue;
    for (let x = 0; x < block.length; x++) {
      for (let y = x + 1; y < block.length; y++) {
        const id = Math.min(block[x], block[y]) * names.length + Math.max(block[x], block[y]);
        if (seen.has(id)) continue;
        seen.add(id);
        yield [Math.min(block[x], block[y]), Math.max(block[x], block[y])];
      }
    }
  }
}

export interface Joined {
  /** For each name, the index of the name that stands for its organisation. */
  leader: number[];
  /** Score that joined it (1 for the leader itself). */
  score: number[];
  /** Pairs shown as "possibly the same", never added together. */
  maybe: { a: number; b: number; score: number }[];
}

/**
 * Joins names into organisations. The most-used spelling leads, and every other name must match
 * the leader itself, not merely another member: that stops a chain of small resemblances from
 * pulling two unrelated organisations together. The one exception is a spelling with the very same
 * words as one that joined, which follows it: they can't be two organisations if only one of them is.
 */
export function join(names: Named[], model: MatchModel, weights: WordWeights): Joined {
  const strong = new Map<number, { other: number; score: number }[]>();
  const maybe: { a: number; b: number; score: number }[] = [];
  for (const [a, b] of candidatePairs(names, weights)) {
    if (neverSame(names[a].parts, names[b].parts)) continue;
    const exact = sameKey(names[a].parts, names[b].parts);
    if (!exact && !worthScoring(names[a], names[b], weights)) continue;
    const score = exact ? 1 : model.probability(compare(names[a], names[b], weights));
    if (score >= JOIN_AT && !separateBodies(names[a], names[b])) {
      for (const [from, to] of [[a, b], [b, a]]) (strong.get(from) ?? strong.set(from, []).get(from)!).push({ other: to, score });
    } else if (score >= ASK_AT) maybe.push({ a, b, score });
  }
  const order = names.map((_, i) => i).sort((x, y) => names[y].records - names[x].records || x - y);
  const leader = names.map(() => -1);
  const score = names.map(() => 1);
  const twins = new Map<string, number[]>();
  names.forEach((name, i) => (twins.get(name.parts.key) ?? twins.set(name.parts.key, []).get(name.parts.key)!).push(i));
  for (const i of order) {
    if (leader[i] !== -1) continue;
    leader[i] = i;
    for (const link of strong.get(i) ?? []) {
      if (leader[link.other] !== -1) continue;
      const joined = names[link.other];
      const apart = (twin: Named) => [names[i], joined].some((other) => neverSame(twin.parts, other.parts) || separateBodies(twin, other));
      for (const twin of [link.other, ...twins.get(joined.parts.key)!.filter((t) => t !== link.other && leader[t] === -1 && !apart(names[t]))]) {
        leader[twin] = i;
        score[twin] = link.score;
      }
    }
  }
  return { leader, score, maybe: maybe.filter((m) => leader[m.a] !== leader[m.b]) };
}

/** Names with little in common can't score high enough to matter, so they skip the full comparison. */
function worthScoring(a: Named, b: Named, weights: WordWeights): boolean {
  if (a.parts.key.slice(0, 10) === b.parts.key.slice(0, 10)) return true;
  let shared = 0;
  let all = 0;
  for (const word of a.parts.words) {
    const weight = weights.weight(word);
    all += weight;
    if (b.parts.words.includes(word)) shared += weight;
  }
  for (const word of b.parts.words) if (!a.parts.words.includes(word)) all += weights.weight(word);
  return shared / Math.max(1e-9, all) >= 0.3;
}

export function named(raw: string, postal: Iterable<string> = [], city: Iterable<string> = [], records = 1): Named {
  return { raw, parts: nameParts(raw), postal: new Set(postal), city: new Set([...city].map((c) => c.trim().toUpperCase()).filter(Boolean)), records };
}

/** Jaro–Winkler similarity: 1 for the same letters in the same order, high for typos and endings. */
export function jaroWinkler(a: string, b: string): number {
  if (a === b) return 1;
  const window = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const usedB = new Array<boolean>(b.length).fill(false);
  const matchedA: string[] = [];
  for (let i = 0; i < a.length; i++) {
    for (let j = Math.max(0, i - window); j < Math.min(b.length, i + window + 1); j++) {
      if (!usedB[j] && a[i] === b[j]) {
        usedB[j] = true;
        matchedA.push(a[i]);
        break;
      }
    }
  }
  const m = matchedA.length;
  if (m === 0) return 0;
  const matchedB = [...b].filter((_, j) => usedB[j]);
  const swapped = matchedA.filter((c, i) => c !== matchedB[i]).length / 2;
  const jaro = (m / a.length + m / b.length + (m - swapped) / m) / 3;
  let prefix = 0;
  while (prefix < 4 && prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix += 1;
  return jaro + prefix * 0.1 * (1 - jaro);
}
