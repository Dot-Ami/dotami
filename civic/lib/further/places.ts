/**
 * Where a reporter would look next, for one organisation. A person opens these: most of the sites
 * don't let a program search them, and some charge. Each says what it answers and what its answer
 * doesn't mean. Every one is about organisations. None finds a person.
 */
export interface Place {
  title: string;
  url: string;
  /** The same page with the name already in its search box, where the site's addresses allow it. */
  search?: (name: string) => string;
  answers: string;
  careful: string;
  cost?: string;
}
export interface Group {
  id: string;
  title: string;
  places: Place[];
}

const q = (name: string) => encodeURIComponent(name);
const exactly = (name: string) => encodeURIComponent(`"${name.replace(/"/g, "")}"`);

export const PLACES: Group[] = [
  {
    id: "company",
    title: "Who the organisation is",
    places: [
      {
        title: "Alberta corporate registry, through a registry agent",
        url: "https://www.alberta.ca/find-corporation-details",
        answers: "When it was registered, whether it still is, and who its directors are. Reports often name the main shareholders too.",
        careful: "Compare the day it was formed with the day of its first contract. A new company winning work is ordinary, so it's a question and no more.",
        cost: "$5.30 for a corporation or $1.06 for a non-profit, trade name or partnership, plus the agent's own fee",
      },
      { title: "Corporations Canada", url: "https://ised-isde.canada.ca/cc/lgcy/fdrlCrpSrch.html", answers: "The same for a company formed under federal law, with its old names and mergers. For a business company it can also show who really controls it.", careful: "Most small Alberta companies are formed under Alberta law, so they won't be here." },
      { title: "Canada's Business Registries", url: "https://ised-isde.canada.ca/cbr-rec/", answers: "Which provinces a business is registered in, and its business number.", careful: "Societies may be missing. The site bans programs, so this is by hand only." },
      { title: "SEDAR+", url: "https://www.sedarplus.ca/", answers: "What a company on a Canadian stock exchange has filed: yearly reports, big contracts, main shareholders.", careful: "Only listed companies are here. Most suppliers are private." },
      { title: "SEC EDGAR", url: "https://www.sec.gov/search-filings", answers: "The same for a company that files in the United States.", careful: "Amounts are often in US dollars." },
      { title: "Companies protected from creditors since 2009", url: "https://open.canada.ca/data/en/dataset/92697343-d36d-4427-a1a8-ebac6b2725cc", answers: "Whether a company owing more than $5 million went to court for time to pay its debts, and when.", careful: "It's a legal way to survive a bad year, not wrongdoing." },
      { title: "The tax agency's charity list", url: "https://apps.cra-arc.gc.ca/ebci/hacc/srch/pub", answers: "Whether a charity is registered today, or was suspended, penalised or closed, and its newest return.", careful: "Many charities close by their own choice, or for late paperwork." },
    ],
  },
  {
    id: "offshore",
    title: "Offshore companies",
    places: [
      {
        title: "Offshore Leaks Database",
        url: "https://offshoreleaks.icij.org/",
        search: (name) => `https://offshoreleaks.icij.org/search?q=${q(name)}&ent=on`,
        answers: "Whether a company with this name is in the Panama, Paradise, Pandora and other leaked papers, collected by the International Consortium of Investigative Journalists.",
        careful: "The journalists themselves say that being in it doesn't suggest anyone broke the law, and that many companies share a name. Compare the address and the dates.",
      },
    ],
  },
  {
    id: "barred",
    title: "Barred, penalised or sanctioned",
    places: [
      { title: "Suppliers barred from federal contracts", url: "https://www.canada.ca/en/public-services-procurement/services/standards-oversight/supplier-integrity-compliance/ineligible-suspended-suppliers.html", answers: "Whether a company is barred or suspended today, and until when.", careful: "It's a short list, so read it all. Being on it doesn't need a conviction, and past entries are taken off." },
      { title: "Alberta's business enforcement search", url: "https://www.alberta.ca/lookup/business-enforcement-search-tool.aspx", answers: "Whether Alberta charged, penalised or suspended a business under consumer law.", careful: "We could find no Alberta list of suppliers barred from its own contracts." },
      { title: "Alberta workplace safety convictions", url: "https://www.alberta.ca/convictions-under-ohs-legislation", answers: "Employers convicted after a worker was hurt or killed, with the fine.", careful: "The list can name people too. Look for the company." },
      { title: "Alberta employers with unpaid judgments", url: "https://www.alberta.ca/es-registry-unpaid-judgments", answers: "Employers that owe workers wages a court ordered them to pay.", careful: "An employer comes off once it pays, so check on the day you use it and don't keep a copy." },
      { title: "Environmental Offenders Registry", url: "https://environmental-protection.canada.ca/offenders-registry", answers: "Companies convicted under federal environmental law, about the last five years.", careful: "Convictions under Alberta's own environmental law aren't here." },
      { title: "Competition Bureau: bid-rigging and price-fixing", url: "https://competition-bureau.canada.ca/en/bid-rigging-price-fixing-and-other-agreements-between-competitors/cases-and-outcomes/cases-bid-rigging-price-fixing-and-other-illegal-agreements-between-competitors", answers: "Which companies were pursued for agreeing on bids or prices, and how each case ended.", careful: "Read how it ended before you repeat it." },
      { title: "Alberta Securities Commission: unpaid orders", url: "https://www.asc.ca/enforcement/unpaid-orders", answers: "Who owes a penalty for breaking investment rules.", careful: "Two companies can share a name." },
      { title: "World Bank: barred firms", url: "https://www.worldbank.org/en/projects-operations/procurement/debarred-firms", answers: "Firms barred from projects it pays for, with the reason and the dates.", careful: "It lists people too. Look for the company." },
      { title: "United States sanctions search", url: "https://sanctionssearch.ofac.treas.gov/", answers: "Whether a name is on a US sanctions list.", careful: "It finds near misses on purpose, so a result is often somebody else." },
    ],
  },
  {
    id: "courts",
    title: "Courts and complaints",
    places: [
      { title: "CanLII", url: "https://www.canlii.org/en/ab/", search: (name) => `https://www.canlii.org/en/#search/text=${exactly(name)}`, answers: "Published court and tribunal decisions that name it, Alberta's included.", careful: "Settled and unpublished cases aren't here. Being sued isn't being in the wrong." },
      { title: "Court of King's Bench civil search", url: "https://eservices.alberta.ca/court-of-kb-civil-search-request.html", answers: "Every lawsuit in the province where the name sued or was sued.", careful: "A claim is one side's story until a judge decides. You have to give the court your own name.", cost: "$25" },
      { title: "Information and Privacy Commissioner: orders", url: "https://oipc.ab.ca/decisions/", answers: "Whether a public body wrongly refused to release records.", careful: "An order is about the records, not the spending." },
    ],
  },
  {
    id: "said",
    title: "What was said about it",
    places: [
      { title: "Alberta government news releases", url: "https://www.alberta.ca/news", search: (name) => `https://www.alberta.ca/announcements.cfm?p=Search&action=Search&search_criteria=${exactly(name)}`, answers: "What the province announced about it, back to the 1990s.", careful: "It stops at the newest 100. Since about 2015 it mostly finds a name only in the title or summary, so finding nothing tells you little." },
      { title: "The Legislature's document search", url: "https://search.assembly.ab.ca/laosearch.html", answers: "Where it was named in debates, bills and papers put before the Assembly.", careful: "Members can't be sued for what they say there. You can be, for repeating it." },
      { title: "openparliament.ca", url: "https://openparliament.ca/", search: (name) => `https://openparliament.ca/search/?q=${exactly(name)}`, answers: "Where it was named in the House of Commons and its committees.", careful: "One member's view isn't a finding." },
    ],
  },
  {
    id: "influence",
    title: "Lobbying and donations",
    places: [
      { title: "Alberta lobbyist registry", url: "https://albertalobbyistregistry.ca/", answers: "Which departments it lobbied, about what, and the public money it says it got.", careful: "Lobbying is legal, and registering is what the law asks for." },
      { title: "Federal lobbyist registry", url: "https://lobbycanada.gc.ca/", answers: "The same for Ottawa, with a list of meetings.", careful: "It may be registered under a hired firm's name." },
      { title: "Elections Alberta contributor search", url: "https://efpublic.elections.ab.ca/efContributorSearch.cfm?MID=CT", answers: "Donations by companies and unions to parties and candidates.", careful: "Look up the organisation, not its staff. Gifts of $250 or less aren't listed by name." },
    ],
  },
  {
    id: "website",
    title: "Its website",
    places: [
      { title: ".ca registration lookup", url: "https://www.cira.ca/en/ca-domains/whois/", answers: "When a .ca address was first registered and, for most organisations, in whose name.", careful: "An older address can have been bought from someone else. The people listed are often office staff, so leave them out of your notes." },
      { title: "Registration lookup for other addresses", url: "https://lookup.icann.org/", answers: "The same for .com, .org and .net.", careful: "A hidden owner is normal. Most registrars hide it for everyone." },
      { title: "Wayback Machine", url: "https://web.archive.org/", answers: "What its website said on an earlier day, and what was taken down.", careful: "A changed page isn't proof that anyone hid something. Open both copies and compare." },
    ],
  },
];

/** Every place to look, its name filled in where the site allows. Null for a firm that may carry a person's name: then it is only the pages. */
export const placesFor = (name: string | null) => PLACES.map((g) => ({ id: g.id, title: g.title, places: g.places.map(({ search, ...p }) => ({ ...p, url: name && search ? search(name) : p.url, filled: Boolean(name && search) })) }));
