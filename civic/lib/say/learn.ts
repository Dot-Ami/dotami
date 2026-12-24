import type { Citation } from "../money/rules.ts";
import { CHECKED_ON } from "./routes.ts";

const read = (title: string, url: string, quote?: string): Citation => ({ title, url, quote, seen: "page", on: CHECKED_ON });

const ESTIMATES = "https://open.alberta.ca/dataset/65514c30-e9f9-4951-9bae-7134edbe293c/resource/71713b5f-01ab-4ec5-9c01-7e49aec66fc1/download/budget-2026-estimates-government-2026-27.pdf";
const FISCAL_PLAN = "https://open.alberta.ca/dataset/3393a7b5-07bf-4b9f-8aaf-a6d89273297b/resource/58a8d024-398f-482e-b1c2-81a754a97253/download/budget-2026-fiscal-plan-2026-29.pdf";
const UPDATE = "https://open.alberta.ca/dataset/9c81a5a7-cdf1-49ad-a923-d1ecb42944e4/resource/a00e9d93-a5d0-4c03-9a62-d7c74d397e91/download/tbf-2026-27-second-quarter-fiscal-update-economic-statement.pdf";
const STANDING_ORDERS = "https://www.assembly.ab.ca/docs/default-source/reference/assembly-documents/standingorders.pdf";

/** How a public dollar travels in Alberta, and where a resident can get a word in at each stage. */
export interface Stage {
  title: string;
  what: string;
  who: string;
  /** Where a resident can step in. */
  you: { text: string; href: string } | null;
  citations: Citation[];
}

export const STAGES: Stage[] = [
  {
    title: "Money comes in",
    what: "For April 2026 to March 2027 the province expects about $93.1 billion: about a third from taxes, a third from oil and gas, and the rest from Ottawa, investments and fees.",
    who: "Treasury Board and Finance",
    you: null,
    citations: [read("Alberta revenue", "https://www.alberta.ca/revenue", "Total revenue in 2026-27 is forecast at $93.1 billion.")],
  },
  {
    title: "Ministries say what they need",
    what: "Each ministry works out what it wants to spend. A draft budget goes to the Legislature by the end of February.",
    who: "Ministers and their departments",
    you: { text: "Answer the budget survey while it is open", href: "/say#budget-survey" },
    citations: [read("How the budget is made", "https://www.alberta.ca/budget-process")],
  },
  {
    title: "MLAs question it",
    what: "Committees of MLAs get up to three hours with each ministry's budget. Residents can watch, not speak.",
    who: "Legislative policy committees",
    you: { text: "Give your MLA a question to ask", href: "/say#write-mla" },
    citations: [read("Standing Orders of the Legislative Assembly", STANDING_ORDERS, "the estimates for a ministry shall be considered for a maximum of 3 hours")],
  },
  {
    title: "MLAs vote",
    what: "The vote gives legal permission to spend. The whole budget is normally settled in one vote, without debate at that point. Not everything needs a yearly vote: some spending is already allowed by other laws.",
    who: "All MLAs",
    you: { text: "Ask your MLA how they voted", href: "/say#write-mla" },
    citations: [read("2026-27 Government Estimates, preface", ESTIMATES, "An Appropriation is an authorization to withdraw and expend public money from the General Revenue Fund or another provincial fund."), read("Standing Orders, 59.03", STANDING_ORDERS)],
  },
  {
    title: "Departments spend it",
    what: "Of a $83.9 billion budget, about 36% pays people, 25% goes out as grants, 23% buys supplies and services, and the rest is building grants, interest and other costs. Much of it is passed on to health bodies, school boards and universities, who spend it themselves. The grant list here adds up to about $50 billion, more than the budget’s grants, because it lists that money when it is handed over, while the budget counts school boards, universities and health bodies as part of the province and shows what they pay for.",
    who: "Departments, then health bodies, schools, universities and agencies",
    you: { text: "Follow the grants and contracts", href: "/money" },
    citations: [read("2026-29 Fiscal Plan, schedule 23", FISCAL_PLAN), read("2026-27 second quarter update", UPDATE)],
  },
  {
    title: "Companies are hired",
    what: "From $75,000, a service contract must normally be opened to competition. From $10,000, a department needs a listed reason to skip it, and publishes the contract. Agencies, boards and health bodies don't appear in that list.",
    who: "Departments, approved by a deputy minister",
    you: { text: "See the contracts that raise a question", href: "/questions" },
    citations: [read("Sole-source service contracts", "https://www.alberta.ca/sole-source-contracts", "This database provides information on sole-source contracts of $10,000 or more for services purchased by Alberta government departments."), read("Procurement and Sole-Sourcing Policy", "http://sole-source.dataservices.alberta.ca/web/procurement_policy.pdf")],
  },
  {
    title: "Someone checks",
    what: "The Auditor General audits the books and reports to all MLAs, not to the government. The Public Accounts Committee questions ministries about what was found.",
    who: "The Auditor General and the Public Accounts Committee",
    you: { text: "Suggest an audit", href: "/say#suggest-audit" },
    citations: [read("2026-27 Legislative Assembly Estimates", "https://open.alberta.ca/dataset/f16f578a-b257-44d2-bdf6-649302beed7c/resource/3b424e0e-721a-4017-be29-12a642ddcc0f/download/budget-2026-estimates-legislative-assembly-2026-27.pdf"), read("Public Accounts Committee", "https://www.assembly.ab.ca/assembly-business/committees/PA", "The Standing Committee on Public Accounts reviews the reports of the Auditor General of Alberta and the public accounts of the province.")],
  },
];

/** Who can actually do something, by what you're upset about. */
export const WHO_DECIDES: { about: string; decides: string; ask: string }[] = [
  { about: "Hospitals, schools, highways, provincial grants", decides: "The provincial government", ask: "Your MLA, then the minister" },
  { about: "Local roads, transit, zoning, police budgets, property tax", decides: "Your town, city or county council", ask: "Your councillor, then a council meeting" },
  { about: "The army, employment insurance, immigration, federal contracts", decides: "The federal government", ask: "Your member of Parliament" },
  { about: "What is taught (the curriculum)", decides: "The provincial government", ask: "Your MLA, then the education minister" },
  { about: "School closures, buses, how a school is run", decides: "Your school board, inside provincial rules", ask: "Your trustee" },
  { about: "What a private company does with its own money", decides: "The company, inside the law", ask: "The company, or the body that regulates it" },
];
