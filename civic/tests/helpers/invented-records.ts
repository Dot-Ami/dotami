import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Role } from "../../lib/roles/rules.ts";

/**
 * A tiny set of government-shaped files in which every organisation, person, department and
 * contract is invented, with known patterns planted in it. Tests build a database from it, so
 * they never need (or touch) the real records, and no real name appears next to a planted pattern.
 */
type Row = Record<string, string | number>;

const csv = (columns: string[], rows: Row[]) => [columns, ...rows.map((r) => columns.map((c) => r[c] ?? ""))].map((cells) => cells.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\r\n") + "\r\n";

const GRANT = ["Ministry", "BUName", "Recipient", "Program", "Amount", "Lottery", "PaymentDate", "FiscalYear", "DisplayFiscalYear"];
const SOLE = ["department", "vendor", "vendorStreet", "vendorCity", "vendorPostalCode", "startDate", "endDate", "contractAmount", "contractNumber", "contractServices", "permittedSituations", "fiscalYear", "special"];
const FEDERAL = ["reference_number", "procurement_id", "vendor_name", "contract_date", "description_en", "original_value", "amendment_value", "contract_value", "instrument_type", "solicitation_procedure", "number_of_bids", "owner_org", "owner_org_title", "reporting_period", "comments_en"];

/** Private people in the invented files. None of these may ever reach a database. */
export const PEOPLE = ["ZEPHYRINE QUILLFEATHER", "TOBIAS WIMPLETHORPE", "MARGOLOTTA PENNYWHISK", "OSWIN BRACKLETHWAITE"];

/** Reads like a person, but was paid too much to be counted as one: kept apart, and never named either. */
export const UNPLACED = "HORATIUS VANDERMOLE";

/** An invented person whose own corporation was paid: findable as a firm, never in a ranked list. */
export const PERSON_FIRM = "PERPETUA GLIMMERSTONE";

export const EXAMPLES = "Examples and Samples";
export const TESTING = "Testing";

const grant = (Recipient: string, Program: string, Amount: string, year = 2025, Ministry = EXAMPLES.toUpperCase()): Row => ({ Ministry, Recipient, Program, Amount, PaymentDate: `${year}-06-01`, DisplayFiscalYear: `${year} - ${year + 1}` });

export const GRANTS: Row[] = [
  grant("INVENTED LEARNING SOCIETY", "MADE-UP LITERACY", "250000.00"),
  grant("INVENTED LEARNING SOCIETY", "MADE-UP LITERACY", "-50000.00"),
  grant("Invented Learning Society", "MADE-UP LITERACY", "100000.00", 2024),
  grant("TOWN OF NOWHERE", "PRETEND ROADS", "900000.50"),
  grant("", "POOLED PRETEND BILLINGS", "5000000.00"),
  // a kind of funding typed where a name should be: nobody is named
  grant("BASE INSTRUCTION - SB", "PRETEND ROADS", "30000.00"),
  grant(`${PERSON_FIRM} PROFESSIONAL CORPORATION`, "PRETEND SETTLEMENTS", "3000000.00"),
  grant(UNPLACED, "PRETEND SETTLEMENTS", "150000.00"),
  // moved from one part of the government to another
  grant("ALBERTA SCHOOL FOUNDATION FUND", "PRETEND TRANSFERS", "700000.00"),
  grant("SMALLISH EXAMPLE CLUB", "PRETEND SPORTS", "400.00"),
  ...PEOPLE.map((name) => grant(name, "IMAGINARY SCHOLARSHIP", "2500.00")),
  grant("INVENTED LEARNING SOCIETY", "UNREADABLE", "not a number"),
  // The newest year, still being paid out.
  grant("INVENTED LEARNING SOCIETY", "MADE-UP LITERACY", "10000.00", 2026),
];

let row = 0;
const sole = (vendor: string, contractNumber: string, dollars: number, startDate: string, endDate: string, permittedSituations: string, extra: Row = {}): Row => {
  row += 1;
  const [month, , year] = startDate.split("/").map(Number);
  return { department: EXAMPLES, vendor, vendorStreet: `${row} Pretend Street`, vendorCity: "Nowhere", vendorPostalCode: "T0T 0T0", startDate: `${startDate} 12:00:00 AM`, endDate: `${endDate} 12:00:00 AM`, contractAmount: dollars.toFixed(2), contractNumber, contractServices: "Pretend services", permittedSituations, fiscalYear: month >= 4 ? year : year - 1, special: "False", ...extra };
};

export const CONTRACTS: Row[] = [
  // outside-rules, once
  sole("Fabricated Software Inc.", "EX100001", 500000, "5/1/2024", "4/30/2025", "z", { contractServices: "Pretend licences" }),
  // split: two parts of one job, 30 days apart
  sole("Makebelieve Painting Ltd.", "EX200001", 60000, "6/1/2024", "8/1/2024", "g", { contractServices: "Painting hallway murals north wing" }),
  sole("Makebelieve Painting Ltd.", "EX200002", 55000, "7/1/2024", "9/1/2024", "g", { contractServices: "Painting hallway murals south wing" }),
  // not split: the same shape for unrelated work
  sole("Unrelated Jobs Ltd.", "EX210001", 60000, "6/1/2024", "8/1/2024", "g", { contractServices: "Window cleaning" }),
  sole("Unrelated Jobs Ltd.", "EX210002", 55000, "7/1/2024", "9/1/2024", "g", { contractServices: "Translation of brochures" }),
  // grew: from under the line to far over it
  sole("Growing Example Corp.", "EX300001", 70500, "4/15/2023", "3/31/2024", "g", { contractServices: "Pretend study" }),
  sole("Growing Example Corp.", "EX300001(a)", 200000, "9/1/2023", "3/31/2025", "g", { contractServices: "Pretend study, more" }),
  // only-supplier-again: five in two years
  ...[1, 2, 3, 4, 5].map((n) => sole("Singular Widgets Inc.", `EX40000${n}`, 90000 + n * 1000, `${n + 3}/1/2024`, "3/31/2025", "g", { contractServices: `Widget kind ${"abcde"[n - 1].repeat(5)}` })),
  // urgent-again: three, a season apart
  ...[1, 2, 3].map((n) => sole("Pretend Pumps Ltd.", `EX50000${n}`, 20000, `${n * 3 + 2}/1/2024`, "12/31/2024", "h", { contractServices: "Pumping" })),
  // not urgent-again: three contracts for one flood
  ...[1, 2, 3].map((n) => sole("Same Flood Ltd.", `EX52000${n}`, 20000, `5/${n * 5}/2024`, "6/30/2024", "h", { contractServices: "Sandbags" })),
  // not urgent-again: one contract and its amendments, numbered the way Health does
  sole("Single Emergency Ltd.", "EX510001", 20000, "5/1/2024", "12/31/2024", "h"),
  sole("Single Emergency Ltd.", "EX510001a", 20000, "6/1/2024", "12/31/2024", "h"),
  sole("Single Emergency Ltd.", "EX510001a", 21000, "7/1/2024", "12/31/2024", "h"),
  sole("Single Emergency Ltd.", "EX510001_01", 22000, "8/1/2024", "12/31/2024", "h"),
  // urgent-long
  sole("Lengthy Example LLP", "EX600001", 150000, "5/1/2024", "4/30/2027", "h"),
  // urgent-long, but one programme: five suppliers with the same end month are one question about the department
  ...["Alpha", "Beta", "Gamma", "Delta", "Epsilon"].map((n, i) => sole(`${n} Example Aviation Ltd.`, `TS60000${i}`, 90000, "5/1/2024", "10/31/2026", "h", { department: TESTING, contractServices: "Pretend standby" })),
  // never flagged: lawyers, a public body, human services, a non-profit code
  sole("Imaginary Law LLP", "EX700001", 74000, "5/1/2024", "6/1/2024", "j"),
  sole("Imaginary Law LLP", "EX700002", 74000, "6/1/2024", "7/1/2024", "j"),
  sole("Town of Nowhere", "EX710001", 800000, "5/1/2024", "6/1/2025", "z"),
  sole("Invented Learning Society", "EX720001", 800000, "5/1/2024", "6/1/2025", "z", { special: "True" }),
  // a private person hired directly, and a business that carries its owner's name
  sole(PEOPLE[0], "EX800001", 30000, "5/1/2024", "6/1/2024", "z", { contractServices: "Advice from Zephyrine" }),
  sole(`${PEOPLE[1]} o/a Whimsical Day Home`, "EX810001", 30000, "5/1/2024", "6/1/2024", "g"),
  // one contract entered twice: the words differ a little, so it is marked and not added up
  sole("Twice Entered Example Ltd.", "EX830001", 40000, "5/1/2024", "6/1/2024", "g", { contractServices: "Pretend survey of the bridge" }),
  sole("Twice Entered Example Ltd.", "EX830001", 40000, "5/1/2024", "6/1/2024", "g", { contractServices: "Pretend survey of the bridge." }),
  // an exact repeat, and a row with no readable amount
  sole("Fabricated Software Inc.", "EX100001", 500000, "5/1/2024", "4/30/2025", "z", { contractServices: "Pretend licences", vendorStreet: "1 Pretend Street" }),
  { ...sole("Fabricated Software Inc.", "EX100009", 1, "5/1/2024", "4/30/2025", "g"), contractAmount: "unknown" },
  // bunched just under $75,000: twenty below, two above, all different vendors
  ...Array.from({ length: 20 }, (_, n) => sole(`Bunched Example ${n + 101} Ltd.`, `TS9000${10 + n}`, 74000 + n * 13, "5/1/2024", "6/1/2024", "g", { department: TESTING, contractServices: "Pretend review" })),
  ...Array.from({ length: 2 }, (_, n) => sole(`Bunched Example ${n + 201} Ltd.`, `TS9100${10 + n}`, 76000 + n * 13, "5/1/2024", "6/1/2024", "g", { department: TESTING, contractServices: "Pretend review" })),
];

const FEDERAL_ROWS: Row[] = [
  { procurement_id: "FED-1", vendor_name: "Fabricated Software Inc.", contract_date: "2024-05-01", description_en: "Pretend licences", original_value: "100000", contract_value: "100000", instrument_type: "C", solicitation_procedure: "OB", number_of_bids: "3", owner_org: "ex", owner_org_title: "Pretend Canada | Canada imaginaire", reporting_period: "2024-2025-Q1" },
  { procurement_id: "FED-1", vendor_name: "Fabricated Software Inc.", contract_date: "2024-05-01", description_en: "Pretend licences", original_value: "100000", amendment_value: "50000", contract_value: "150000", instrument_type: "A", solicitation_procedure: "OB", number_of_bids: "3", owner_org: "ex", owner_org_title: "Pretend Canada | Canada imaginaire", reporting_period: "2024-2025-Q3" },
  // the same contract, reported again under another spelling of the supplier
  { procurement_id: "FED-1", vendor_name: "FABRICATED SOFTWARE INC", contract_date: "2024-05-01", description_en: "Pretend licences", original_value: "100000", amendment_value: "50000", contract_value: "150000", instrument_type: "A", solicitation_procedure: "OB", number_of_bids: "3", owner_org: "ex", owner_org_title: "Pretend Canada | Canada imaginaire", reporting_period: "2024-2025-Q2" },
  // paid by card: each quarter is its own money under one number
  ...[["2024-04-04", "2024-2025-Q1"], ["2024-07-05", "2024-2025-Q2"]].map(([contract_date, reporting_period]) => ({ procurement_id: "FED-4", vendor_name: "Quarterly Cards Ltd.", contract_date, original_value: "20000", contract_value: "20000", instrument_type: "C", owner_org: "ex", owner_org_title: "Pretend Canada | Canada imaginaire", reporting_period, comments_en: "Acquisition card transaction(s) against a contractual arrangement." })),
  { procurement_id: "FED-2", vendor_name: "Fabricated Software Inc.", contract_date: "2024-05-01", contract_value: "9000000", instrument_type: "SOSA", owner_org: "ex", owner_org_title: "Pretend Canada | Canada imaginaire", reporting_period: "2024-2025-Q1" },
  // a company only Ottawa has paid, with the amendment listed before the contract it amends
  ...["A", "C"].map((instrument_type) => ({ procurement_id: "FED-3", vendor_name: "Faraway Federal Ltd.", contract_date: "2024-05-01", description_en: "Pretend survey", original_value: "20000", contract_value: instrument_type === "A" ? "35000" : "20000", instrument_type, solicitation_procedure: "OB", number_of_bids: "2", owner_org: "ex", owner_org_title: "Pretend Canada | Canada imaginaire", reporting_period: "2024-2025-Q1" })),
];

const MLAS = ["Date file created", '"2030-Jan-01 00:00:00 -07:00"', "", '"Constituency Number","Constituency Name","MLA Title","MLA First Name","MLA Middle Names","MLA Last Name","Caucus","Phone Number","Phone Number","Email"', '"01","Nowhere-East (invented)","","Wilhelmina","","Fictionworth","Example Party","555-0100","555-0199","nowhere.east@example.invalid"', '"02","Nowhere-West (invented)","","Fictional","","Member","Example Party","555-0101","","nowhere.west@example.invalid"'].join("\r\n");

/** Invented office holders, as pipeline/fetch.ts leaves them. The first held office around the planted contracts. */
const office = (person: string, given: string, surname: string, over: Partial<Role>): Role => ({
  person: `ab-offices:${person}`, source: "ab-offices", given, surname, office: "Member of the Legislative Assembly (MLA)", body: "Legislative Assembly of Alberta", place: "Nowhere-East (invented)", kind: "assembly",
  start: "2019-04-16", startIs: "started", end: null, endIs: "current", url: "https://www.assembly.ab.ca/", ...over,
});
export const OFFICES: Role[] = [
  office("9001", "Wilhelmina", "Fictionworth", {}),
  office("9001", "Wilhelmina", "Fictionworth", { office: "Minister of Examples and Samples", body: "Government of Alberta", place: null, kind: "cabinet", start: "2023-06-09", end: "2024-06", endIs: "ended" }),
  office("9002", "Barnabas Q.", "Notreal Makebelieve", { office: "Minister of Examples and Samples", body: "Government of Alberta", place: null, kind: "cabinet", start: "2024-06" }),
  office("9002", "Barnabas Q.", "Notreal Makebelieve", { office: "Minister of Pretend Public Services", body: "Government of Alberta", place: null, kind: "cabinet", start: "2025-02-03" }),
  // left office before the money records start, so never kept
  office("9003", "Longago", "Formerly", { start: "2004-11-22", end: "2012-04-23", endIs: "ended" }),
  // the same name as the first, from another list: perhaps another person
  { ...office("", "Wilhelmina", "Fictionworth", { office: "School trustee", body: "Pretend School Division", place: "Ward 1", kind: "trustee", start: "2025-10", startIs: "elected", endIs: "listed" }), person: "ab-trustees-2025:pretend-1", source: "ab-trustees-2025" },
];

/** Supplier payments, the way the Blue Book lists them: a title line, then payee, amount and department. */
export const PAYMENTS: [string, number, string][] = [
  ["FABRICATED SOFTWARE INC", 640000.25, EXAMPLES],
  ["FABRICATED SOFTWARE INC", 20000, TESTING],
  ["TENDERED & PRETEND ROADS LTD", 1250000, EXAMPLES],
  [`WHIMSICAL DAY HOME TRADE NAME OF ${PEOPLE[2]}`, 15000, EXAMPLES],
  [PEOPLE[3], 48000, EXAMPLES],
  // the way the province lists a program when it withholds who was paid
  ["COMMUNITY ACCESS SUPPORT PROGRAM", 9000000, EXAMPLES],
  ["SUNDRY, OTHER VENDORS BELOW $10,000", 33000.5, EXAMPLES],
];

/** The smallest .xlsx that is still one: a zip, not compressed, holding the text list and one sheet. */
export function xlsx(rows: (string | number)[][]): Buffer {
  const texts = [...new Set(rows.flat().filter((c): c is string => typeof c === "string"))];
  const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const cell = (c: string | number, x: number, y: number) => `<c r="${"ABCD"[x]}${y + 1}"${typeof c === "string" ? ` t="s"><v>${texts.indexOf(c)}` : `><v>${c}`}</v></c>`;
  const files = {
    "xl/sharedStrings.xml": `<sst>${texts.map((t) => `<si><t>${escape(t)}</t></si>`).join("")}</sst>`,
    "xl/worksheets/sheet1.xml": `<worksheet><sheetData>${rows.map((r, y) => `<row r="${y + 1}">${r.map((c, x) => cell(c, x, y)).join("")}</row>`).join("")}</sheetData></worksheet>`,
  };
  const [bodies, list]: [Buffer[], Buffer[]] = [[], []];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(at, 42);
    bodies.push(local, Buffer.from(name), data);
    list.push(entry, Buffer.from(name));
    at += 30 + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(list.length / 2, 10);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...bodies, ...list, end]);
}

export function writeInventedRecords(dir: string, { before = [] as Row[] } = {}): void {
  mkdirSync(dir, { recursive: true });
  const write = (name: string, text: string) => writeFileSync(path.join(dir, name), text);
  write("ab-grants-2025-26.csv", csv(GRANT, GRANTS));
  write("ab-sole-source.csv", csv(SOLE, [...before, ...CONTRACTS]));
  write("ca-contracts-alberta.csv", csv(FEDERAL, FEDERAL_ROWS));
  write("ab-mlas.csv", MLAS);
  for (const source of new Set(OFFICES.map((o) => o.source))) write(`${source}.json`, JSON.stringify(OFFICES.filter((o) => o.source === source)));
  const period = "For The Year Ended March 31, 2026";
  writeFileSync(path.join(dir, "ab-paid-2025-26.xlsx"), xlsx([["Pretend payments"], ["Reporting Period", "Payee Name", "Amount", "Department"], ...PAYMENTS.map(([payee, amount, department]) => [period, payee, amount, department])]));
}

export const inventedContract = sole;
