/**
 * Organisation names as the records spell them, made comparable. "McMan Youth, Family And
 * Community Services Association" and "MCMAN YOUTH FAMILY & COMMUNITY SERVICES ASSOC." give the
 * same key. The original spelling is always kept beside the key: this is for matching, never
 * for display.
 */

/** Words that say what legal form an organisation has. Dropped from the key, kept as evidence it is one. */
const LEGAL = new Map<string, string>([
  ...["LTD", "LIMITED", "LTEE", "LIMITEE", "LTE"].map((w) => [w, "LTD"] as const),
  ...["INC", "INCORPORATED", "INCORPOREE"].map((w) => [w, "INC"] as const),
  ...["CORP", "CORPORATION"].map((w) => [w, "CORP"] as const),
  ...["CO", "COMPANY"].map((w) => [w, "CO"] as const),
  ...["LLP", "LP", "ULC", "PLC", "LLC", "GMBH", "PC"].map((w) => [w, w] as const),
]);

const SAME = new Map<string, string>([
  ["ASSOC", "ASSOCIATION"],
  ["ASSN", "ASSOCIATION"],
  ["SOC", "SOCIETY"],
  ["CTR", "CENTRE"],
  ["CENTER", "CENTRE"],
  ["UNIV", "UNIVERSITY"],
  ["DIV", "DIVISION"],
  ["DIST", "DISTRICT"],
  ["DEPT", "DEPARTMENT"],
  ["GOVT", "GOVERNMENT"],
  ["SVCS", "SERVICES"],
  ["SERV", "SERVICES"],
  ["SERVICE", "SERVICES"],
  ["MGMT", "MANAGEMENT"],
  ["INTL", "INTERNATIONAL"],
  ["TECH", "TECHNOLOGY"],
  ["TECHNOLOGIES", "TECHNOLOGY"],
  ["SOLUTION", "SOLUTIONS"],
  ["ENG", "ENGINEERING"],
  ["CDA", "CANADA"],
  ["AB", "ALBERTA"],
  ["ALTA", "ALBERTA"],
  ["ST", "SAINT"],
  ["NO", "NUMBER"],
  ["BD", "BOARD"],
]);

const STOP = new Set(["THE", "OF", "AND", "FOR", "IN", "AT", "TO", "A", "LA", "LE", "DE", "DU", "DES", "ET"]);

/** Offices inside a public body that cheques are addressed to. */
const MAILROOM = new Set(["FINANCE", "FINANCIAL", "SERVICES", "BRANCH", "TREASURY", "SECTION", "ACCOUNTING", "ACCOUNTS", "RECEIVABLE", "DEPARTMENT", "OFFICE", "RESEARCH", "GOVERNORS", "BOARD", "CORPORATE"]);

export interface NameParts {
  /** Meaningful words, in order, after the replacements above. */
  words: string[];
  /** Legal forms found, canonical ("LTD", "INC"…). */
  legal: string[];
  /** Words joined: the exact-match key. */
  key: string;
  /** Digit groups in the name. Two names with different numbers are different ("1372860 Alberta"). */
  numbers: string[];
}

export function tokens(raw: string): string[] {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/['’`]/g, "")
    .replace(/&/g, " AND ")
    .replace(/\b(?:[A-Z]\.){2,}/g, (m) => m.replace(/\./g, "")) // "L.L.P." → "LLP"
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

export function nameParts(raw: string): NameParts {
  // "123 Alberta Ltd. o/a Pretend Cleaning": the legal name comes first and is the one other
  // records use, so the key is the part before. A bracketed note ("(ACDS)", "(East)") and a
  // "c/o" line are about the name, not part of it.
  const legalName =
    raw
      .replace(/\s*\((?!.*\().*?\)\s*$/, " ")
      .split(/\b(?:o\/?a|d\/?b\/?a|operating as|doing business as|t\/?a|t\/n of|trade ?name of|c\/o)\b/i)[0]
      .trim() || raw;
  const legal: string[] = [];
  const words: string[] = [];
  for (const token of tokens(legalName)) {
    const form = LEGAL.get(token);
    // "CO" and "PC" are only legal forms at the end; elsewhere they are part of the name.
    if (form) legal.push(form);
    else if (!STOP.has(token)) words.push(SAME.get(token) ?? token);
  }
  let kept = words.length ? words : tokens(legalName);
  // "CITY OF EDMONTON FINANCE BRANCH TREASURY SECTION" is where the cheque goes, not who gets it.
  if (/^(?:CITY|TOWN|VILLAGE|COUNTY|UNIVERSITY)$/.test(kept[0] ?? "") && kept.length > 2) {
    while (kept.length > 2 && MAILROOM.has(kept[kept.length - 1])) kept = kept.slice(0, -1);
  }
  return { words: kept, legal, key: kept.join(" "), numbers: kept.filter((w) => /^\d+$/.test(w)) };
}

/** "T5J 3G3", "t5j3g3" → "T5J3G3"; null when it isn't a Canadian postal code. */
export function postalCode(raw: string): string | null {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return /^[A-Z]\d[A-Z]\d[A-Z]\d$/.test(cleaned) ? cleaned : null;
}

const FORMS: Record<string, string> = { LTD: "Ltd.", INC: "Inc.", CORP: "Corp.", CO: "Co.", LLP: "LLP", LP: "LP", ULC: "ULC", LLC: "LLC" };
const LOWER = new Set(["of", "the", "and", "for", "in", "at", "to", "on", "de", "du", "des", "la", "le", "et"]);

/**
 * A name as the screens print it. The files shout ("CITY OF EDMONTON FINANCE BRANCH TREASURY
 * SECTION"), so capitals are calmed and the mailroom dropped. The exact spelling is always kept
 * and shown on the organisation's page.
 */
export function displayName(raw: string): string {
  let words = raw.replace(/\s+/g, " ").trim().split(" ");
  if (/^(?:CITY|TOWN|VILLAGE|COUNTY|UNIVERSITY)$/i.test(words[0]) && /^of$/i.test(words[1] ?? "") && words.length > 3) {
    while (words.length > 3 && MAILROOM.has(words[words.length - 1].toUpperCase())) words = words.slice(0, -1);
  }
  const name = words.join(" ");
  if (name !== name.toUpperCase()) return name.replace(/\b(?:Llp|Lp|Ulc|Llc|[BCDFGHJKLMNPQRSTVWXZ][bcdfghjklmnpqrstvwxz]{2})\b(?!\.)/g, (m) => (m === "Ltd" ? m : m.toUpperCase())); // "Mnp Llp"
  if (words.length === 1 && name.length <= 5) return name; // "NICE", "ATCO": more often initials than a word
  return words
    .map((word, i) => {
      if (/^\([A-Z]{2,6}\)[.,]?$/.test(word)) return word; // "(FRIAA)"
      const bare = word.replace(/[.,]/g, "");
      if (FORMS[bare]) return FORMS[bare] + (word.endsWith(",") ? "," : "");
      if (/\d/.test(word) || /^[^AEIOUY]{2,4}$/.test(bare) || /^(?:[A-Z]\.){2,}$/.test(word)) return word; // "MNP", "Y.M.C.A."
      const lower = word.toLowerCase();
      return i > 0 && LOWER.has(lower) ? lower : lower.replace(/(^|[-/('’])([a-zà-ÿ])/g, (_, before: string, letter: string) => before + (before === "’" || before === "'" ? letter : letter.toUpperCase()));
    })
    .join(" ");
}
