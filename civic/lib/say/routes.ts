import type { Citation } from "../money/rules.ts";

/**
 * Every way an Albertan can have a say in provincial and local decisions that we could check,
 * easiest first. Open or closed is worked out from the date, not typed in, because windows shut:
 * on 2026-12-23 two of the best-known routes (citizen initiatives and recalling an MLA) were
 * already closed until after the next election, while most guides online still described them as open.
 *
 * Rules change often here. `CHECKED_ON` is when each was read; past STALE_AFTER_DAYS every card
 * says to check before relying on it.
 */
export const CHECKED_ON = "2026-12-23";
export const STALE_AFTER_DAYS = 60;

export interface Window {
  /** First day it is shut (inclusive). */
  shutFrom?: string;
  /** First day it is open again; absent when nobody can say yet. */
  opensOn?: string;
  /** Last day it can be used, for something with one deadline. */
  lastDay?: string;
  why: string;
}

export interface Route {
  id: string;
  step: "know" | "speak" | "look" | "gather" | "join" | "decide";
  title: string;
  /** What it can do, in one line. */
  can: string;
  who: string;
  how: string[];
  costs: string;
  takes: string;
  limits: string[];
  window?: Window;
  /** For running for office: the day of the next general vote. */
  nextVote?: string;
  links: { label: string; url: string }[];
  citations: Citation[];
}

const read = (title: string, url: string, quote?: string): Citation => ({ title, url, quote, seen: "page", on: CHECKED_ON });
const searched = (title: string, url: string, quote?: string): Citation => ({ title, url, quote, seen: "search", on: CHECKED_ON });

const PETITIONS = "https://www.assembly.ab.ca/assembly-business/assembly-records/petitions";
const STANDING_ORDERS = "https://www.assembly.ab.ca/docs/default-source/reference/assembly-documents/standingorders.pdf";
const ATIA_GUIDE = "https://www.alberta.ca/system/files/atia-access-to-information-guide.pdf";
const INITIATIVE = "https://www.elections.ab.ca/recall-initiative/initiative/initiative-process/";
const RECALL = "https://www.elections.ab.ca/recall-initiative/recall/recall-process/";
const MUNICIPAL_PETITION = "https://open.alberta.ca/dataset/e16124d4-64e6-4daa-b29d-a58eb28ec714/resource/d41b4ef0-35a9-428c-960b-7312e6842784/download/ma-petition-to-council-2026.pdf";

export const STEPS: Record<Route["step"], { title: string; line: string }> = {
  know: { title: "Know who answers to you", line: "Five minutes. Nothing to file." },
  speak: { title: "Say what you think", line: "An evening or less." },
  look: { title: "Make them show you", line: "Ask for the records behind a decision." },
  gather: { title: "Bring others with you", line: "Weeks. Better with a group." },
  join: { title: "Get a seat at the table", line: "Boards, committees and organisations." },
  decide: { title: "Change the law, or make it", line: "The longest road, and it is open to you." },
};

export const ROUTES: Route[] = [
  {
    id: "write-mla",
    step: "know",
    title: "Write to your MLA",
    can: "Your MLA can ask a minister your question, raise it in the Legislature, present your petition and sit on the committees that question spending.",
    who: "Anyone. You'll be taken most seriously by the MLA for where you live.",
    how: ["Find your riding, then your MLA's office below.", "Ask one question, name the contract or program, and say what answer you want.", "Ask for a reply in writing. If the MLA isn't in cabinet, ask whether they'd put it to the minister as a written question."],
    costs: "Free",
    takes: "Half an hour",
    limits: ["An MLA doesn't have to answer or agree.", "MLAs in cabinet can't present petitions or bring private members' bills."],
    links: [{ label: "Riding maps (Elections Alberta)", url: "https://www.elections.ab.ca/resources/maps/" }, { label: "MLA list (Legislative Assembly)", url: "https://www.assembly.ab.ca/members/members-of-the-legislative-assembly" }],
    citations: [read("Members of the Legislative Assembly", "https://www.assembly.ab.ca/members/members-of-the-legislative-assembly", "the representative in a given constituency is best positioned to advocate on behalf of each of their constituents.")],
  },
  {
    id: "budget-survey",
    step: "speak",
    title: "Answer the Budget 2027 survey",
    can: "Tells the government what you want the next provincial budget to spend on, before it is written.",
    who: "All Albertans. Groups can also send a written submission.",
    how: ["Fill in the online survey.", "Name programs, not just topics: “more for X, less for Y” is easier to act on."],
    costs: "Free",
    takes: "10 to 15 minutes",
    limits: ["It is advice. Nothing binds the government to follow it.", "Written submissions won't be made public."],
    window: { lastDay: "2027-01-04", why: "The survey closes on January 4, 2027. The budget is expected in February." },
    links: [{ label: "Budget 2027 consultation", url: "https://www.alberta.ca/budget-2027-consultation" }],
    citations: [read("Budget 2027 consultation", "https://www.alberta.ca/budget-2027-consultation", "All Albertans can share their views and ideas through the online survey by January 4, 2027.")],
  },
  {
    id: "council",
    step: "speak",
    title: "Speak to your town or city council",
    can: "Puts your question to the people who decide local taxes, zoning, roads, police budgets and grants, in public.",
    who: "Anyone may watch a public meeting. Speaking is by request, under each council's own rules.",
    how: ["Ask the municipal clerk how to get on the agenda, and by when.", "For zoning and planning bylaws, look for the public hearing, which must be held before second reading.", "Bring one page councillors can keep."],
    costs: "Free",
    takes: "An evening",
    limits: ["There is no automatic right to speak at an ordinary meeting.", "Municipalities can no longer add planning hearings on housing beyond those the law requires."],
    links: [{ label: "Taking part in municipal government", url: "https://www.alberta.ca/public-participation-in-municipal-government" }],
    citations: [read("Public participation in municipal government", "https://www.alberta.ca/public-participation-in-municipal-government", "Members of the public may request to be included on a council meeting agenda and should contact their local administration to obtain information regarding council’s procedures on making presentations at council meetings.")],
  },
  {
    id: "committee",
    step: "speak",
    title: "Write to a Legislature committee",
    can: "Puts your evidence in front of MLAs reviewing a law or a report. The Public Accounts Committee questions ministries on their spending.",
    who: "Anyone, when a committee has asked for submissions.",
    how: ["Check the committees page for an open call.", "Write to the committee clerk before the deadline, with your main point first.", "Between calls, ask an MLA who sits on Public Accounts to put your question."],
    costs: "Free",
    takes: "A few hours",
    limits: ["There is no general right to appear in person.", "Submissions and the names of the people who send them may be made public."],
    links: [{ label: "Committees", url: "https://www.assembly.ab.ca/assembly-business/committees" }, { label: "Public Accounts Committee", url: "https://www.assembly.ab.ca/assembly-business/committees/PA" }],
    citations: [read("Legislative committees", "https://www.assembly.ab.ca/assembly-business/committees", "Committees allow for an in-depth review of issues and permit public and stakeholder input into the legislative process through written submissions and hearings.")],
  },
  {
    id: "suggest-audit",
    step: "look",
    title: "Suggest an audit to the Auditor General",
    can: "The Auditor General can open a department's books and report to every MLA. A well-documented suggestion goes into planning future audits.",
    who: "Anyone, any time.",
    how: ["Send the pattern, not one contract: the department, the years, the dollars and where you got them.", "Say what you couldn't find out, because that is what an auditor can."],
    costs: "Free",
    takes: "An hour or two",
    limits: ["The office doesn't promise to look into a suggestion, take up individual disputes, audit municipalities or judge policy."],
    links: [{ label: "Contact the Auditor General", url: "https://www.oag.ab.ca/about/contact/suggest-an-audit/" }],
    citations: [read("Auditor General of Alberta, questions and answers", "https://www.oag.ab.ca/about/faqs/", "If you contact us with an idea or suggestion, we will consider it during the planning of future audit work.")],
  },
  {
    id: "access-request",
    step: "look",
    title: "Ask for the records",
    can: "Gets the contract, the justification for skipping competition, the approval and the emails about it.",
    who: "Anyone, under the Access to Information Act.",
    how: ["Write to the department that holds the records. Name the contract number, the vendor and the dates.", "Ask for few, exact things. A request that is too broad can be refused.", "To keep following the money, ask for a continuing request: it can run for up to two years."],
    costs: "$25, or $50 for a continuing request. More if there is a lot to copy.",
    takes: "30 business days, and often longer",
    limits: ["Business secrets, advice to cabinet and other people's privacy can be held back.", "Send one request at a time: several at once let the department take longer.", "If you don't answer a question about your request within 30 business days, it can be closed."],
    links: [{ label: "Make an access request", url: "https://www.alberta.ca/access-to-information-requests" }],
    citations: [read("Access to information requests", "https://www.alberta.ca/access-to-information-requests", "if you are requesting access to records that are not your own personal information an initial application fee of $25 is required."), read("Guide to the Access to Information Act", ATIA_GUIDE, "An applicant may ask that a request continue in effect for a specified period of time up to two years (section 11).")],
  },
  {
    id: "access-review",
    step: "look",
    title: "Challenge a refusal",
    can: "The Information and Privacy Commissioner can review what was held back and order records released.",
    who: "Anyone whose access request was refused, answered late or heavily blacked out.",
    how: ["Try to settle it with the department first. It is required.", "Send the request for review to the Commissioner and the department within 60 business days of their notice.", "No answer in time counts as a refusal, so you can ask for a review then too."],
    costs: "Free",
    takes: "Up to 180 business days, unless extended",
    limits: ["The Commissioner decides about the records, not about whether the spending was right."],
    links: [{ label: "Information and Privacy Commissioner", url: "https://oipc.ab.ca/" }],
    citations: [read("Guide to the Access to Information Act", ATIA_GUIDE, "Prior to submitting a request for review the applicant is required to attempt to resolve the matter directly with the public body."), searched("Office of the Information and Privacy Commissioner", "https://oipc.ab.ca/?p=3383", "There is no fee associated with asking the OIPC to review a decision made by a public body.")],
  },
  {
    id: "petition-legislature",
    step: "gather",
    title: "Petition the Legislature",
    can: "Puts your request on the public record of the Assembly.",
    who: "Any Alberta resident, of any age. One signature is enough.",
    how: ["Print it on paper, with the wording the Assembly asks for on every page.", "Collect real signatures. Digital ones are refused.", "Ask an MLA who isn't in cabinet to present it. It needn't be your own MLA."],
    costs: "Free",
    takes: "As long as you like; there is no deadline",
    limits: ["It can't directly ask for money to be spent. It can ask the government to consider more funding, or ask for spending to be cut.", "Signers' names and addresses can become public.", "The Assembly doesn't have to act on it."],
    links: [{ label: "How to petition the Assembly", url: PETITIONS }],
    citations: [read("Petitions, Legislative Assembly of Alberta", PETITIONS, "The signatures must be from Alberta residents and originals, not stamped, photocopied or digital. A petition must include at least one signature."), read("Standing Orders, section 84", STANDING_ORDERS, "No petition may be received that directly prays for any expenditure, grant or charge on the public revenue.")],
  },
  {
    id: "petition-council",
    step: "gather",
    title: "Petition your municipality",
    can: "A valid petition forces council to act: hold a meeting, bring in a bylaw, or put it to a vote that binds them.",
    who: "Voters in the municipality.",
    how: ["Get signatures equal to 10% of the population, or 20% of residences in a summer village. Council may have set it lower.", "To challenge a bylaw or resolution, file within 60 days of its passing. For one council must advertise first, count from the last notice: 15 days for a borrowing bylaw, 60 for most others.", "Every signature needs an adult witness, and can't be more than 60 days old."],
    costs: "Free to file",
    takes: "Up to 60 days",
    limits: ["It can't be about the budget, taxes, property assessment or planning.", "The rules are strict. One missing witness can sink a page."],
    links: [{ label: "Petitions to council (guide, 2026)", url: MUNICIPAL_PETITION }],
    citations: [read("Petitions to council, Alberta Municipal Affairs, 2026", MUNICIPAL_PETITION, "Electors numbering at least 10 per cent of the municipality’s population")],
  },
  {
    id: "initiative",
    step: "gather",
    title: "Start a citizen initiative",
    can: "Puts a law, a policy or a constitutional question before the Legislature, and possibly to a province-wide vote.",
    who: "A Canadian citizen, 18 or older, living in Alberta.",
    how: ["Apply to Elections Alberta.", "Collect 177,732 signatures on paper, through registered volunteers, in 120 days.", "A law or policy proposal then goes to a committee of the Legislature. A constitutional one goes to a referendum."],
    costs: "$25,000 to apply (it was $500 until December 2025), which may be returned if you reach the signatures and file your financial reports on time",
    takes: "Months, with hundreds of volunteers",
    limits: ["Succeeding doesn't make the law. The committee decides what to recommend."],
    window: { shutFrom: "2026-10-18", opensOn: "2028-10-18", why: "Closed for the 12 months before the general election set for October 18, 2027, and for 12 months after it. The reopening date moves if the election does." },
    links: [{ label: "Citizen initiative process", url: INITIATIVE }],
    citations: [read("Initiative process, Elections Alberta", INITIATIVE, "the petition proponent does not direct or determine what happens after the petition is submitted. The committee will determine the outcome.")],
  },
  {
    id: "recall",
    step: "gather",
    title: "Recall an MLA",
    can: "Triggers a vote in the riding on whether the MLA stays.",
    who: "Voters who have lived in the riding for at least three months.",
    how: ["Pay the $500 fee and give your reason in 100 words or fewer.", "Collect signatures from 60% of the number who voted there last time, in 90 days."],
    costs: "$500",
    takes: "90 days, with a large team",
    limits: ["None of the 28 petitions Elections Alberta lists has succeeded.", "Barred in the first year after an MLA is elected."],
    window: { shutFrom: "2026-10-18", opensOn: "2028-10-18", why: "Closed for most MLAs from 12 months before the election set for October 18, 2027 until 12 months after it. An MLA chosen in a by-election has different dates." },
    links: [{ label: "Recall process", url: RECALL }],
    citations: [read("Recall process, Elections Alberta", RECALL, "For most MLAs, this means the current recall application period is open May 29, 2024, to October 18, 2026.")],
  },
  {
    id: "public-board",
    step: "join",
    title: "Apply to sit on a public board",
    can: "Agencies, boards and commissions spend billions that departments' lists don't show. Their members vote on it.",
    who: "Anyone who meets the posting. Openings are advertised.",
    how: ["Make an account on the public agency site and turn on email alerts.", "Apply to the posting. The responsible minister recommends, and cabinet or the minister appoints."],
    costs: "Free",
    takes: "An application, then a term of a few years if chosen",
    limits: ["The appointment is the government's choice.", "Your name, biography, term and pay are published."],
    links: [{ label: "Serve on a public agency", url: "https://www.alberta.ca/public-agency-serve-on-board" }],
    citations: [read("Serve on a public agency board", "https://www.alberta.ca/public-agency-serve-on-board", "tracks upcoming vacancies and ensures opportunities are posted on the public agency website.")],
  },
  {
    id: "members-bill",
    step: "decide",
    title: "Get a bill into the Legislature",
    can: "Any MLA outside cabinet can bring a bill. Lawyers for the Assembly help them write it, so what you need is the idea, the evidence and one MLA.",
    who: "Anyone who can persuade an MLA.",
    how: ["Write one page: the problem, who it hurts, what the law should say instead, and who else does it that way.", "Take it to MLAs outside cabinet, starting with those who have spoken on the subject.", "Bring people who are affected."],
    costs: "Free",
    takes: "Months to years",
    limits: ["These bills can't require the government to spend public money.", "The order they are debated is drawn at random. Of 19 in the current session, 2 had been passed by December 3, 2026.", "There is no form to fill in. It is persuasion."],
    links: [{ label: "How bills work", url: "https://www.assembly.ab.ca/assembly-business/bills" }, { label: "Bill status report", url: "https://www.assembly.ab.ca/LAO/Bills/bsr31-2.pdf" }],
    citations: [read("Bills, Legislative Assembly of Alberta", "https://www.assembly.ab.ca/assembly-business/bills", "Private Members cannot introduce Bills that require the government to spend public funds.")],
  },
  {
    id: "run-local",
    step: "decide",
    title: "Run for council or school board",
    can: "Puts you in the room where local money is voted on.",
    who: "A Canadian citizen, 18 or older, who has lived there for the 6 months before nomination day. Wards and summer villages have their own rules.",
    how: ["Give written notice that you intend to run before you raise or spend any money.", "Collect at least 5 voters' signatures; larger places can ask for up to 100.", "Watch for by-elections, which can come at any time."],
    costs: "A deposit set by bylaw: up to $1,000 in places over 10,000 people, up to $100 elsewhere",
    takes: "The next general local election is October 15, 2029",
    nextVote: "2029-10-15",
    limits: ["Campaign money has its own rules and reports."],
    links: [{ label: "Municipal elections", url: "https://www.alberta.ca/municipal-elections-overview" }],
    citations: [read("Municipal elections overview", "https://www.alberta.ca/municipal-elections-overview", "The next municipal general election will be held on October 15, 2029.")],
  },
  {
    id: "run-mla",
    step: "decide",
    title: "Run for MLA",
    can: "The Legislature votes every dollar of the provincial budget.",
    who: "A Canadian citizen, 18 or older, who has lived in Alberta for the 6 months before election day.",
    how: ["Collect the signatures of 100 voters in the riding (it was 25 until December 2025).", "Pay the $500 deposit.", "Run for a party, by winning its nomination, or as an independent."],
    costs: "$500 deposit, refunded if you file your campaign finances on time, plus a campaign",
    takes: "The next general election is set for October 18, 2027",
    nextVote: "2027-10-18",
    limits: ["A voter may sign for only one candidate.", "New riding boundaries take effect at the next general election."],
    links: [{ label: "Run as a candidate", url: "https://www.elections.ab.ca/elections/run-as-a-candidate/" }],
    citations: [read("Run as a candidate, Elections Alberta", "https://www.elections.ab.ca/elections/run-as-a-candidate/", "The name, physical address, and signature of 100 electors, from the electoral division in which the candidate is seeking nomination")],
  },
];

export type Availability = { state: "open" | "closed" | "ended" | "vote"; line: string | null };

/** Whether a route can be used on `today`. Dates are compared as text, so no time zone can shift them. */
export function availability(route: Route, today: string): Availability {
  if (route.nextVote) return today <= route.nextVote ? { state: "vote", line: null } : { state: "ended", line: "That vote has passed. The official page has the next date." };
  const w = route.window;
  if (!w) return { state: "open", line: null };
  if (w.lastDay) return today <= w.lastDay ? { state: "open", line: w.why } : { state: "ended", line: w.why };
  if (w.shutFrom && today >= w.shutFrom && (!w.opensOn || today < w.opensOn)) return { state: "closed", line: w.why };
  return { state: "open", line: w.why };
}

/** Rules read this long ago may have changed. The card then says to check first. */
export function needsRecheck(today: string): boolean {
  return Date.parse(`${today}T00:00:00Z`) - Date.parse(`${CHECKED_ON}T00:00:00Z`) > STALE_AFTER_DAYS * 86_400_000;
}
