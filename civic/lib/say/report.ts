import type { Citation } from "../money/rules.ts";
import { CHECKED_ON as FIRST_READ } from "./routes.ts";

/** Most of this was read with the ways to have a say, and gone over again on this later day. */
export const LAST_CHECKED = "2026-12-25";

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

const read = (title: string, url: string, quote?: string, on = FIRST_READ): Citation => ({ title, url, quote, seen: "page", on });
const searched = (title: string, url: string, quote?: string, on = FIRST_READ): Citation => ({ title, url, quote, seen: "search", on });
const readAgain = (title: string, url: string, quote?: string) => read(title, url, quote, LAST_CHECKED);
const searchedAgain = (title: string, url: string, quote?: string) => searched(title, url, quote, LAST_CHECKED);

const CHILD = "https://www.alberta.ca/report-child-abuse";
const POLICE_COMPLAINTS = "https://www.alberta.ca/policing-complaints-appeals-and-compliments";

/** People in danger or being exploited. Shown first, alone, with nothing to fill in. */
export const URGENT: { name: string; when: string; phone?: string; url?: string; note?: string; citations: Citation[] }[] = [
  { name: "Call", when: "Anyone is in danger right now", phone: "911", citations: [read("Report child abuse, neglect or exploitation", CHILD)] },
  { name: "Your local police, or the RCMP at 310-RCMP", when: "A crime has happened, whoever did it", phone: "310-7267", note: "If it is a sexual offence or exploitation, say so and ask for that unit. You can go with someone you trust.", citations: [searched("RCMP in Alberta: how to report", "https://rcmp.ca/en/alberta/reporting-crime")] },
  { name: "Child Intervention, Alberta", when: "You think a child is being hurt or is at risk", phone: "1-800-638-0715", note: "Open day and night. You may wait in a queue, and calls are recorded. You can stay anonymous. In Alberta, reporting this is the law.", citations: [read("Report child abuse, neglect or exploitation", CHILD, "You will be placed in a queue and informed that calls are recorded")] },
  { name: "Cybertip.ca", when: "Sexual exploitation of a child online", phone: "1-866-658-9022", url: "https://cybertip.ca/en/report/", note: "Report the address you saw. Never search for, save or share such material: that can be a crime, even if you mean to help. Reports sent after hours are read the next business day, so call 911 if a child is in danger now.", citations: [searchedAgain("Cybertip.ca, report", "https://cybertip.ca/en/report/"), searchedAgain("Criminal Code, section 163.1", "https://laws-lois.justice.gc.ca/eng/acts/C-46/section-163.1.html")] },
  { name: "211 Alberta", when: "Someone at home is hurting or controlling you, or someone you know", phone: "211", note: "Family violence help, day or night, by call, text or chat.", citations: [readAgain("Family violence: find supports", "https://www.alberta.ca/family-violence-find-supports")] },
  { name: "Canadian Human Trafficking Hotline", when: "Someone may be trafficked, or you are", phone: "1-833-900-1010", note: "Day and night, in many languages. Confidential, except that it has to report a child being hurt or anyone in immediate danger.", citations: [searchedAgain("Canadian Human Trafficking Hotline, confidentiality", "https://canadianhumantraffickinghotline.ca/our-confidentiality-policy/")] },
];

/** Printed on many official pages, the wanted and missing lists among them, so it is said near the top. */
export const CRIME_STOPPERS = {
  text: "Many official pages still send you to Crime Stoppers. After a data theft in 2026 it stopped taking tips in Edmonton, northern and southern Alberta, and Calgary and Lethbridge police stopped using it. Old tips were in the stolen data. It may restart by phone, so check first, or call the police yourself.",
  citations: [
    searchedAgain("Edmonton and Northern Alberta Crime Stoppers", "https://crimestoppers.ab.ca/", "temporarily suspended tip intake services in our region following a data breach"),
    searchedAgain("Police services suspend Crime Stoppers use (CJWE)", "https://cjwe.ca/2026/11/12/tsuutina-nation-blood-tribe-police-lethbridge-police-suspend-crime-stoppers-use-after-cyberattack/"),
  ],
};

/** Someone police or a family are already looking for. Links only: names and faces go stale, and are shared. */
export const LOOKED_FOR = {
  rules: [
    "Don't approach, follow, photograph or post about them. If you're looking at them now, call 911.",
    "If it's over, call 310-RCMP (310-7267) or your city's police. Say where and when, what they wore or drove, and how sure you are. Ask for a file number.",
    "These lists go out of date, and plenty of people share a name or a face.",
  ],
  links: [
    { label: "Wanted by the RCMP", url: "https://rcmp-grc.gc.ca/en/wanted" },
    { label: "Edmonton Police: most wanted", url: "https://www.edmontonpolice.ca/CrimeFiles/EdmontonsMostWanted/" },
    { label: "Canada's Missing", url: "https://canadasmissing.ca/index-eng.htm" },
    { label: "MissingKids.ca: report a sighting", url: "https://www.missingkids.ca/en/help-us-find/tip-or-sighting/" },
    { label: "Report someone missing in Alberta", url: "https://www.alberta.ca/report-missing-person" },
  ],
  note: "You don't have to wait 24 hours to report someone missing. If they are under 12, elderly, or have a significant mental or developmental disability, call 911.",
  citations: [
    searchedAgain("Wanted by the RCMP", "https://rcmp-grc.gc.ca/en/wanted", "Take no action to apprehend these people."),
    readAgain("Report a missing person", "https://www.alberta.ca/report-missing-person", "You don’t have to wait 24 hours to report someone as missing."),
    readAgain("Report a missing person, when to call 911", "https://www.alberta.ca/report-missing-person", "If a person is under 12, elderly or has significant mental or developmental disabilities, call 911."),
  ],
};

/** What makes a report useful, whoever it goes to. */
export const HOW_TO_REPORT = [
  "Write down what you saw yourself, when, where, and who else was there. Keep what you were told by others separate, and say who told you.",
  "Keep originals: messages, emails, receipts. Copy them, and don't edit, crop or rename the originals.",
  "Don't confront the person, go undercover or set traps. It can put you in danger and ruin the case.",
  "Don't post it. A name online can warn someone guilty, wreck someone innocent and change what witnesses remember. In Alberta it can also get you sued.",
  "Get a file number and the officer's name. If nothing happens, ask for a supervisor. After that, complain within a year.",
  "Complaints about municipal and First Nations police go to the Police Review Commission. So does a serious injury or a crime by any officer in Alberta, the RCMP included. Other complaints about the RCMP go to the detachment or the Civilian Review and Complaints Commission. If the RCMP's answer doesn't satisfy you, you have 60 days to ask for a review.",
];

/** Where the line on police complaints comes from. */
export const COMPLAINTS_SOURCE: Citation = readAgain("Policing complaints, appeals and compliments", POLICE_COMPLAINTS, "allegations of criminal or statutory offences involving police officers in Alberta, including RCMP members");

export const OFFICES: Office[] = [
  {
    id: "police",
    name: "Police: fraud and corruption",
    handles: "Bribery, fraud, theft, breach of trust. For provincial or municipal officials and businesses, start with your local police. For federal ones, the RCMP.",
    anonymous: "Ask an officer how to stay confidential before you give details. A 911 call is recorded.",
    bring: "Documents and dates. Say how you know.",
    notes: ["Get a file number, even if nothing seems to happen."],
    contact: [{ label: "RCMP in Alberta: how to report", url: "https://rcmp.ca/en/alberta/reporting-crime" }, { label: "RCMP: reporting corruption", url: "https://rcmp.ca/en/federal-policing/economic-and-financial-crime/corruption" }],
    citations: [searched("RCMP, corruption", "https://rcmp.ca/en/federal-policing/economic-and-financial-crime/corruption", "Contact your local police if you know about an act of corruption that involves businesses, municipal or provincial government employees, or municipal or provincial government institutions.")],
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
    contact: [{ label: "Bid-rigging", url: "https://competition-bureau.canada.ca/en/bid-rigging-price-fixing-and-other-agreements-between-competitors" }, { label: "Cheating on federal contracts: online form", url: "https://ised-isde.canada.ca/site/report-cheating-federal-government-contracts/en" }],
    citations: [searched("Competition Bureau, whistleblower protection", "https://competition-bureau.canada.ca/bid-rigging-price-fixing-and-other-agreements-between-competitors/protection-whistleblowers")],
  },
  {
    id: "tax",
    name: "Canada Revenue Agency, Leads Program",
    handles: "A person, business or charity cheating on tax or misusing charity money.",
    anonymous: "You don't have to give your name. But the facts can point to you if few people know them, and in rare cases a lead is used in court.",
    bring: "Copies, never originals.",
    notes: ["You won't be told what happens, and a lead can't be withdrawn."],
    contact: [{ label: "Submit a lead", url: "https://www.canada.ca/en/revenue-agency/programs/about-canada-revenue-agency-cra/suspected-tax-cheating-in-canada-overview/submit-lead.html" }],
    citations: [searched("CRA, submit a lead", "https://www.canada.ca/en/revenue-agency/programs/about-canada-revenue-agency-cra/suspected-tax-cheating-in-canada-overview/submit-lead.html", "Once you submit a lead, you cannot take it back"), readAgain("CRA, how a lead is kept private", "https://www.canada.ca/en/revenue-agency/programs/about-canada-revenue-agency-cra/suspected-tax-cheating-in-canada-overview/privacy.html", "the information in a lead could indirectly reveal your identity if you are the only one who knows about it")],
  },
  {
    id: "laundering",
    name: "FINTRAC, money laundering",
    handles: "Hiding where money came from, paying for terrorism, or getting round sanctions.",
    anonymous: "Yes. In rare cases a court can make it hand over what you sent.",
    bring: "The companies, accounts, dates and amounts, and why they don't add up.",
    notes: ["By law it can't tell you what happens next. If it's urgent, go to the police."],
    contact: [{ label: "Give information", url: "https://fintrac-canafe.canada.ca/individuals-individus/vol/1-eng" }],
    citations: [searchedAgain("FINTRAC, voluntary information", "https://fintrac-canafe.canada.ca/individuals-individus/vol/1-eng", "By law, FINTRAC cannot follow up with you or comment on any information provided.")],
  },
  {
    id: "border",
    name: "Border Watch Line",
    handles: "False passports or papers, and people brought in or staying on false statements.",
    anonymous: "Yes",
    bring: "What you saw or were shown, where and when.",
    notes: ["1-888-502-9060, Monday to Friday, 9 to 9 Eastern.", "Officers can compare photos and fingerprints. You can't, and neither can a website. An accent, a new name or no history online is not evidence."],
    contact: [{ label: "Border Watch Line", url: "https://cbsa-asfc.gc.ca/security-securite/bwl-lsf-eng.html" }],
    citations: [searchedAgain("Border Watch Line", "https://cbsa-asfc.gc.ca/security-securite/bwl-lsf-eng.html"), readAgain("Reporting immigration fraud", "https://www.canada.ca/en/immigration-refugees-citizenship/services/protect-fraud/report-fraud.html"), readAgain("How passport applications are checked", "https://www.canada.ca/en/immigration-refugees-citizenship/corporate/transparency/digital-transparency-advanced-data-analytics/passport-automation.html", "The program has used facial recognition since 2010.")],
  },
  {
    id: "scams",
    name: "Canadian Anti-Fraud Centre",
    handles: "Scams and stolen identity, even if you lost no money.",
    anonymous: "Yes, if you choose to.",
    bring: "Messages, numbers, addresses, and how any money was sent.",
    notes: ["1-888-495-8501, weekdays. Call it yourself: scammers have pretended to be this office.", "It gathers reports and helps police. Tell your local police and your bank too."],
    contact: [{ label: "Report a scam", url: "https://antifraudcentre-centreantifraude.ca/report-signalez-eng.htm" }],
    citations: [searchedAgain("Canadian Anti-Fraud Centre, report", "https://antifraudcentre-centreantifraude.ca/report-signalez-eng.htm", "option to report anonymously if you wish")],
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
