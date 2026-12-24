import { EVERY_DEPARTMENT, type Lead, type Luck, type RuleId } from "./leads.ts";

/**
 * What each pattern is, in plain words, with everything a fair reader needs beside it: the exact
 * test, why anyone should care, the ordinary reasons it happens, and what record would settle it.
 * The screens print these; none of it is written per lead, so every organisation gets the same
 * words. The question is always put to the department, because the department made the choice.
 */
export interface Citation {
  title: string;
  url: string;
  quote?: string;
  /** "page": the words were read on the page or document itself; "search": seen only in search results. */
  seen: "page" | "search";
  on: string;
}

export interface Rule {
  id: RuleId;
  name: string;
  /** The test, exactly as it runs. */
  test: string;
  why: string;
  ordinary: string[];
  /** Records that would answer the question, in words that can go into an access request. */
  ask: string[];
  citations: Citation[];
}

const ON = "2026-12-23";

const POLICY: Citation = {
  title: "Alberta Procurement and Sole-Sourcing Policy (in force since April 1, 2015), section 6",
  url: "http://sole-source.dataservices.alberta.ca/web/procurement_policy.pdf",
  quote: "Except where a Trade Exception applies, a Department must not Sole-source (a) services valued at $10,000 or more but less than $75,000",
  seen: "page",
  on: ON,
};
const DISCLOSURE_PAGE: Citation = {
  title: "Sole-source service contracts, Government of Alberta",
  url: "https://www.alberta.ca/sole-source-contracts",
  quote: "Procurements indicating ‘z’ in the data table, in column 'Permitted situations' have been sole-sourced outside of the above situations.",
  seen: "page",
  on: ON,
};
const ONLY_SUPPLIER: Citation = { ...DISCLOSURE_PAGE, quote: "where it can be demonstrated that only one supplier is able to meet the requirements of a procurement" };
const URGENCY: Citation = { ...DISCLOSURE_PAGE, quote: "where an unforeseeable situation of urgency exists" };
const FRAMEWORK: Citation = {
  title: "Alberta Procurement Accountability Framework, January 2026, section 3.1.3",
  url: "https://open.alberta.ca/dataset/715c0e80-cdcb-462d-8d23-88fb59fe18c9/resource/6a03bc90-c98d-4917-a0ac-31858ef569d5/download/sartr-procurement-accountability-framework-2026.pdf",
  quote: "a procurement should not be structured in a manner to circumvent a trade agreement, including contract-splitting.",
  seen: "page",
  on: ON,
};
const AUDITOR_2014: Citation = {
  title: "Auditor General of Alberta, October 2014, quoting a Health department policy revised in November 2011 on what counts as avoiding the rules",
  url: "https://www.oag.ab.ca/wp-content/uploads/2020/05/HE-EC-MA_PA_Oct2014_Various_Dept_Contracting.pdf",
  quote: "issuing a series of contracts that relate to the same project and awarded to the same contractor; issuing a series of amendments that result in the total contract amount being $75,000 or greater",
  seen: "page",
  on: ON,
};
const OMBUD_SPLITS: Citation = {
  title: "Office of the Procurement Ombud (federal), 2016-17 review of suspected contract splitting",
  url: "https://opo-boa.gc.ca/praapp-prorev/2016-2017/ecnc-rncc-eng.html",
  seen: "search",
  on: ON,
};
const ONE_FLAG: Citation = {
  title: "World Bank Policy Research Working Paper 5243, on how weak single red flags are",
  url: "https://ideas.repec.org/p/wbk/wbrwps/5243.html",
  seen: "search",
  on: ON,
};

/** What findLeads() never looks at, for the five tests that share the same exclusions. */
const LEFT_OUT = "Left out: public bodies, human-services contracts, suppliers whose names we withhold, and contracts under exceptions a to f, j and k, where no competition is expected.";

export const RULES: Record<RuleId, Rule> = {
  "outside-rules": {
    id: "outside-rules",
    name: "Given outside the listed exceptions",
    test: "The province itself marked the contract “z”: no competition, and none of the twelve situations where its own page says that is permitted. Public bodies and human-services contracts are left out.",
    why: "Alberta's policy says a department must not give a service contract of $10,000 to $75,000 without competition unless a listed exception applies, and only a deputy minister may approve one. From $75,000 the trade agreements expect one too. “z” is the government's own label for contracts that fit none of its exceptions.",
    ordinary: [
      "The contract continues work that was properly tendered years ago, and changing supplier part-way would cost more.",
      "It was an emergency, such as the 2016 Fort McMurray wildfire, and the form was marked “z” instead of “h”.",
      "It was approved under another rule that the twelve letters don't cover, such as a shared purchasing agreement.",
      "Whoever filled in the form picked “z” when another letter fitted.",
    ],
    ask: ["The written justification for sole-sourcing, and the deputy minister's approval.", "The Contract Review Committee's minutes and decision on the contract.", "Any earlier tender, award notice or agreement that the contract continues."],
    citations: [DISCLOSURE_PAGE, POLICY],
  },
  split: {
    id: "split",
    name: "Several contracts that together pass $75,000",
    test: `Two or more contracts from one department to one vendor, each from $10,000 to just under $75,000, starting within 90 days of the first, with the same reason for no competition and at least a third of the telling words in their descriptions in common, that add up to $75,000 or more. ${LEFT_OUT} Also left out: amendments, follow-on numbers, rows that look entered twice, lines with different site or circuit IDs, confidential work (its descriptions can't show whether two jobs are one), and any group beside another contract of $75,000 or more within 90 days, with the same supplier for similar work.`,
    why: "From $10,000 a department needs a listed exception; from $75,000 it must also open the work to everyone unless one applies. Breaking one job into parts keeps each part under the line. Alberta's 2026 framework says a purchase should not be split to get around a trade agreement, and a Health department policy from 2011 listed the same thing as avoiding the rules.",
    ordinary: [
      "The jobs really are separate: one installation per site, one course per office.",
      "A second need came up that nobody could have known about at the first contract.",
      "Search results say the federal Procurement Ombud looked into 51 suspected splits in 2016-17 and confirmed one.",
    ],
    ask: ["The statement of work for each contract, and the request that started it, with its date.", "Emails and memos that discuss the contracts together.", "The Contract Review Committee's minutes and decision on each."],
    citations: [FRAMEWORK, AUDITOR_2014, OMBUD_SPLITS],
  },
  grew: {
    id: "grew",
    name: "Grew past the limit, or more than doubled",
    test: `A contract given without competition whose amendments took it from under $75,000 to over it, or more than doubled it by at least $100,000. Only contracts whose original row is in the file, and only once per number. ${LEFT_OUT}`,
    why: "The $75,000 limit counts amendments and renewals. An amendment can take a contract past it, or double its size, without a new competition.",
    ordinary: [
      "The extensions were options written into the original contract.",
      "The job turned out bigger, as it often does in emergencies and building work.",
      "Standing arrangements, such as wildfire crews, start with a base amount and grow with the season.",
    ],
    ask: ["The original contract, with any option years or ceilings.", "The approval form for each amendment, with the reason given.", "Emails and memos about holding a new competition instead."],
    citations: [POLICY, AUDITOR_2014],
  },
  "only-supplier-again": {
    id: "only-supplier-again",
    name: "“Only one supplier can do it”, again and again",
    test: `Five or more new contracts in three fiscal years from one department to one vendor, all marked “g” (only one supplier is able to meet the requirements), worth $250,000 or more together. ${LEFT_OUT}`,
    why: "“Only one supplier” may be true. Said this often about the same supplier, it is worth knowing how the department checks that nobody else can do the work.",
    ordinary: [
      "The supplier runs the only power network, venue or event there is.",
      "Software and equipment can usually be licensed or serviced only by the company that makes them.",
      "Specialised crews or labs may truly have no equal nearby.",
      "The department may post a notice first, asking whether anyone else can do it.",
    ],
    ask: ["The written justification that no other supplier could do it, for each contract.", "Any advance notice posted to test the market, and the replies.", "Any plan or memo about depending on one supplier."],
    citations: [ONLY_SUPPLIER, ONE_FLAG],
  },
  "urgent-again": {
    id: "urgent-again",
    name: "“Unforeseeable urgency”, more than once",
    test: `Three or more new contracts in three fiscal years from one department to one vendor, all marked “h” (an unforeseeable situation of urgency), at three or more separate times. A contract that starts within 60 days of the last one counted is the same time. ${LEFT_OUT}`,
    why: "When one supplier is called in as an emergency several times, it is fair to ask whether each need could have been planned for.",
    ordinary: ["A single long emergency, such as the pandemic or a bad fire year, can need many contracts.", "Each contract may answer a different emergency."],
    ask: ["The written justification for each contract, saying what the emergency was and when the department learned of it.", "Any memo about setting up a standing offer after the first."],
    citations: [URGENCY],
  },
  "urgent-long": {
    id: "urgent-long",
    name: "Urgent, and planned to run more than a year",
    test: `A new contract of $50,000 or more marked “h” (an unforeseeable situation of urgency) whose own dates run longer than 366 days. When a department gave such contracts to five or more suppliers with the same end month, that is one question about the department. ${LEFT_OUT}`,
    why: "The urgency exception covers what can't wait for a competition. A contract set up from the start to run for years leaves time to hold one.",
    ordinary: ["Crews or equipment for recurring emergencies are often booked for several seasons.", "The end date may be an outer limit, with the work done in weeks."],
    ask: ["The written justification for each contract, including how its end date was set.", "Any plan or schedule for a competition to replace it."],
    citations: [URGENCY],
  },
  "under-the-line": {
    id: "under-the-line",
    name: "Bunched just under $75,000",
    test: "Counts new contracts within $5,000 below $75,000 and within $5,000 above it, leaving out exactly $70,000, $75,000 and $80,000. Shown when the split is so uneven that chance would give it less than once in twenty tries, after allowing for every department tested. Left out: human-services contracts, and contracts under exceptions a to f, j and k, where no competition is expected at any size.",
    why: "At $75,000 a service contract must normally be opened to competition. Contracts over $75,000 that were tendered aren't in this list, so somewhat fewer above the line is expected. The test allows for 55 in 100 below.",
    ordinary: [
      "Departments know the limit and may shape a project to what they can buy quickly, which can be sensible.",
      "Suppliers know it too, and quote to fit.",
      "It says something about how the limit works. It can't say that any one contract was wrong.",
    ],
    ask: ["Any guidance to departments' staff on contracts near $75,000.", "Any report or review of how contract values fall around $75,000."],
    citations: [POLICY, FRAMEWORK],
  },
};

export const dollars = (value: number) => {
  const whole = value / 100;
  const size = Math.abs(whole);
  const format = (n: number, unit: string) => `$${n.toLocaleString("en-CA", { maximumFractionDigits: n < 10 ? 2 : 1 })}${unit}`;
  const text = size >= 999_950_000 ? format(size / 1e9, " billion") : size >= 1_000_000 ? format(size / 1e6, " million") : `$${Math.round(size).toLocaleString("en-CA")}`;
  return whole < 0 ? `−${text}` : text;
};

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-CA")} ${n === 1 ? one : many}`;

/** The department that runs the sole-source list, for questions about all of them at once. */
export const LIST_KEEPER = "Service Alberta and Red Tape Reduction";

/** alberta.ca/ministries on 2026-12-23. A department not on it has been renamed, merged or split. */
const MINISTRIES = new Set(
  "Advanced Education|Affordability and Utilities|Agriculture and Irrigation|Arts, Culture and Status of Women|Assisted Living and Social Services|Children and Family Services|Communications and Public Engagement|Education and Childcare|Energy and Minerals|Environment and Protected Areas|Executive Council|Forestry and Parks|Hospital and Surgical Health Services|Indigenous Relations|Infrastructure|Jobs, Economy, Trade and Immigration|Justice|Mental Health and Addiction|Municipal Affairs|Primary and Preventative Health Services|Public Safety and Emergency Services|Public Service Commission|Service Alberta and Red Tape Reduction|Technology and Innovation|Tourism and Sport|Transportation and Economic Corridors|Treasury Board and Finance".split("|"),
);
export const COORDINATORS = { label: "Access to Information Coordinator directory", url: "https://www.alberta.ca/lookup/find-an-ati-coordinator.aspx" };
export const isFormer = (buyer: string) => buyer !== EVERY_DEPARTMENT && !MINISTRIES.has(buyer);
export const FORMER = "This department has since been renamed or split up. Ask the Access to Information Coordinator directory who holds its files now.";

type Rows = { buyer: string; number: string; start: string; reason: string }[];

/** The rule's ordinary reasons, and any that these rows themselves point to. */
export function ordinaryFor(rule: RuleId, rows: Rows): string[] {
  const claimed = (rule === "split" || rule === "grew") && rows.every((r) => r.reason !== "z");
  return claimed ? ["The department had already claimed an exception, which applies at any amount.", ...RULES[rule].ordinary] : RULES[rule].ordinary;
}

/** What chance alone would give, beside what the test found. When luck does as well, the count itself says nothing. */
export const luckLine = (found: number, { about, from, to }: Luck) =>
  `The same test on shuffled records finds about ${about} (${from}–${to}), ${found <= to ? "as many as here. So the count itself means nothing: read each one on its own rows." : `so some of these ${found} are likely coincidence.`}`;

/** Something known about these very rows that a fair reader needs first. */
export function contextFor(rule: RuleId, rows: Rows): string | null {
  return [older(rule, rows), wildfire(rows)].filter(Boolean).join(" ") || null;
}

function older(rule: RuleId, rows: Rows): string | null {
  const before = rows.filter((r) => r.start < "2015-04-01").length;
  if (before === 0 || !RULES[rule].citations.includes(POLICY)) return null;
  return `${before === rows.length ? (before === 1 ? "This contract" : "These contracts") : `${before} of these rows`} started before the April 2015 policy cited here.`;
}

function wildfire(rows: Rows): string | null {
  const fire = rows.filter((r) => r.buyer === "Municipal Affairs" && /^(?:AEM|RMWB)/i.test(r.number) && r.start >= "2016-05-01" && r.start <= "2016-06-30").length;
  if (fire === 0) return null;
  return `${fire === rows.length ? "These rows" : `${fire} of these rows`} started in May or June 2016 under the emergency agency's numbers, during and just after the Fort McMurray wildfire. That is most likely the emergency they answer.`;
}

/** The question a lead raises, asked of the department. `vendor` is what the screen may call the supplier. */
export function questionFor(lead: Pick<Lead, "rule" | "buyer" | "cents" | "facts" | "yearFrom" | "yearTo">, vendor: string): string {
  const f = lead.facts as Record<string, number>;
  switch (lead.rule) {
    case "outside-rules":
      if (f.onlyAmendments) return `Why did ${lead.buyer} add ${dollars(lead.cents)} to ${f.count === 1 ? "a contract" : plural(f.count, "contract")} with ${vendor} without competition, outside every exception the province lists?`;
      if (f.mixed) return `Why did ${lead.buyer} give or extend ${f.count === 1 ? "a contract" : plural(f.count, "contract")} with ${vendor}, worth ${dollars(lead.cents)} in all, without competition and outside every exception the province lists?`;
      return `Why did ${lead.buyer} give ${vendor} ${f.count === 1 ? "a contract" : plural(f.count, "contract")} worth ${dollars(lead.cents)} without competition, outside every exception the province lists?`;
    case "split":
      if (f.times > 1) return `${f.times === 2 ? "Twice" : f.times === 3 ? "Three times" : `${f.times} times`}, ${lead.buyer} gave ${vendor} contracts close together that pass $75,000 when added up (${f.count} contracts, ${dollars(lead.cents)} over ${f.times === 2 ? "both" : "all these"} times). Were they really separate jobs?`;
      return `Were these ${plural(f.count, "contract")} from ${lead.buyer} to ${vendor}, each under $75,000 and ${dollars(lead.cents)} together, really separate jobs?`;
    case "grew":
      return `Why did ${f.count === 1 ? "a contract" : plural(f.count, "contract")} from ${lead.buyer} to ${vendor} grow from ${dollars(f.originalCents)} to ${dollars(f.originalCents + f.addedCents)} without a new competition?`;
    case "only-supplier-again":
      return `How does ${lead.buyer} know that only ${vendor} could do the work in ${f.count} contracts over three years?`;
    case "urgent-again":
      return `What made contracts from ${lead.buyer} to ${vendor} unforeseeably urgent ${f.occasions} separate times?`;
    case "urgent-long":
      if (f.suppliers) return `Why did ${lead.buyer} give ${f.suppliers} suppliers urgent contracts set to run for up to ${Math.round(f.days / 30.4)} months?`;
      return `Why ${f.count === 1 ? "was an urgent contract" : `were ${plural(f.count, "urgent contract")}`} from ${lead.buyer} to ${vendor} set to run for up to ${Math.round(f.days / 30.4)} months?`;
    case "under-the-line":
      return `Why do ${f.below} contracts given without competition sit just under $75,000, and only ${f.above} just over it${lead.buyer === EVERY_DEPARTMENT ? ", across every Alberta department" : ` at ${lead.buyer}`}?`;
  }
}

/** The province's letters for why there was no competition, in its own order and shortened wording. */
export const REASONS: Record<string, string> = {
  a: "From a philanthropic institution, prison labour or persons with disabilities",
  b: "From a public body or non-profit organisation",
  c: "Representation or promotion outside Alberta",
  d: "Health services and social services",
  e: "On behalf of an entity the trade agreement doesn't cover",
  f: "Sporting or convention facility with a conflicting commercial agreement",
  g: "Only one supplier is able to meet the requirements",
  h: "An unforeseeable situation of urgency",
  i: "Confidential or privileged",
  j: "Lawyers and notaries",
  k: "Treasury services",
  l: "No bids were received when it was tendered",
  z: "Outside every listed situation",
};
