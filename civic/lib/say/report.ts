import type { Citation } from "../money/rules.ts";
import { CHECKED_ON } from "./routes.ts";

/**
 * Where to take evidence of wrongdoing: to people with the power to investigate, never to a feed.
 * This tool can show a pattern in spending. It can't find out who did what, and it must not try:
 * naming a person in public can tip off someone guilty, ruin someone innocent, taint what
 * witnesses remember and stop victims coming forward.
 *
 * For anything involving a child, trafficking or danger, the screen shows the numbers and nothing
 * else: no form, no notes, no suggestion to look for more.
 */
export interface Office {
  id: string;
  name: string;
  handles: string;
  /** "yes", "no", or the condition, in words. */
  anonymous: string;
  bring: string;
  notes: string[];
  contact: { label: string; url?: string; phone?: string }[];
  citations: Citation[];
}

const read = (title: string, url: string, quote?: string): Citation => ({ title, url, quote, seen: "page", on: CHECKED_ON });
const searched = (title: string, url: string, quote?: string): Citation => ({ title, url, quote, seen: "search", on: CHECKED_ON });

const CHILD = "https://www.alberta.ca/report-child-abuse";
const POLICE_COMPLAINTS = "https://www.alberta.ca/policing-complaints-appeals-and-compliments";

/** People in danger or being exploited. Shown first, alone, with nothing to fill in. */
export const URGENT: { name: string; when: string; phone?: string; url?: string; note?: string; citations: Citation[] }[] = [
  { name: "Call", when: "Anyone is in danger right now", phone: "911", citations: [read("Report child abuse, neglect or exploitation", CHILD)] },
  { name: "Your local police, or the RCMP at 310-RCMP", when: "A crime has happened, whoever did it", phone: "310-7267", note: "Say you have information about a sexual offence or exploitation and ask for that unit. You can go with someone you trust.", citations: [searched("RCMP in Alberta: how to report", "https://rcmp.ca/en/alberta/reporting-crime")] },
  { name: "Child Intervention, Alberta", when: "You think a child is being hurt or is at risk", phone: "1-800-638-0715", note: "Open day and night. You may wait in a queue, and calls are recorded. You can stay anonymous. In Alberta, reporting this is the law.", citations: [read("Report child abuse, neglect or exploitation", CHILD, "You will be placed in a queue and informed that calls are recorded")] },
  { name: "Cybertip.ca", when: "Sexual exploitation of a child online", url: "https://cybertip.ca/en/report/", note: "Report the address you saw. Never search for, save or share such material: that is a crime, even to help.", citations: [searched("Cybertip.ca, report", "https://cybertip.ca/en/report/")] },
  { name: "Canadian Human Trafficking Hotline", when: "Someone may be trafficked, or you are", phone: "1-833-900-1010", note: "Confidential, day and night, in many languages.", citations: [searched("Canadian Human Trafficking Hotline", "https://www.canadianhumantraffickinghotline.ca/")] },
];

/** What makes a report useful, whoever it goes to. */
export const HOW_TO_REPORT = [
  "Write down what you saw yourself, when, where, and who else was there. Keep what you were told by others separate, and say who told you.",
  "Keep originals: messages, emails, receipts. Copy them, and don't edit, crop or rename the originals.",
  "Don't confront the person, go undercover or set traps. It can put you in danger and ruin the case.",
  "Don't post it. A name online can warn someone guilty, wreck someone innocent and change what witnesses remember. In Alberta it can also get you sued.",
  "Get a file number and the officer's name. If nothing happens, ask for a supervisor. After that, complaints about municipal and First Nations police go to the Police Review Commission. For the RCMP, go to the detachment or the Civilian Review and Complaints Commission. Complain within a year.",
];

/** Where the line on police complaints comes from. */
export const COMPLAINTS_SOURCE: Citation = read("Policing complaints, appeals and compliments", POLICE_COMPLAINTS, "generally be submitted within one year");

export const OFFICES: Office[] = [
  {
    id: "police",
    name: "Police: fraud and corruption",
    handles: "Bribery, fraud, theft, breach of trust. For provincial or municipal officials and businesses, start with your local police. For federal ones, the RCMP.",
    anonymous: "Ask an officer how to stay confidential before you give details. A 911 call is recorded.",
    bring: "Documents and dates. Say how you know.",
    notes: ["Crime Stoppers stopped taking tips in Edmonton and northern Alberta after a data breach in 2026, and Calgary and Lethbridge police paused using it. Many official pages still send people there. Check before you use it."],
    contact: [{ label: "RCMP in Alberta: how to report", url: "https://rcmp.ca/en/alberta/reporting-crime" }, { label: "RCMP: reporting corruption", url: "https://rcmp.ca/en/federal-policing/economic-and-financial-crime/corruption" }],
    citations: [searched("RCMP, corruption", "https://rcmp.ca/en/federal-policing/economic-and-financial-crime/corruption", "Contact your local police if you know about an act of corruption that involves businesses, municipal or provincial government employees, or municipal or provincial government institutions."), searched("Edmonton and Northern Alberta Crime Stoppers", "https://crimestoppers.ab.ca/", "temporarily suspended tip intake services in our region following a data breach")],
  },
  {
    id: "public-interest",
    name: "Public Interest Commissioner of Alberta",
    handles: "Wrongdoing inside the provincial public sector: breaking the law, danger to people or the environment, gross mismanagement of public money.",
    anonymous: "The office may accept it.",
    bring: "What happened, where, when, and any document that shows it.",
    notes: ["Made for public employees. Protection from being punished starts when an employee takes it to their supervisor, the Designated Officer or the Commissioner, not when they tell anyone else. The office may also take a complaint from the public, but doesn't have to.", "It may turn away things discovered more than two years earlier. It passes crimes to police."],
    contact: [{ label: "Public Interest Commissioner", url: "https://yourvoiceprotected.ca/" }, { label: "Whistleblower protection (Government of Alberta)", url: "https://www.alberta.ca/public-sector-whistleblower-protection" }],
    citations: [read("Public sector whistleblower protection", "https://www.alberta.ca/public-sector-whistleblower-protection", "investigate disclosures of wrongdoing and complaints of reprisals made by employees to whom the act applies"), searched("Public Interest Commissioner, questions", "https://yourvoiceprotected.ca/faq/")],
  },
  {
    id: "ethics",
    name: "Ethics Commissioner of Alberta",
    handles: "An MLA or minister using the office for private gain, and lobbying that breaks the Lobbyists Act.",
    anonymous: "No. A request about an MLA must be written, signed and say who you are.",
    bring: "The exact act, the date, and which private interest it served.",
    notes: ["Within two years of the act, and not during an election.", "Most requests fail for being about something else: in 2025-26, 2,899 of 2,924 were outside its powers.", "If yours is refused as baseless, the MLA and the Speaker are told."],
    contact: [{ label: "Ethics Commissioner", url: "https://www.ethicscommissioner.ab.ca/" }],
    citations: [read("Investigations, Office of the Ethics Commissioner, 2026", "https://www.ethicscommissioner.ab.ca/media/3613/investigations-2026.pdf", "Requests for investigation cannot be anonymous."), read("Annual report 2025-26", "https://www.ethicscommissioner.ab.ca/media/3755/annual-report-for-april-1-2025-to-march-31-2026.pdf")],
  },
  {
    id: "elections",
    name: "Elections Alberta, Election Commissioner",
    handles: "Illegal donations or campaign spending, and breaches of the election, recall and initiative laws.",
    anonymous: "Yes, if there is enough evidence with it.",
    bring: "The filing or receipt that shows it. Suspicion alone is turned away.",
    notes: ["Complain within a year. Complaints are kept confidential, and only findings against someone are published."],
    contact: [{ label: "Submit a complaint", url: "https://www.elections.ab.ca/investigations/complaints/submitting-a-complaint/" }],
    citations: [read("Submitting a complaint, Elections Alberta", "https://www.elections.ab.ca/investigations/complaints/submitting-a-complaint/", "The Election Commissioner can act on an anonymous complaint if the complaint is accompanied by sufficient evidence.")],
  },
  {
    id: "competition",
    name: "Competition Bureau of Canada",
    handles: "Bid-rigging and price-fixing: competitors agreeing who wins.",
    anonymous: "Yes, if you want. Whistleblowers given a promise of confidentiality are protected by law.",
    bring: "Bids, emails or patterns across several tenders.",
    notes: ["Bid-rigging carries up to 14 years in prison.", "For federal contracts there is also a tip line shared with the RCMP: 1-844-365-1616."],
    contact: [{ label: "Bid-rigging", url: "https://competition-bureau.canada.ca/en/bid-rigging-price-fixing-and-other-agreements-between-competitors" }],
    citations: [searched("Competition Bureau, whistleblower protection", "https://competition-bureau.canada.ca/bid-rigging-price-fixing-and-other-agreements-between-competitors/protection-whistleblowers")],
  },
  {
    id: "tax",
    name: "Canada Revenue Agency, Leads Program",
    handles: "A person, business or charity cheating on tax or misusing charity money.",
    anonymous: "Yes",
    bring: "Copies, never originals.",
    notes: ["You won't be told what happens, and a lead can't be withdrawn."],
    contact: [{ label: "Submit a lead", url: "https://www.canada.ca/en/revenue-agency/programs/about-canada-revenue-agency-cra/suspected-tax-cheating-in-canada-overview/submit-lead.html" }],
    citations: [searched("CRA, submit a lead", "https://www.canada.ca/en/revenue-agency/programs/about-canada-revenue-agency-cra/suspected-tax-cheating-in-canada-overview/submit-lead.html", "Once you submit a lead, you cannot take it back")],
  },
  {
    id: "securities",
    name: "Alberta Securities Commission",
    handles: "Investment fraud, insider trading, false statements to investors.",
    anonymous: "Yes, by leaving the contact boxes blank. It may limit what they can do.",
    bring: "Offering documents, account statements, messages.",
    notes: ["Whistleblower line: 1-833-295-4387."],
    contact: [{ label: "Submit a tip", url: "https://asc.ca/enforcement/office-of-the-whistleblower/submit-a-tip" }],
    citations: [searched("ASC, submit a tip", "https://asc.ca/enforcement/office-of-the-whistleblower/submit-a-tip", "You can make an anonymous tip by leaving blank all contact information in the Whistleblower Submission Form (Form A).")],
  },
  {
    id: "ombudsman",
    name: "Alberta Ombudsman",
    handles: "Being treated unfairly by a provincial body or municipality, after its own appeals are used up.",
    anonymous: "No",
    bring: "The decision, your appeal, and the answer.",
    notes: ["It can recommend, not order.", "It has warned that complaints written by AI often get facts and laws wrong. Write it yourself."],
    contact: [{ label: "Alberta Ombudsman", url: "https://www.ombudsman.ab.ca/" }],
    citations: [searched("Alberta Ombudsman, notice on AI-written complaints", "https://www.ombudsman.ab.ca/ai-notice/")],
  },
];
