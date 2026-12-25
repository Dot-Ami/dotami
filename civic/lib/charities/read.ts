import type { Row } from "../money/csv.ts";

/**
 * Reads the Canada Revenue Agency's charity files. Amounts are whole dollars as each charity typed
 * them. They're kept in cents, like every other amount here, and never corrected.
 */
export interface Return {
  bn: string;
  /** The last day of the charity's own year, YYYY-MM-DD. */
  ended: string;
  /** This and the other totals (spent, assets, debts) are null when the charity left the box empty, which isn't the same as nothing. */
  revenue: number | null;
  /** Null when the charity gave one figure for all governments, which small ones may do. */
  federal: number | null;
  provincial: number | null;
  municipal: number | null;
  /** Null when it ticked "yes" to money from governments and then gave no amount. */
  government: number | null;
  charities: number;
  receipted: number;
  spent: number | null;
  programs: number;
  management: number;
  fundraising: number;
  gifts: number;
  /** To groups that aren't registered charities. On the form since 2022. */
  grants: number;
  /** What the form itself calls other spending. */
  otherSpending: number;
  pay: number;
  assets: number | null;
  debts: number | null;
}

/** The kinds of charity in the Income Tax Act, by the letter in the files. */
export const DESIGNATIONS: Record<string, string> = { A: "Public foundation", B: "Private foundation", C: "Charitable organization" };

/** What a charity does, by the agency's own headings (its code list of 2021-05-26). */
export const CATEGORIES: Record<string, string> = {
  "0001": "Relieving poverty", "0002": "Foundation relieving poverty", "0010": "Teaching institution", "0011": "Support of schools and education", "0012": "Education in the arts", "0013": "Other education", "0014": "Research", "0015": "Foundation advancing education",
  "0030": "Christianity", "0040": "Islam", "0050": "Judaism", "0060": "Other religions", "0070": "Support of religion", "0080": "Ecumenical and inter-faith", "0090": "Foundation advancing religion",
  "0100": "Core health care", "0110": "Supportive health care", "0120": "Protective health care", "0130": "Health care products", "0140": "Complementary or alternative health care", "0150": "Relief of the aged", "0155": "Upholding human rights",
  "0160": "Community resource", "0170": "Environment", "0175": "Agriculture", "0180": "Animal welfare", "0190": "Arts", "0200": "Public amenities", "0210": "Foundation", "0215": "National arts service organization",
};

/**
 * A charity's number: nine digits, "RR" and four more ("123456789RR0001"). The last four tell apart
 * the branches of one body. Charities type each other's numbers by hand, so spaces and small letters
 * are allowed for, and nine digits alone mean the first branch. Null for anything else.
 */
export function charityNumber(raw: string): string | null {
  const text = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const found = /^(\d{9})(?:RR(\d{4}))?$/.exec(text);
  return found ? `${found[1]}RR${found[2] ?? "0001"}` : null;
}

/** Whole dollars, as cents. The files leave a cell empty for nothing. */
const dollarsIn = (cell: string | undefined): number => {
  const value = Number((cell ?? "").replace(/[$,\s]/g, ""));
  return Number.isFinite(value) ? Math.round(value * 100) : 0;
};

const need = (row: Row, file: string, ...columns: string[]) => {
  for (const c of columns) if (!(c in row)) throw new Error(`${file}: the file no longer has a column "${c}"`);
};

export function readReturn(row: Row): Return | null {
  need(row, "charity money", "BN", "FPE", "4700", "4540", "4550", "4560", "4565", "4570", "4510", "4500", "5100", "5050", "5045", "5040");
  const bn = charityNumber(row.BN);
  const ended = /^\d{4}-\d\d-\d\d/.exec(row.FPE)?.[0];
  if (!bn || !ended) return null;
  const at = (line: string) => dollarsIn(row[line]);
  const total = (line: string) => ((row[line] ?? "").trim() === "" ? null : at(line));
  const [federal, provincial, municipal] = [at("4540"), at("4550"), at("4560")];
  // The short form ("Section D") has one line for all governments together: 4570. The long one splits it in three.
  const together = at("4570");
  const noAmount = (row["4565"] ?? "").trim() === "Y" && ["4540", "4550", "4560", "4570"].every((line) => (row[line] ?? "").trim() === "");
  const split = !noAmount && (federal !== 0 || provincial !== 0 || municipal !== 0 || together === 0);
  return {
    bn, ended,
    revenue: total("4700"),
    federal: split ? federal : null,
    provincial: split ? provincial : null,
    municipal: split ? municipal : null,
    government: noAmount ? null : split ? federal + provincial + municipal : together,
    charities: at("4510"), receipted: at("4500"),
    spent: total("5100"), programs: at("5000"), management: at("5010"), fundraising: at("5020"), gifts: at("5050"), grants: at("5045"), otherSpending: at("5040"), pay: at("4880"),
    assets: total("4200"), debts: total("4350"),
  };
}

export interface CharityName {
  bn: string;
  /** What it goes by. A branch goes by its own name, not its parent's. */
  name: string;
  /** The name it is registered under, when that is somebody else's. */
  legal: string;
  designation: string;
  category: string;
  city: string;
  province: string;
}

const tidy = (text: string) => text.replace(/\s+/g, " ").trim();

/** Street addresses and postal codes are left behind: a small charity's is often somebody's home. */
export function readCharity(row: Row): CharityName | null {
  need(row, "charity names", "BN", "Category", "Designation", "Legal Name", "Account Name", "City", "Province");
  const bn = charityNumber(row.BN);
  const legal = tidy(row["Legal Name"]);
  if (!bn || !(legal || row["Account Name"])) return null;
  return { bn, name: tidy(row["Account Name"]) || legal, legal, designation: row.Designation.trim(), category: row.Category.trim().padStart(4, "0"), city: tidy(row.City), province: row.Province.trim().toUpperCase() };
}

export interface Gift {
  from: string;
  /** Null when the giver left the number out or typed something else. */
  to: string | null;
  toName: string;
  /** Where the form says the receiver is, such as "AB". Empty when it doesn't. */
  toProvince: string;
  /** The form gives no name here because the list was sent apart, so this is many gifts added up. */
  sentApart: boolean;
  /** The last day of the giver's own year, which says which of its returns this is from. */
  ended: string;
  year: number;
  /** 0 when the form names who got it and gives no amount. */
  cents: number;
  /** The part given as goods, not money. All of it, when the form fills in only the goods. */
  goods: number;
  /** The giver said the two are related, such as a hospital and its foundation. */
  related: boolean;
}

/** What forms say in place of a name: "Provided separately", "See attached list". */
const SENT_APART = /^(?:(?:please )?see (?:the )?(?:attach|list|enclos|schedule|append)|(?:list )?(?:provided|submitted|sent|filed) sep[ae]r|attach(?:ed)?\b|as per (?:attach|list))/i;
const NOBODY = /^(?:various|n\/?a|unknown|none|other)$/i;

const PROVINCES = new Map(Object.entries({ ALBERTA: "AB", "BRITISH COLUMBIA": "BC", MANITOBA: "MB", "NEW BRUNSWICK": "NB", NEWFOUNDLAND: "NL", "NOVA SCOTIA": "NS", ONTARIO: "ON", "PRINCE EDWARD ISLAND": "PE", QUEBEC: "QC", "QUÉBEC": "QC", SASKATCHEWAN: "SK" }));
/** "Alberta" or "AB" as "AB". Anything that isn't plainly a province is left out. */
const provinceCode = (typed: string) => {
  const text = typed.trim().toUpperCase();
  return /^(?:AB|BC|MB|NB|NL|NS|NT|NU|ON|PE|QC|SK|YT)$/.test(text) ? text : (PROVINCES.get(text) ?? "");
};

export function readGift(row: Row): Gift | null {
  need(row, "charity gifts", "BN", "FPE", "Donee BN", "Donee Name", "Associated", "Total Gifts", "Gifts in Kind");
  const from = charityNumber(row.BN);
  const year = Number(/^\d{4}/.exec(row.FPE)?.[0]);
  if (!from || !year) return null;
  const typed = tidy(row["Donee Name"]);
  const [total, goods] = [dollarsIn(row["Total Gifts"]), dollarsIn(row["Gifts in Kind"])];
  const sentApart = SENT_APART.test(typed);
  return { from, to: charityNumber(row["Donee BN"]), toName: sentApart || NOBODY.test(typed) ? "" : typed, toProvince: provinceCode(row.Province ?? ""), sentApart, ended: row.FPE.slice(0, 10), year, cents: total || goods, goods, related: row.Associated.trim() === "Y" };
}

/** Sites many bodies share. Their age and old copies say nothing about one charity. */
const SHARED = /(?:^|\.)(?:facebook|fb|instagram|twitter|x|linkedin|youtube|google|linktr|wixsite|wordpress|weebly|squarespace|godaddysites|blogspot|canadahelps|yahoo|gmail|hotmail|outlook|icloud|shaw|telus|telusplanet)\.[a-z.]+$/;

/** The host of the website on a return, such as "example.ca". Null for a mailbox, a shared site or anything else. */
export function siteHost(typed: string): string | null {
  const text = typed.trim().toLowerCase();
  if (!text || text.includes("@")) return null;
  const host = text.replace(/^https?:?\/*/, "").replace(/[/?#:\s].*$/, "").replace(/^www\./, "");
  return /^(?=.{4,80}$)(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,24}$/.test(host) && !SHARED.test(host) ? host : null;
}

/** Whether a website's address shares a word or its initials with the charity's name. A treasurer's own site, typed by mistake, doesn't. */
export function sharesName(host: string, names: string[]): boolean {
  const site = host.replace(/\.[a-z]+$/, "").replace(/[^a-z0-9]/g, "");
  return names.some((name) => {
    const words = name.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").split(/[^a-z0-9]+/).filter(Boolean);
    const initials = [words, words.filter((w) => !/^(?:the|of|and|for|in|at|a|la|le|de|du|et)$/.test(w))].map((w) => w.map((x) => x[0]).join(""));
    return words.some((w) => w.length > 3 && site.includes(w.slice(0, 6))) || initials.some((i) => i.length > 2 && site.includes(i));
  });
}

export function readSite(row: Row): { bn: string; site: string } | null {
  need(row, "charity websites", "BN/NE", "Contact URL");
  const [bn, site] = [charityNumber(row["BN/NE"]), siteHost(row["Contact URL"])];
  return bn && site ? { bn, site } : null;
}
