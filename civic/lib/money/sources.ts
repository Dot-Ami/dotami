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
  {
    id: "ab-mlas",
    title: "Members of the Legislative Assembly of Alberta",
    publisher: "Open North (Represent), from the Assembly's own list",
    page: "https://represent.opennorth.ca/representatives/alberta-legislature/",
    url: "https://represent.opennorth.ca/representatives/alberta-legislature/?limit=200",
    file: "ab-mlas.json",
    licence: "Represent API terms",
    licenceUrl: "https://represent.opennorth.ca/api/",
    covers: "Who represents each provincial riding, with their public office contacts.",
    leavesOut: "A by-election or resignation can take a while to appear. Check the Assembly's page before writing.",
    wait: 5,
  },
];

export function sourceById(id: string): DataSource | undefined {
  return SOURCES.find((s) => s.id === id);
}
