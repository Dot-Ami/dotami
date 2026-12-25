import { formatDate } from "../dates.ts";
import type { DataSource } from "./sources.ts";

/**
 * Canada's register of federal companies, non-profits and co-operatives, as Corporations Canada
 * publishes it. The build reads all four files and keeps only the bodies already in our records: by
 * exact name for one that was paid, by business number for a charity.
 *
 * The files name no director or owner, and we don't fetch who they are. Each body's official page does
 * name them, and for a business company it can name whoever really controls it, so we link to that.
 * Street addresses and postal codes are left behind: a small company's can be somebody's home.
 */
const PARTS: [file: string, title: string][] = [
  ["corporations-active-cbca-en", "Federal business companies, open"],
  ["corporations-active-non-cbca-en", "Federal non-profits, co-operatives and others, open"],
  ["corporations-inactive-or-dissolved-cbca-en", "Federal business companies closed, merged or moved"],
  ["corporations-inactive-or-dissolved-non-cbca-en", "Federal non-profits, co-operatives and others closed, merged or moved"],
];

export const CORPORATION_SOURCES: DataSource[] = PARTS.map(([file, title]) => ({
  id: `ca-${file.replace(/-en$/, "")}`,
  title,
  publisher: "Innovation, Science and Economic Development Canada, Corporations Canada",
  page: "https://open.canada.ca/data/en/dataset/0032ce54-c5dd-4b66-99a0-320a7b5e99f2",
  url: `https://d4bf66bykfyaf.cloudfront.net/${file}.csv`,
  file: `ca-${file}.csv.gz`,
  licence: "Open Government Licence – Canada",
  licenceUrl: "https://open.canada.ca/en/open-government-licence-canada",
  covers: "The name, number, law and status of each body formed under a federal law, the day it came under that law and the year of its last yearly filing. Updated daily.",
  leavesOut: "Companies formed under Alberta’s law, which most small Alberta firms are. Banks, insurers and trust companies. Directors, owners, earlier names, and the day a body was closed.",
  wait: 5,
}));

export interface Corporation {
  number: string;
  /** Its nine-digit business number, which a charity's number starts with. */
  bn: string | null;
  /** Its name, and its name in a second form (often the other language) if it has one. */
  names: string[];
  law: string;
  status: string;
  /** The day it came under this law, YYYY-MM-DD: formed, merged into being, or moved here from another law. */
  since: string | null;
  /** The year of its last yearly filing. */
  filed: number | null;
  city: string | null;
  province: string | null;
}

const COLUMNS = ["Corporation number", "Business number (BN)", "Corporate name - form 1", "Corporate name - form 2", "Governing legislation", "Status", "Status Detail", "Anniversary date", "Year of last annual filing", "City/town", "Province/territory"];

/**
 * The town column as a town. Old lines end in a postal zone ("TORONTO 1"), and a few hold a suite or a
 * postal code, which could lead to somebody's home. "100 Mile House" and "Bighorn No. 8" are places.
 */
export function townIn(typed: string): string | null {
  const town = typed.replace(/\s*#.*$/, "").replace(/(?<!\bNo\.?)\s+\d{1,3}[A-Z]?$/i, "").trim();
  return /\d/.test(town.replace(/^\d+ Mile\b|\bNo\.? ?\d+$/i, "")) || /^(?:suite|unit|apt|p\.? ?o\.?|c\.? ?p\.?|r\.? ?r\.?)(?![\p{L}])/iu.test(town) ? null : town || null;
}

/** One line of the files. Null for a line with no number, name or status. */
export function readCorporation(row: Record<string, string>): Corporation | null {
  const missing = COLUMNS.filter((name) => !(name in row));
  if (missing.length) throw new Error(`The federal company files have changed: no column called ${missing.join(", ")}`);
  const [number, bn, name, second, law, status, detail, since, filed, city, province] = COLUMNS.map((c) => row[c].replace(/\s+/g, " ").trim());
  const names = [...new Set([name, second].filter(Boolean))];
  if (!/^\d+$/.test(number) || names.length === 0 || !status) return null;
  return {
    number,
    bn: /^\d{9}$/.test(bn) ? bn : null,
    names,
    law,
    status: (detail || status).replace(/\s*[–—]\s*/g, " - "),
    since: /^\d{4}-\d\d-\d\d$/.test(since) ? since : null,
    filed: /^\d{4}$/.test(filed) ? Number(filed) : null,
    city: townIn(city),
    province: province || null,
  };
}

/** What each status means, shortened from Corporations Canada's own glossary, read 2026-12-25. */
const STATUS: Record<string, { says: string; stands: boolean }> = {
  Active: { says: "open", stands: true },
  "Active - Intent to Dissolve Filed": { says: "has told the register it means to close", stands: true },
  "Active - Dissolution Pending (non-compliance)": { says: "being closed by the register for not keeping up with its rules, which can be as little as missed yearly filings", stands: true },
  "Active - Discontinuance Pending": { says: "moving to another law, such as a province’s", stands: true },
  "Inactive - Amalgamated": { says: "merged with one or more others into a new one, which has its own number", stands: false },
  "Inactive - Discontinued": { says: "moved to another law, such as a province’s, so it may still exist there", stands: false },
  "Dissolved by the corporation": { says: "closed by its own choice", stands: false },
  "Dissolved for non-compliance": { says: "closed by the register for not keeping up with its rules, which can be as little as missed yearly filings", stands: false },
  "Dissolved by Corporations Canada": { says: "closed because it didn’t move to a new law in time", stands: false },
  "Dissolved by court order": { says: "closed by a court’s order", stands: false },
  "Dissolved - Part II of CCA": { says: "closed under the old law for non-profits", stands: false },
  Dissolved: { says: "closed", stands: false },
  Inactive: { says: "not active", stands: false },
};
/** A status in plain words. `stands`: it is still open on paper, as far as the file says. */
export const corporationStatus = (status: string): { says: string; stands: boolean | null } => STATUS[status] ?? { says: status, stands: null };

/** The law given for the old lines of banks and insurers, which another federal office has kept since. "Moved to another law" beside a bank would mislead, so they are left out. */
export const KEPT_ELSEWHERE = "More than 1 Act Applicable";

const BUSINESS = "Canada Business Corporations Act";
const KINDS: [RegExp, string][] = [
  [/^Canada Business Corporations Act$/, "Company under federal law"],
  [/^Canada Not-for-profit Corporations Act$/, "Non-profit under federal law"],
  [/^Canada Corporations Act - Part II$/, "Non-profit under the old federal law"],
  [/^Canada Corporations Act Part I\b/, "Company under the old federal law"],
  [/^Boards of Trade Act\b/, "Board of trade under federal law"],
  [/^Canada Cooperati/, "Co-operative under federal law"],
  [/^Special Act of Parliament$/, "Body set up by its own Act of Parliament"],
];
/** What a body is, in plain words. "Federal company" alone could be read as one the government owns. */
export const corporationKind = (law: string): string => KINDS.find(([is]) => is.test(law))?.[1] ?? "Body under federal law";

/** Its page on the official register: directors, filings, earlier names, and the day of each certificate. */
export const corporationPage = (number: string) => `https://ised-isde.canada.ca/cc/lgcy/fdrlCrpDtls.html?corpId=${encodeURIComponent(number)}`;
/** Only business companies have had to report who controls them, since January 22, 2024. */
export const reportsControl = (law: string) => law === BUSINESS;

const day = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;
/** The first day the grant files cover, plus a year: earlier than this, a first payment here may not be its first. */
const SETTLED = "2015-04-01";

/** Why a body that was gone before the money may still have the name of one that was paid. */
const older = (status: string) => `So it may be an older body that only shares the name, or ${status.startsWith("Dissolved") ? "the business may have carried on under another law or name" : "one that had already merged or moved"}.`;

/** The first money here. `exact`: false when only the fiscal year is known, and `day` is then the last day it can be. */
export interface FirstPaid {
  day: string;
  exact: boolean;
}
/** From the first dated payment or contract, and the first fiscal year in the Blue Book, which gives no day: 2025 is April 2025 to March 2026. */
export function firstPaid(dated: string | null, book: number | null): FirstPaid | null {
  const day = [dated, book === null ? null : `${book + 1}-03-31`].filter((d) => d !== null).sort()[0];
  return day === undefined ? null : { day, exact: dated !== null && (book === null || dated < `${book}-04-01`) };
}

/**
 * What the register's dates do and don't say beside the first money in our records. Null when they
 * say nothing worth a look. Never a finding: each has an ordinary reason, and the note gives it.
 * `before`: another body of the name was there before the money, so a newer date is most likely a merger.
 */
export function datesBeside(c: Pick<Corporation, "since" | "filed" | "status"> & { stands: boolean | null; byName: boolean }, first: FirstPaid | null, before = false): string | null {
  if (!first) return null;
  const year = Number(first.day.slice(0, 4));
  if (c.stands === false && c.filed !== null && c.filed + 2 < year) return `Its last yearly filing came years before the first payment or contract here. ${older(c.status)}`;
  if (c.stands === false && c.filed === null && c.since && Number(c.since.slice(0, 4)) + 2 < year) return `The file shows no yearly filing for it, and its date is years before the first payment or contract here. ${older(c.status)}`;
  if (!c.since || before) return null;
  if (c.since > first.day) return `Its date, ${formatDate(c.since)}, is after the first payment or contract here. A merger or a move gives an old body a new date${c.byName ? ", or this may be a different one with the same name" : ""}.`;
  const days = Math.round(day(first.day) - day(c.since));
  if (days > 365 || first.day < SETTLED) return null;
  const gap = !first.exact ? "within a year of" : days === 0 ? "on" : days === 1 ? "a day after" : `${days} days after`;
  return `The first payment or contract here came ${gap} its date, ${formatDate(c.since)}. New bodies win grants and contracts all the time, and a merger or a move gives an old one a new date.`;
}

/** What to know before reading anything into these bodies: what the official page adds, and what the lines don't show. Only what fits them is said. */
export function aboutBodies(list: { byName: boolean; reportsControl: boolean; stands: boolean | null; status: string }[]): { officialPage: string; careful: string } {
  const some = (is: (c: (typeof list)[number]) => boolean, text: string) => (list.some(is) ? [text] : []);
  return {
    officialPage: [
      "The official page is free. It names the directors and its earlier names, and gives the days it was formed, merged or closed.",
      ...some(
        (c) => c.reportsControl && c.stands === true,
        "Since January 2024 most companies under this law must also report anyone who owns 25% or more or really controls them, and some of that is public there. Companies on a stock exchange, Crown corporations and companies they fully own don’t have to, and a few companies have nobody to report. So a blank there doesn’t show that anyone is hiding something.",
      ),
    ].join(" "),
    careful: [
      ...some((c) => c.byName, "A name isn’t proof. It matches a spelling in the payment records, but an Alberta company can share its name with a federal one. The address is the registered office, so another town or province doesn’t rule it out."),
      "The date is the day a body was formed, merged into being or moved to its present law.",
      ...some((c) => c.status === "Active", "“Open” means on paper, not that it is doing business."),
      ...some((c) => c.status.startsWith("Dissolved"), "The file gives no closing day, so one that is closed today may have been open in the years shown here."),
    ].join(" "),
  };
}
