import type { DataSource } from "../money/sources.ts";

/**
 * The yearly returns every registered charity files with the Canada Revenue Agency (form T3010), as
 * it publishes them: who each charity is, its money, and what it gave to other charities. A fourth
 * file names every director. We don't fetch it.
 *
 * Year, the page's id, then the ids of the three files. The money files of 2014 to 2016 have a plainer name.
 */
const FILES: [year: number, page: string, who: string, money: string, gifts: string, plain?: true][] = [
  [2025, "4b60228a-2b78-45d3-8e05-f7150b8fe8d8", "1c9fc27b-1d1c-4c48-81ef-f2a5b341694b", "2d9b22e2-3e6b-46cf-860d-eca8ce8075f0", "083ccf7f-88b8-4852-a35c-ba91a1ae7bda"],
  [2024, "80c00cdb-1358-415c-bb8b-0de7f12675b8", "694fdc72-eae4-4ee0-83eb-832ab7b230e3", "e545170c-3689-4833-b2a8-e9e83100ab59", "8195b2cb-ce2d-4cd2-b829-6d07f4959f49"],
  [2023, "05b3abd0-e70f-4b3b-a9c5-acc436bd15b6", "31a52caf-fa79-4ab3-bded-1ccc7b61c17f", "0b9b4b01-5cb6-4981-b007-ae88f48cc799", "c603fe1f-cc4c-480e-b1cd-7fd949c42487"],
  [2022, "b2acb3be-c720-4329-a8c0-d4d36c8db61e", "4284197f-73f9-4c28-8e4f-56aeaf9414cf", "2436c7a6-7ad4-45d2-abea-62de613e6ef0", "af071c2f-e88d-4d9f-9d1c-173bcb161d3e"],
  [2021, "3e8a4d9f-9a12-4498-9a0b-a5c81d3281b4", "40043933-3e30-4c9a-813d-ccfdacdaf5db", "93544c86-0458-448a-adac-fff195c4f42c", "11556a79-d5a8-4a24-b3d3-348d08ad6ee9"],
  [2020, "5577f7aa-7a96-4c59-bc01-47ad54203930", "2b9adf8a-1cf5-4019-8e75-9fe6ed50892b", "9dfd020a-e5e5-49c7-a4ed-c9c8b54c8188", "e5f674fc-a8a6-4844-8bd8-7fc4a8a67282"],
  [2019, "21118663-1847-48ce-81ce-1ac7cff674c0", "639deb12-0b4c-4166-a9e5-d6bf58c94e69", "a160b5a6-74e8-4ca9-b3dc-e4e5c147e011", "d7574be9-4f01-4dbf-85c0-602e558fb150"],
  [2018, "206f5517-12c3-40e0-9494-c75d2e410c64", "1d8845d2-9a88-4b9f-a25d-81a9cbec028f", "e879ebc7-738a-4132-9823-264603649420", "f350fe3b-24c3-4ffc-ae3b-49181b305e32"],
  [2017, "38a2cce2-3639-43f9-ab59-8097b202e57e", "abc0afd1-5338-4346-bc1b-0621792264f4", "b6f56870-2f94-479d-92cd-9e6dedfea1d6", "c8e40b8e-9386-4cf5-8dda-9cd8f225cdea"],
  [2016, "8940f53e-74e5-486c-b5ed-458a935d98aa", "13ee4f38-da9b-499e-b192-494a43f8b962", "a0265da3-0146-48c0-a0f5-50920e1b3d2a", "85fa5795-5696-49aa-8fbf-f7a4c8c83abb", true],
  [2015, "73602f89-08fc-435b-880b-691bfbe96123", "fc9ae221-a99c-4aad-8a19-6a5270a4ceb9", "3a9c8481-b3f9-42b8-8f68-79d995308031", "681d3cf9-8494-4a57-8c41-7a7c6ebde7c2", true],
  [2014, "0bb1fb56-74d0-47f4-b4b3-2b574229416d", "0a84a4a3-e5b9-42dc-9a26-09423cb887d6", "c0df89da-0467-4a9c-9c34-64d1c1f1950c", "4c9252b1-eaa2-4586-ac88-22e2979399aa", true],
];

const SITE = "https://open.canada.ca/data";
const shared = { publisher: "Canada Revenue Agency", licence: "Open Government Licence – Canada", licenceUrl: "https://open.canada.ca/en/open-government-licence-canada", wait: 21 };

export const CHARITY_YEARS = FILES.map(([year]) => year);
/** One year is enough: it is only for finding a charity's own website. */
const SITES: DataSource = {
  id: "ca-charity-sites",
  title: "Charities' websites, from the 2024 list",
  page: `${SITE}/en/dataset/80c00cdb-1358-415c-bb8b-0de7f12675b8`,
  url: `${SITE}/dataset/80c00cdb-1358-415c-bb8b-0de7f12675b8/resource/e3567bb5-5d98-44d0-b0e8-9cdd3732c9e4/download/weburl_2024_updated.csv`,
  file: "ca-charity-sites.csv.gz",
  covers: "The website the tax agency has on file for a charity. About four in ten Alberta charities have one there.",
  leavesOut: "Mailboxes some charities typed there, which we drop, and pages on shared sites such as Facebook.",
  ...shared,
};

export const CHARITY_SOURCES: DataSource[] = [SITES, ...FILES.flatMap(([year, page, who, money, gifts, plain]) => {
  const one = (kind: string, title: string, id: string, name: string, covers: string, leavesOut: string): DataSource => ({
    id: `ca-charity-${kind}-${year}`,
    title: `${title}, ${year}`,
    page: `${SITE}/en/dataset/${page}`,
    url: `${SITE}/dataset/${page}/resource/${id}/download/${name}.csv`,
    file: `ca-charity-${kind}-${year}.csv.gz`,
    covers,
    leavesOut,
    ...shared,
  });
  return [
    one("names", "Registered charities", who, `ident_${year}_updated`, "Every charity in Canada that filed a return for a year ending in that calendar year: its name, number, kind and town.", "Charities that hadn't filed when the list was made. Street addresses are in the downloaded file on your computer, but never reach a page."),
    one("money", "What registered charities took in and spent", money, `financial_d_and_schedule_6_${year}${plain ? "" : "_updated"}`, "Income by where it came from, and spending by purpose, as each charity reported it.", "Corrections: the agency publishes what charities reported, typing errors included. Small charities give one figure for all governments together."),
    one("gifts", "Gifts between registered charities", gifts, `qualified_donees_${year}_updated`, "Each gift a charity reported making to another charity or public body that can receive one.", "Grants to anyone who isn't a registered charity or similar body."),
  ];
})];
