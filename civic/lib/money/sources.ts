import { CHARITY_SOURCES } from "../charities/files.ts";
import { LIST_SOURCES } from "../further/lists.ts";
import { CORPORATION_SOURCES } from "./corporations.ts";

/**
 * Every file the Alberta data is built from: where it comes from, under what licence, and what it
 * leaves out. The data page and every number on screen point back here. `wait` is the pause asked
 * for between requests to that host (its robots.txt), kept by pipeline/fetch.ts.
 *
 * Not here on purpose: purchasing.alberta.ca (Alberta's tender portal). Its robots.txt closes it to
 * automated readers, so the app links to it and never reads it.
 */
export interface DataSource {
  id: string;
  title: string;
  publisher: string;
  /** The page a person can open to see the same thing. */
  page: string;
  url: string;
  file: string;
  licence: string;
  licenceUrl: string;
  covers: string;
  leavesOut: string;
  wait: number;
}

const OGL_AB = { licence: "Open Government Licence – Alberta", licenceUrl: "https://open.alberta.ca/licence" };
const OGL_CA = { licence: "Open Government Licence – Canada", licenceUrl: "https://open.canada.ca/en/open-government-licence-canada" };

const ASSEMBLY = { licence: "Legislative Assembly of Alberta: personal or public non-commercial use", licenceUrl: "https://www.assembly.ab.ca/disclaimer" };

const GRANTS_PAGE = "https://open.alberta.ca/opendata/grant-disclosure";
const GRANTS_FILES = "https://open.alberta.ca/dataset/faef5592-9ea0-4b60-92db-79a8a9673fe5/resource";

/** One closed fiscal year each. 2014 to 2020 use the "standardized" files Alberta re-posted. */
const GRANT_YEARS: [string, string][] = [
  ["2014-15", "3a822e71-4dc9-41da-8147-cc693a4e2829"],
  ["2015-16", "73f0fc9b-de26-49d1-a6d2-26a150e20c9d"],
  ["2016-17", "8b6af39d-5815-4e5d-9a4f-29c7f4bf63a5"],
  ["2017-18", "ee66f4db-2668-4faf-a208-1d426a6fb580"],
  ["2018-19", "abf3ef21-8a22-418a-bf8f-7d93b9ec6da5"],
  ["2019-20", "bd6f09bc-5db3-46ec-959c-e30a0b1d09f3"],
  ["2020-21", "ef6f0f85-7f5e-449e-8a54-3d45e37f3dc4"],
  ["2021-22", "bda2903e-8106-47be-824e-2b22636c8a05"],
  ["2022-23", "a9a92ce7-c005-418d-a411-b663254c601a"],
  ["2023-24", "0c7e93c1-1c28-460d-92eb-f6934e9ba4a8"],
  ["2024-25", "f4197a5a-b3c3-4045-b2ce-7f77d700935f"],
  ["2025-26", "1e95ba75-b4b1-44df-9426-988d60b6cff7"],
];

/**
 * The Blue Book's supplier payments, by fiscal year. Left out for now: 2016-17 to 2019-20 (an older
 * file format), 2020-21 (two files that overlap by six months), and the separate lists of
 * purchasing-card payments and, up to 2021-22, wire transfers.
 */
const PAID_FILES = "https://open.alberta.ca/dataset/7e66f8a0-ed3c-4eb9-a049-fb15b3490b51/resource";
const PAID_YEARS: [string, string][] = [
  ["2021-22", "9a5630e9-be07-47d5-9f8e-4653b385e59b/download/tbf-blue-book-2021-22-4th-quarter-supplies-services-2021-0401-to-2022-0331.xlsx"],
  ["2022-23", "3d8f9ee7-8928-4882-9d79-da22c0c5d1be/download/tbf-blue-book-2022-23-4th-quarter-supplies-services-2022-0401-to-2023-0331.xlsx"],
  ["2023-24", "e2b878cf-9dd8-46bf-a389-41f2c98aead5/download/tbf-blue-book-2023-24-4th-quarter-supplies-services-2023-0401-to-2024-0331.xlsx"],
  ["2024-25", "90a2949e-3b93-4f79-97d8-738daba76d01/download/tbf-blue-book-2024-25-supplies-services.xlsx"],
  ["2025-26", "114a57a7-6f7e-45d0-9dc7-04b195c9f32b/download/tbf-blue-book-2025-26-supplies-services.xlsx"],
  ["2026-27", "4aa33394-c94d-4b4f-848e-be96f9427a64/download/tbf-blue-book-2026-27-supplies-services.xlsx"],
];

const GRANTS = {
  publisher: "Government of Alberta, Treasury Board and Finance",
  page: GRANTS_PAGE,
  ...OGL_AB,
  covers: "Grant payments by Alberta government departments and some agencies, one row per payment.",
  leavesOut: "Most agencies, Crown corporations, school boards' and universities' own spending, and most regulated funds.",
  wait: 11,
};

export const SOURCES: DataSource[] = [
  {
    id: "ab-sole-source",
    title: "Sole-source service contracts",
    publisher: "Government of Alberta, Service Alberta",
    page: "https://www.alberta.ca/sole-source-contracts",
    url: "https://sole-source.dataservices.alberta.ca/SoleSourceDataService.svc/file.exportcsv",
    file: "ab-sole-source.csv",
    ...OGL_AB,
    covers: "Service contracts of $10,000 or more that Alberta departments gave without open competition, since April 2015.",
    leavesOut:
      "Contracts that were put out to tender, goods and construction, agencies, boards and commissions, and contracts withheld under the exceptions listed on the page.",
    wait: 5,
  },
  ...GRANT_YEARS.map(([year, resource]) => ({
    id: `ab-grants-${year}`,
    title: `Grant payments, ${year}`,
    url: `${GRANTS_FILES}/${resource}/download/tbf-grants-disclosure-${year}.csv`,
    file: `ab-grants-${year}.csv`,
    ...GRANTS,
  })),
  {
    ...GRANTS,
    id: "ab-grants-current",
    title: "Grant payments, year in progress",
    url: "https://grants.dataservices.alberta.ca/GrantsDataService.svc/file.exportcsv",
    file: "ab-grants-current.csv",
    wait: 5,
  },
  ...PAID_YEARS.map(([year, file]) => ({
    id: `ab-paid-${year}`,
    title: `Blue Book supplier payments, ${year}`,
    publisher: "Government of Alberta, Treasury Board and Finance",
    page: "https://open.alberta.ca/opendata/general-revenue-fund-details-of-expenditure-by-payee-data",
    url: `${PAID_FILES}/${file}`,
    file: `ab-paid-${year}.xlsx`,
    ...OGL_AB,
    covers: "What each department paid each supplier in the year for services, supplies, buildings and equipment, where all departments together paid it $10,000 or more. Tendered or not.",
    leavesOut:
      "Grants, pay, travel, purchasing-card payments, and what agencies, health bodies and schools buy. It gives no reason for a payment. If a supplier signed its payments over to a bank or lawyer, the bank or lawyer is listed instead.",
    wait: 11,
  })),
  {
    id: "ca-contracts",
    title: "Federal contracts over $10,000, vendors with an Alberta postal code",
    publisher: "Government of Canada, Treasury Board Secretariat",
    page: "https://search.open.canada.ca/contracts/",
    url: "https://open.canada.ca/data/dataset/d8f85d91-7dec-4fd1-8055-483b77225d8b/resource/fac950c0-00d5-4ec1-a4d3-9cbebf98a305/download/contracts.csv",
    file: "ca-contracts-alberta.csv",
    ...OGL_CA,
    covers: "Federal contracts where the record gives the vendor an Alberta postal code.",
    leavesOut: "Records with no postal code: about two thirds of the federal file, mostly older ones. An Alberta vendor's early federal contracts are often missing.",
    wait: 20,
  },
  ...CHARITY_SOURCES,
  ...LIST_SOURCES,
  ...CORPORATION_SOURCES,
  {
    id: "ab-nonprofits",
    title: "Alberta Non-Profit Listing",
    publisher: "Government of Alberta, Service Alberta and Red Tape Reduction",
    page: "https://open.alberta.ca/opendata/alberta-non-profit-listing",
    url: "https://open.alberta.ca/dataset/bcc15e72-fe46-4215-8de0-33951662465e/resource/48fee3cc-6a25-452e-be65-11bd05cc00ab/download/non_profit_name_list_for_open_data_portal.xlsx",
    file: "ab-nonprofits.xlsx",
    ...OGL_AB,
    covers: "Societies, non-profit companies, and religious and agricultural societies registered in Alberta, open and closed: the kind, the status and the day each was registered.",
    leavesOut: "Money, directors, a registration number, and the day a status changed. Many older lines have lost their town, and the province says some have typing errors.",
    wait: 11,
  },
  {
    id: "ab-mlas",
    title: "Members of the Legislative Assembly",
    publisher: "Legislative Assembly of Alberta",
    page: "https://www.assembly.ab.ca/members/members-of-the-legislative-assembly",
    url: "https://www.assembly.ab.ca/txt/mla_home/contacts.csv",
    file: "ab-mlas.csv",
    ...ASSEMBLY,
    covers: "Who represents each provincial riding, with their public office contacts.",
    leavesOut: "Ridings with no sitting member: on December 23, 2026, two of 87 were vacant.",
    wait: 5,
  },
];

const REPRESENT = {
  publisher: "Represent, run by Open North, a non-profit",
  licence: "No licence stated for the list. Ask Open North before republishing it",
  licenceUrl: "https://represent.opennorth.ca/api/",
  wait: 2,
};
const COUNCILS: [set: string, name: string][] = [
  ["calgary-city-council", "Calgary City Council"],
  ["edmonton-city-council", "Edmonton City Council"],
  ["grande-prairie-city-council", "Grande Prairie City Council"],
  ["county-of-grande-prairie-no-1-council", "County of Grande Prairie Council"],
  ["lethbridge-city-council", "Lethbridge City Council"],
  ["strathcona-county-council", "Strathcona County Council"],
  ["wood-buffalo-municipal-council", "Wood Buffalo Municipal Council"],
];

/**
 * Who holds public office (lib/roles). These pages also name people who hold none, and hold home
 * towns, photos and phone numbers, so pipeline/fetch.ts takes the offices out in memory and saves
 * only those. `file` is what was kept, not what was served.
 */
export const ROLE_SOURCES: DataSource[] = [
  {
    id: "ab-offices",
    title: "Alberta MLAs, ministers and Assembly officers since April 2014",
    publisher: "Legislative Assembly of Alberta",
    page: "https://www.assembly.ab.ca/members/members-of-the-legislative-assembly",
    url: "https://www.assembly.ab.ca/members/members-of-the-legislative-assembly?legl=0",
    file: "ab-offices.json",
    ...ASSEMBLY,
    covers: "When each member served, and the cabinet, Assembly and opposition offices they held, from each member's own page.",
    leavesOut: "Committees, elections they lost, and everything personal on the page. Some offices are dated only to the month or the year.",
    wait: 4,
  },
  {
    id: "ab-trustees-2025",
    title: "School trustees elected in October 2025",
    publisher: "Government of Alberta, Education and Childcare",
    page: "https://open.alberta.ca/dataset/f0b4eb6b-9cc8-4bce-a022-5e61d907989a",
    url: "https://open.alberta.ca/dataset/f0b4eb6b-9cc8-4bce-a022-5e61d907989a/resource/4a15d4ec-1107-4060-b784-db638b6f3bd0/download/2025-school-board-election-results.xlsx",
    file: "ab-trustees-2025.json",
    ...OGL_AB,
    covers: "Everyone elected or acclaimed to a school board in the 2025 general election.",
    leavesOut: "Trustees who were appointed, and anyone who resigned or won a by-election since. People who lost are dropped before the file is saved.",
    wait: 11,
  },
  ...[["house-of-commons", "Alberta's members of Parliament"], ...COUNCILS].map(([set, name]) => ({
    id: `represent-${set}`,
    title: name,
    ...REPRESENT,
    page: "https://represent.opennorth.ca/",
    url: `https://represent.opennorth.ca/representatives/${set}/?limit=1000`,
    file: `represent-${set}.json`,
    covers: "Who holds each seat now, as Open North last read it from the official site.",
    leavesOut: "When they took office, and everyone before them. It can lag: check the official page before relying on it.",
  })),
];

export function sourceById(id: string): DataSource | undefined {
  return [...SOURCES, ...ROLE_SOURCES].find((s) => s.id === id);
}
