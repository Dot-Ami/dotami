import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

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

/** Alberta's non-profit list: a blank line, the headings (one with a stray space), then kind, name, status, date, city, postal code. */
export const NONPROFITS: string[][] = [
  ["Alberta Society", "INVENTED LEARNING SOCIETY", "Active", "2001/02/03", "NOWHERE", "T0T0T0"],
  ["Alberta Society", "INVENTED LEARNING SOCIETY", "Struck", "1980/02/03", "", ""],
  ["Alberta Society", "NEVER PAID GARDENING SOCIETY", "Start", "1999/12/31", "N/A", "T0T0T0"],
  // another body: a society isn't the company of the same name
  ["Alberta Society", "FABRICATED SOFTWARE", "Active", "2010/01/01", "NOWHERE", "T0T0T0"],
  ["Alberta Society", "ENTERED BY MISTAKE SOCIETY", "Deleted", "2020/01/01", "NOWHERE", "T0T0T0"],
];

/**
 * Two years of the federal charity files. Numbers start 0000, which no real charity's does.
 * The learning society is in the grant files too, a church shares its name with another, and one
 * charity is known only from what it gave.
 */
const LEARNING = "000000001RR0001";
const FOUNDATION = "000000002RR0001";
const who = (BN: string, name: string, City: string, Province = "AB", over: Row = {}): Row => ({ BN, Category: "0013", "Sub Category": "0001", Designation: "C", "Legal Name": name, "Account Name": name, "Address Line 1": "1 PRETEND STREET", "Address Line 2": "", City, Province, "Postal Code": "T0T0T0", Country: "CA", ...over });
const books = (BN: string, FPE: string, lines: Row): Row => ({ BN, FPE, "Form ID": "27", "Section Used": "6", "4200": "", "4350": "", "4500": "", "4510": "", "4540": "", "4550": "", "4560": "", "4565": "", "4570": "", "4700": "", "4880": "", "5000": "", "5010": "", "5020": "", "5040": "", "5045": "", "5050": "", "5100": "", ...lines });
const gave = (BN: string, FPE: string, donee: string, name: string, total: string, over: Row = {}): Row => ({ BN, FPE, "Form ID": "27", "#": "1", "Donee BN": donee, "Donee Name": name, Associated: "N", City: "", Province: "", "Total Gifts": total, "Gifts in Kind": "", ...over });
export const CHARITIES: Record<string, Row[]> = {
  "names-2023": [who(LEARNING, "INVENTED LEARNING SOCIETY", "NOWHERE"), who(FOUNDATION, "THE PRETEND GIVING FOUNDATION", "NOWHERE", "AB", { Designation: "A", Category: "0210" })],
  "names-2024": [
    who(LEARNING, "INVENTED LEARNING SOCIETY", "NOWHERE"),
    who(FOUNDATION, "THE PRETEND GIVING FOUNDATION", "NOWHERE", "AB", { Designation: "A", Category: "0210" }),
    who("000000003RR0002", "PARISH OF THE INVENTED HILL", "NOWHERE", "AB", { "Legal Name": "INVENTED DIOCESE OF NOWHERE" }),
    // the same name as a company in the contract list, in another province: not the same body
    who("000000004RR0001", "GROWING EXAMPLE", "ELSEWHERE", "NS"),
    who("000000005RR0001", "FARAWAY GIVING OF ELSEWHERE", "ELSEWHERE", "ON"),
  ],
  "money-2023": [books(LEARNING, "2023-08-31", { "4700": "900000", "4550": "600000", "4540": "50000", "5100": "880000", "5000": "880000" })],
  "money-2024": [
    books(LEARNING, "2024-08-31", { "4700": "1000000", "4550": "700000", "4560": "1000", "4510": "200000", "4500": "99000", "5100": "950000", "5000": "900000", "5010": "50000", "4200": "300000" }),
    books(FOUNDATION, "2024-12-31", { "Section Used": "D", "4700": "40000", "4570": "30000", "5100": "250000", "5050": "250000", "4200": "5000000" }),
    books("000000005RR0001", "2024-12-31", { "4700": "1", "5100": "10000", "5050": "9123" }),
    // every total left empty, though it says what governments gave
    books("000000003RR0002", "2024-12-31", { "4570": "500", "5050": "70" }),
  ],
  "gifts-2023": [
    gave(FOUNDATION, "2023-12-31", LEARNING, "INVENTED LEARNING SOC", "100000"),
    // ten times all that its own return says it paid out
    gave(LEARNING, "2023-08-31", FOUNDATION, "Pretend Giving Foundation", "8800000"),
  ],
  "gifts-2024": [
    // a number typed by hand, then the same gift list with the number left out
    gave(FOUNDATION, "2024-12-31", "000000001 rr 0001", "Invented Learning Society", "150000", { Associated: "Y" }),
    gave(FOUNDATION, "2024-12-31", "", "INVENTED LEARNING SOCIETY", "50000", { "Gifts in Kind": "50000" }),
    gave(LEARNING, "2024-08-31", FOUNDATION, "Pretend Giving Foundation", "1000"),
    gave("000000005RR0001", "2024-12-31", LEARNING, "INVENTED LEARNING SOCIETY", "7000"),
    gave(FOUNDATION, "2024-12-31", "", PEOPLE[1], "900"),
    // many gifts on one line
    gave(FOUNDATION, "2024-12-31", "", "Provided Separately", "3000"),
    // only one charity has this name, and it is in another province than the form says
    gave(FOUNDATION, "2024-12-31", "", "FARAWAY GIVING OF ELSEWHERE", "60", { City: "Somewhere", Province: "BC" }),
    // the same line twice, on a list that fits its return only without it
    gave("000000005RR0001", "2024-12-31", LEARNING, "INVENTED LEARNING SOCIETY", "7000"),
    // one charity's number beside another's name
    gave("000000005RR0001", "2024-12-31", LEARNING, "Pretend Giving Foundation", "2000"),
    // neither end is in Alberta
    gave("000000005RR0001", "2024-12-31", "000000004RR0001", "GROWING EXAMPLE", "123"),
  ],
};

/** The federal company files, with a street and a postal code that must be left behind. Numbers start 0000, which no real company's does. */
const formed = (number: string, name: string, since: string, over: Row = {}): Row => ({
  "Corporation number": number, "Business number (BN)": "", "Corporate name - form 1": name, "Corporate name - form 2": "", "Governing legislation": "Canada Business Corporations Act", Status: "Active", "Status Detail": "",
  "Anniversary date": since, "Year of last annual filing": "2026", "Date of last annual meeting": "", Street: "1 PRETEND STREET", "Street 2": "", "City/town": "NOWHERE", "Province/territory": "AB", Country: "CA", "Postal code": "T0T0T0", "Minimum number of directors": "1", "Maximum number of directors": "5", ...over,
});
export const CORPORATIONS: Record<string, Row[]> = {
  "active-cbca": [
    formed("0000001", "Fabricated Software Inc.", "2024-03-01"),
    // the same words with another ending: another company
    formed("0000002", "Fabricated Software Ltd.", "2001-01-01"),
    formed("0000003", "Nobody Paid This Example Inc.", "2001-01-01"),
    // it has the name of a firm that may be one person's own, which isn't looked up
    formed("0000004", `${PERSON_FIRM} Professional Corporation`, "2020-01-01"),
    // paid in the Blue Book alone, which gives a year and no day
    formed("0000012", "Tendered & Pretend Roads Ltd.", "2025-06-10"),
  ],
  "active-non-cbca": [
    formed("0000005", "INVENTED LEARNING SOCIETY", "2013-10-01", { "Business number (BN)": "000000001", "Corporate name - form 2": "SOCIÉTÉ D'APPRENTISSAGE INVENTÉE", "Governing legislation": "Canada Not-for-profit Corporations Act" }),
    // its charity goes by another name, and the number says it is the same body
    formed("0000006", "PRETEND GIVING CANADA", "2015-01-01", { "Business number (BN)": "000000002", "Governing legislation": "Canada Not-for-profit Corporations Act", "Status Detail": "Active - Dissolution Pending (non-compliance)" }),
    // a larger body with the same number: its name has every kind of mark in it, and somebody typed the postal code as the town
    formed("0000010", "PRETEND GIVING/IMAGINARY GIVING - NATIONAL INITIATIVE FOR THE FABRICATED (IN HONOUR OF NOBODY)", "2001-01-01", { "Business number (BN)": "000000002", "Governing legislation": "Special Act of Parliament", "City/town": "T0T 0T0" }),
    // nothing in a register's name is a mailroom, though our own files end names that way
    formed("0000013", "UNIVERSITY OF NOWHERE INSTITUTE OF PRETEND RESEARCH", "2001-01-01", { "Business number (BN)": "000000002", "Status Detail": "Active - Intent to Dissolve Filed" }),
    // an old line for a bank says it moved, which it didn't in any way a reader would think
    formed("0000014", "GROWING EXAMPLE CORPORATION", "1869-01-01", { "Governing legislation": "More than 1 Act Applicable", Status: "Inactive", "Status Detail": "Inactive - Discontinued" }),
    // open in this file and closed in a newer one below
    formed("0000011", "FARAWAY FEDERAL LTD.", "1970-01-01"),
  ],
  "inactive-or-dissolved-non-cbca": [formed("0000011", "FARAWAY FEDERAL LTD.", "1970-01-01", { Status: "Dissolved", "Status Detail": "Dissolved by the corporation", "Year of last annual filing": "" })],
  "inactive-or-dissolved-cbca": [
    formed("0000007", "FARAWAY FEDERAL LIMITED", "1980-01-01", { Status: "Dissolved", "Status Detail": "Dissolved for non-compliance", "Year of last annual filing": "1990" }),
    formed("0000008", "GROWING EXAMPLE CORPORATION", "2025-02-01", { Status: "Inactive", "Status Detail": "Inactive - Amalgamated" }),
    formed("0000009", "FABRICATED SOFTWARE INC.", "2010-01-01", { Status: "Dissolved", "Status Detail": "Dissolved – Part II of CCA", "Year of last annual filing": "" }),
  ],
};

/** The smallest .xlsx that is still one: a zip, not compressed, holding the text list and one sheet. */
export function xlsx(rows: (string | number)[][]): Buffer {
  const texts = [...new Set(rows.flat().filter((c): c is string => typeof c === "string"))];
  const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const cell = (c: string | number, x: number, y: number) => `<c r="${"ABCDEF"[x]}${y + 1}"${typeof c === "string" ? ` t="s"><v>${texts.indexOf(c)}` : `><v>${c}`}</v></c>`;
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
  writeFileSync(path.join(dir, "ab-nonprofits.xlsx"), xlsx([["", ""], ["Legal Entity Type Description", "Legal Entity Name", "Status", "Registration Date", " City", "Postal Code"], ...NONPROFITS]));
  writeFileSync(path.join(dir, "ca-charity-sites.csv.gz"), gzipSync(csv(["BN/NE", "#", "Contact URL"], [{ "BN/NE": LEARNING, "#": "1", "Contact URL": "HTTPS://WWW.Invented-Learning.example/about?x=1" }, { "BN/NE": FOUNDATION, "#": "1", "Contact URL": "someone@pretend.example" }])));
  writeFileSync(path.join(dir, "ca-listed-SOR-2014-58.xml"), LISTED);
  for (const [name, rows] of Object.entries(CHARITIES)) writeFileSync(path.join(dir, `ca-charity-${name}.csv.gz`), gzipSync(csv(Object.keys(rows[0]), rows)));
  for (const [name, rows] of Object.entries(CORPORATIONS)) writeFileSync(path.join(dir, `ca-corporations-${name}-en.csv.gz`), gzipSync(`\uFEFF${csv(Object.keys(rows[0]), rows)}`));
  const period = "For The Year Ended March 31, 2026";
  writeFileSync(path.join(dir, "ab-paid-2025-26.xlsx"), xlsx([["Pretend payments"], ["Reporting Period", "Payee Name", "Amount", "Department"], ...PAYMENTS.map(([payee, amount, department]) => [period, payee, amount, department])]));
}

/** A regulation in the shape Canada publishes, with a list of people that must never be read in. */
export const LISTED = `<Regulation><Schedule><ScheduleFormHeading><TitleText>Individuals</TitleText></ScheduleFormHeading><List><Item><Label>1</Label><Text>Zephyrine QUILLFEATHER (born in 1970)</Text></Item></List>
<ScheduleFormHeading><TitleText>Entities</TitleText></ScheduleFormHeading><List><Item><Label>1</Label><Text>Pretend Weapons Works (also known as Imaginary Arms &amp; Co and PWW)</Text></Item><Item><Label>2</Label><Text><Repealed>[Repealed]</Repealed></Text></Item><Item><Label>3</Label><Text>Fabricated Software Ltd.</Text></Item><Item><Label>4</Label><Text>Fabricated Software</Text></Item></List></Schedule></Regulation>`;

export const inventedContract = sole;
