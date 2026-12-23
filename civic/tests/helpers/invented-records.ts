import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * A tiny set of government-shaped files in which every organisation, person, department and
 * contract is invented, with known patterns planted in it. Tests build a database from it, so
 * they never need (or touch) the real records, and no real name appears next to a planted pattern.
 */
type Row = Record<string, string | number>;

const csv = (columns: string[], rows: Row[]) => [columns, ...rows.map((r) => columns.map((c) => r[c] ?? ""))].map((cells) => cells.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\r\n") + "\r\n";

const GRANT = ["Ministry", "BUName", "Recipient", "Program", "Amount", "Lottery", "PaymentDate", "FiscalYear", "DisplayFiscalYear"];
const SOLE = ["department", "vendor", "vendorStreet", "vendorCity", "vendorPostalCode", "startDate", "endDate", "contractAmount", "contractNumber", "contractServices", "permittedSituations", "fiscalYear", "special"];
const FEDERAL = ["reference_number", "procurement_id", "vendor_name", "contract_date", "description_en", "original_value", "amendment_value", "contract_value", "instrument_type", "solicitation_procedure", "number_of_bids", "owner_org", "owner_org_title", "reporting_period"];

/** Private people in the invented files. None of these may ever reach a database. */
export const PEOPLE = ["ZEPHYRINE QUILLFEATHER", "TOBIAS WIMPLETHORPE", "MARGOLOTTA PENNYWHISK", "OSWIN BRACKLETHWAITE"];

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
  grant(`${PERSON_FIRM} PROFESSIONAL CORPORATION`, "PRETEND SETTLEMENTS", "3000000.00"),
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
  // urgent-again: three separate ones
  ...[1, 2, 3].map((n) => sole("Pretend Pumps Ltd.", `EX50000${n}`, 20000, `${n + 4}/1/2024`, "12/31/2024", "h", { contractServices: "Pumping" })),
  // not urgent-again: one contract and its amendments, numbered the way Health does
  sole("Single Emergency Ltd.", "EX510001", 20000, "5/1/2024", "12/31/2024", "h"),
  sole("Single Emergency Ltd.", "EX510001a", 20000, "6/1/2024", "12/31/2024", "h"),
  sole("Single Emergency Ltd.", "EX510001a", 21000, "7/1/2024", "12/31/2024", "h"),
  sole("Single Emergency Ltd.", "EX510001_01", 22000, "8/1/2024", "12/31/2024", "h"),
  // urgent-long
  sole("Lengthy Example LLP", "EX600001", 150000, "5/1/2024", "4/30/2027", "h"),
  // never flagged: lawyers, a public body, human services, a non-profit code
  sole("Imaginary Law LLP", "EX700001", 74000, "5/1/2024", "6/1/2024", "j"),
  sole("Imaginary Law LLP", "EX700002", 74000, "6/1/2024", "7/1/2024", "j"),
  sole("Town of Nowhere", "EX710001", 800000, "5/1/2024", "6/1/2025", "z"),
  sole("Invented Learning Society", "EX720001", 800000, "5/1/2024", "6/1/2025", "z", { special: "True" }),
  // a private person hired directly, and a business that carries its owner's name
  sole(PEOPLE[0], "EX800001", 30000, "5/1/2024", "6/1/2024", "z", { contractServices: "Advice from Zephyrine" }),
  sole(`${PEOPLE[1]} o/a Whimsical Day Home`, "EX810001", 30000, "5/1/2024", "6/1/2024", "g"),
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
  { procurement_id: "FED-2", vendor_name: "Fabricated Software Inc.", contract_date: "2024-05-01", contract_value: "9000000", instrument_type: "SOSA", owner_org: "ex", owner_org_title: "Pretend Canada | Canada imaginaire", reporting_period: "2024-2025-Q1" },
];

const MLAS = ["Date file created", '"2030-Jan-01 00:00:00 -07:00"', "", '"Constituency Number","Constituency Name","MLA Title","MLA First Name","MLA Middle Names","MLA Last Name","Caucus","Phone Number","Phone Number","Email"', '"01","Nowhere-East (invented)","","Imaginary","","Member","Example Party","555-0100","555-0199","nowhere.east@example.invalid"'].join("\r\n");

export function writeInventedRecords(dir: string, { before = [] as Row[] } = {}): void {
  mkdirSync(dir, { recursive: true });
  const write = (name: string, text: string) => writeFileSync(path.join(dir, name), text);
  write("ab-grants-2025-26.csv", csv(GRANT, GRANTS));
  write("ab-sole-source.csv", csv(SOLE, [...before, ...CONTRACTS]));
  write("ca-contracts-alberta.csv", csv(FEDERAL, FEDERAL_ROWS));
  write("ab-mlas.csv", MLAS);
}

export const inventedContract = sole;
