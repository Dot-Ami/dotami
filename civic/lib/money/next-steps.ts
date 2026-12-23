import type { RuleId } from "./leads.ts";
import { RULES } from "./rules.ts";

/**
 * How to take a question further, one public record at a time, and what to try when a door shuts.
 * Each step says what it would settle either way, so an answer that clears the department counts
 * as much as one that doesn't. The steps are the same for every organisation; only the facts
 * filled in differ. They lead to records and to the people whose job is to investigate, never to
 * a person's private life.
 */
export type StepId = "row" | "tender" | "ask" | "request" | "registry" | "lobbying" | "donations" | "audit" | "hand-over";

export interface Step {
  id: StepId;
  title: string;
  how: string;
  /** What each answer would mean. */
  settles: { clears: string; deepens: string };
  cost: string;
  link?: { label: string; url: string };
  /** When this comes back empty, late or refused. */
  ifStuck: string[];
}

export interface CaseFacts {
  rule: RuleId;
  buyer: string;
  vendor: string;
  numbers: string[];
  years: string;
  about: "vendor" | "department";
}

export function nextSteps(facts: CaseFacts): Step[] {
  const rule = RULES[facts.rule];
  const numbers = facts.numbers.slice(0, 6).join(", ");
  const steps: Step[] = [
    {
      id: "row",
      title: "Check the government's own record first",
      how: `Open the province's table and find ${facts.about === "vendor" ? `${facts.vendor} under ${facts.buyer}` : "the contracts listed below"}. Our copy can be out of date, and a correction may already be there.`,
      settles: { clears: facts.about === "vendor" ? "The record has been corrected, or we joined two organisations that aren't the same." : "The records have been corrected, and the bunching is gone.", deepens: "It says what we say it says." },
      cost: "Free, ten minutes",
      link: { label: "Sole-source contracts table", url: "https://www.alberta.ca/sole-source-contracts-disclosure-table" },
      ifStuck: ["If the row has gone, note the date. Ask the department why it was removed: a removed row is a record too."],
    },
    {
      id: "ask",
      title: "Ask the department, politely, in writing",
      how: "Send the question at the top of this page to the ministry, with the contract numbers. Give them two weeks. Many of these have an ordinary answer, and a fair file includes it.",
      settles: { clears: "They give a reason you can check.", deepens: "The answer doesn't match the record, or none comes." },
      cost: "Free",
      link: { label: "Alberta government contacts", url: "https://www.alberta.ca/contact" },
      ifStuck: ["Ask your MLA to put the same question to the minister. MLAs get answers that residents don't.", "Ask the vendor too. They often know the history better than anyone, and they deserve the chance to answer."],
    },
    {
      id: "request",
      title: "Request the file behind the decision",
      how: `Under the Access to Information Act, ask ${facts.about === "vendor" ? facts.buyer : "Treasury Board and Finance"} for: ${rule.ask.map((a) => a[0].toLowerCase() + a.slice(1).replace(/\.$/, "")).join("; ")}.`,
      settles: { clears: "The justification was written at the time and holds up.", deepens: "There is no justification, or it was written afterwards." },
      cost: "$25, 30 business days",
      link: { label: "Make an access request", url: "https://www.alberta.ca/access-to-information-requests" },
      ifStuck: [
        "“No records”: ask for the retention schedule that let them be destroyed, and for the invoices and payment records, which are kept longest.",
        "Blacked out: ask for a review by the Information and Privacy Commissioner within 60 business days. It's free.",
        "Too expensive: narrow it to one contract and one month around its start date.",
        "Too slow: file it as a continuing request ($50), so later records come to you.",
      ],
    },
  ];
  if (facts.about === "vendor") {
    steps.splice(1, 0,
    {
      id: "tender",
      title: "Look for an earlier tender",
      how: `Search Alberta's tender site for ${numbers ? `the contract number${facts.numbers.length === 1 ? "" : "s"} (${numbers})` : facts.vendor}. A sole-source contract may carry on work that was opened to everyone years before.`,
      settles: { clears: "There was a competition, and this continues it.", deepens: "There is no trace of one." },
      cost: "Free, half an hour",
      link: { label: "Alberta Purchasing Connection", url: "https://purchasing.alberta.ca/" },
      ifStuck: ["Old postings drop off. Search the vendor's name with the words “award” and the department on a general search engine, and in the Internet Archive.", "Ask the department for the posting number."],
    },
    );
    steps.push(
      {
        id: "registry",
        title: "Find out who the company is",
        how: "A registry agent will sell you the public record for an Alberta corporation: when it was formed, its directors and its largest registered shareholders. For a federal company, Corporations Canada shows people with significant control for free.",
        settles: { clears: "An established firm with no tie to the department.", deepens: "It was formed just before the contract, or shares directors with another supplier." },
        cost: "$5.30 government fee plus the agent's fee",
        link: { label: "Find corporation details", url: "https://www.alberta.ca/find-corporation-details" },
        ifStuck: [
          "A holding company owns it: search that one next. Two or three steps usually reach a name.",
          "The trail ends at a lawyer's address: Alberta has no public list of who really owns a company, so note where it stopped. Police and auditors can go further.",
          "Look at the date it was formed beside the date of the first contract. That needs no names at all.",
        ],
      },
      {
        id: "lobbying",
        title: "See whether they lobbied",
        how: `Search ${facts.vendor} in Alberta's lobbyist registry for ${facts.years}. A registration shows which department they talked to and about what.`,
        settles: { clears: "No registration, or one about something else.", deepens: "They were lobbying this department about this work, in the months before." },
        cost: "Free",
        link: { label: "Alberta Lobbyist Registry", url: "https://albertalobbyistregistry.ca/" },
        ifStuck: ["Try the parent company, and the consulting firms that lobby for others.", "Lobbying is legal and registering is what the law asks for. It's a date to put on the timeline, not a mark against anyone."],
      },
      {
        id: "donations",
        title: "Check organisation donations",
        how: `Search ${facts.vendor} in Elections Alberta's contributor search. Companies could give to parties until 2015 and again since July 4, 2025. Look up the organisation, not its staff.`,
        settles: { clears: "Nothing recorded, or amounts and dates with no connection.", deepens: "A donation close in time to the contract. That is still legal for most companies." },
        cost: "Free",
        link: { label: "Elections Alberta contributor search", url: "https://efpublic.elections.ab.ca/efContributorSearch.cfm?MID=CT" },
        ifStuck: ["Names are as filed and often misspelled. Try the numbered company and the trade name."],
      },
    );
  }
  steps.push(
    {
      id: "audit",
      title: "See whether an auditor has been here",
      how: `Search the Auditor General's reports for ${facts.about === "vendor" ? facts.buyer : "sole-sourcing"}, and its list of recommendations not yet carried out.`,
      settles: { clears: "It was looked at and explained.", deepens: "The same weakness was found before and not fixed." },
      cost: "Free",
      link: { label: "Auditor General: recommendations", url: "https://www.oag.ab.ca/news-section/recommendations-to-government/" },
      ifStuck: ["Suggest an audit. A pattern across years with row numbers is exactly what they can use."],
    },
    {
      id: "hand-over",
      title: "Hand it to someone with the power to look",
      how: "If the answers don't add up, stop digging and pass on the file: what the records show, what you asked, what came back. Auditors and police can demand what you can only request.",
      settles: { clears: "They look and close it. That's a result.", deepens: "They open it, with powers you don't have." },
      cost: "Free",
      link: { label: "Where to report wrongdoing", url: "/report" },
      ifStuck: ["No reply in a month: write again with the date of the first letter, and copy your MLA.", "Send it to a newsroom that checks before it publishes. Give them the rows, not your theory."],
    },
  );
  return steps;
}

/** A starting text for the access request. The person edits and sends it; nothing is sent from here. */
export function requestDraft(facts: CaseFacts): string {
  const rule = RULES[facts.rule];
  const about = facts.about === "vendor" ? `contracts between ${facts.buyer} and ${facts.vendor}` : "new sole-source service contracts valued from $70,000 to $80,000";
  return [
    `To: Access to Information office, ${facts.about === "vendor" ? facts.buyer : "Treasury Board and Finance"}`,
    "",
    `Under the Access to Information Act, I request records about ${about}, for ${facts.years}.`,
    ...(facts.numbers.length ? ["", `Contract numbers: ${facts.numbers.slice(0, 20).join(", ")}.`] : []),
    "",
    "Please provide:",
    ...rule.ask.map((line, i) => `${i + 1}. ${line}`),
    "",
    "I don't need personal information about private individuals. If part of a record is withheld, please release the rest and say which section of the Act applies.",
    "",
    "[your name and how to reach you]",
  ].join("\n");
}
