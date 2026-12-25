# Civic Trace: research register

*What was checked, how, what it changed, and what nobody has checked yet. Updated 2026-12-25.*

## How sources were checked

Sixteen research agents worked on eight topics. One researched each topic and a second tried to prove
it wrong. **219 findings were confirmed, 87 were corrected and 5 couldn't be checked.** Then every link
the app uses that could be reached was opened by a script, and every quotation marked as read was
found on its page.

In the app, each citation says how it was seen: *read on the page*, or *seen only in search results*.

**No lawyer has read any of this. No person has checked it either.** It was all read by AI models.

## Findings that shaped the product

| Finding | What it changed |
| --- | --- |
| Alberta marks some contracts "z": sole-sourced outside every listed situation | It's the province's own label, so it's the first pattern. The page gives no reason, so it is a question |
| Splitting contracts to avoid competition is named in Alberta's 2026 framework | The "several contracts" pattern |
| The federal Procurement Ombud reviewed 51 suspected splits and confirmed one *(search results only)* | It is printed beside that pattern |
| Single warning signs are weak: one study found almost every contract trips at least one *(search results only)* | No scores |
| Losing bids aren't published in Alberta | No bid-rigging tests |
| None of the files says when a company was formed | No "new company" flag |
| About half of the grant money with no name on it is for physicians and primary care | "Nobody named" isn't treated as secrecy |
| Crime Stoppers' tip platform was breached in 2026, and some forces stopped using it | The report page says so and points elsewhere |
| Citizen initiatives and MLA recalls are closed around the 2027 election | They show as closed, with the date |
| We found no Alberta law that quickly dismisses lawsuits meant to silence people | Lawyers before launch |
| The province has a program called TRACE | Rename before launch |

## Who held office, and tools for Claude (checked 2026-12-24)

Six AI researchers looked for sources and tools, and others then tried to prove them wrong.

| Finding | What we do |
| --- | --- |
| The Assembly publishes every member's offices with dates. It allows personal and public non-commercial use | Read slowly, office details only. Ask the Assembly, or a lawyer, before going online |
| open.alberta.ca's `robots.txt` closes `/api/` to programs and asks for a 10-second wait | Only its file downloads are used |
| open.canada.ca asks for a 20-second wait | Kept in code, across restarts |
| Federal amendments often get a new reference number. The agreement's own number stays the same | Counted by agreement number, latest amendment. Checked on one organisation's 51 rows |
| Federal `contract_value` on an amendment is the new total, not the change | The latest is used, never the sum |
| Solicitation code TC means competitive, with bids asked for by email or phone. OB is competitive on the public tender system | Each is described in the federal dictionary's words |
| Edmonton's lobbyist and gift lists: we haven't read their licence | Left out |
| Alberta's lobbyist registry, agency appointees and MLA disclosures: no clear permission to copy | Links, with steps |
| GLEIF, the company register, is free to use, but most small Alberta firms aren't in it | "Not found" says so |
| Represent (Open North) gives out MPs and councils freely and allows 60 requests a minute. We found no licence for the data itself | One request for each council. Ask Open North, or read each council's own page, before going online |
| About thirty other MCP servers read, none connected | Reasons in [mcp/README.md](mcp/README.md) |

**Our own mistake.** While looking, some researchers sent about twenty small searches to the part of
open.alberta.ca that is closed to programs, and a few to open.canada.ca less than 20 seconds apart. They
stopped once the rules were read. The tools keep both rules: they can't ask open.alberta.ca anything, and
two copies running at once share the 20-second wait.

## Charities, and tools for looking into organisations (checked 2026-12-25)

Five AI researchers looked, and five others tried to prove them wrong.

| Finding | What we do |
| --- | --- |
| Alberta's non-profit list and the charity returns are under open licences | Loaded, without the file of directors |
| Charities often type the wrong number, or none, for who they gave to | Matched to the only charity with that name, if the form's province agrees, and the page says so. Otherwise the typed name shows only when it says it is an organisation |
| The charity files hold typing mistakes: one church is down for a $5.9 billion gift, against $1.2 million spent, and part of CanadaHelps' 2024 list is in the file twice | Looked for by rule, left out of totals and said on the page ([how](ARCHITECTURE.md#charities-and-non-profits-libcharities-pipelinecharitiests)) |
| Canada's sanctions regulations are open files, but they mix people and organisations | Only lists headed "Entities", and the terrorist list. On 25 December 2026 none had the same name as an organisation in our records. One agreed but for "Ltd.", which can mean two separate companies |
| The Offshore Leaks Database lets programs look up names. Another project found many near matches wrong | Companies only, exact names only, with its own disclaimer. The rest are counted, not shown |
| A2AJ gives federal court decisions. Some Federal Court cases name refugees, and the courts ask that decisions not be put where search engines list them | Six courts, only cases our organisation is in, other parties hidden unless they are organisations. In the tool for Claude, not on a page |
| Alberta's news search stops at 100, and mostly searches titles and summaries | Said with every answer |
| The .ca registry, CanLII, SEDAR+ and Canada's Business Registries bar programs, or seem to | Links a person opens |
| canada.ca never answered our program, so the list of barred suppliers can't be read by one | A link |
| A federal page says its list of barred suppliers takes names off when the time is up | Said beside the link |
| 17 packages and 5 projects by other people read and scanned | None connected: [mcp/README.md](mcp/README.md) |

**Not read by us:** the terms of CanLII, SEDAR+, the World Bank, the Competition Bureau and the other
linked sites. What we say about them comes from search results. Open each before relying on it.

**A ruling to have a lawyer read before launch:** on December 4, 2026 Alberta's Court of Appeal is reported
to have dismissed Clearview AI's appeal (2026 ABCA 400). If so, finding a face or a name online doesn't
make it free to collect. We saw this in search results only.

## Checking yourself (checked 2026-12-25)

Four AI researchers looked, and four others tried to prove them wrong.

| Finding | What we do |
| --- | --- |
| Alberta's privacy law and the federal one let you ask a company what it holds, and take back consent. Neither gives a general right to be deleted | Three letters that claim only what the acts say. No lawyer has read them |
| Closing an account or taking a page down can warn a stalker and destroy proof | Said first on the page, with the number for help |
| We found no reliable source saying a username, email or face search shows up a false passport. The passport office compares photos, and border officers and police check fingerprints | Not offered as a way to find anyone |
| The Epstein network was documented by victims, reporters reading old files, and courts and regulators who could demand bank, company and flight records | The part a citizen can copy is following organisations, which is what this tool does |
| Google's dark web report and Mozilla's paid removal service have closed | Left out |

**Not opened by us:** most of the linked pages, because this computer's network blocks them. The page says
how many we opened. Someone has to open every link, and each number, before anyone else uses it. The two
privacy acts were read in the A2AJ law database, because Alberta's own law site was down.

## Problems in the government's files

| File | Problem | What we do |
| --- | --- | --- |
| Grants 2018-19, Education | $11.5 billion, against about $5.5 billion in the years around it. Payments repeat: one $42.8 million amount appears nine times on one day. Removing exact repeats still leaves $8.4 billion | Shown as published, with a warning, and left out of organisation totals |
| Grants 2020-21, Education | Two rows (161297 and 161298) take back $1.53 billion from the Alberta School Foundation Fund. It looks like an accounting correction | Shown as published, with a warning that the year reads too low |
| Grants 2025-26, Education and Childcare | 1,089 negative rows dated January 15, 2026 add up to −$447.4 million. They name funding types, not a school board | Shown as published, with a warning that the year reads too low, and counted with money that names nobody |
| Grants, all years | Some names hold a street address, an owner's name or a phone number | Cut before anything is stored |
| Grants, Health | Identical rows worth $2 to 3 billion a year | Kept. They look like real instalments to Alberta Health Services, each just under $100 million |
| Sole-source | A letter after the number usually means an amendment, and some follow-on contracts use other endings | Counted as amendments, not new contracts |
| Sole-source | Some contracts are entered twice: 70 exact repeats, and 17 more that look like one contract typed twice | The 70 are dropped. The 17 stay on screen marked "may be listed twice", and don't count |
| Blue Book | Headings start with spaces. Some lines name a program instead of a payee, and payees under $10,000 are one line | Read correctly. Those lines are shown together as "nobody named" |
| Federal contracts | About two thirds of rows have no postal code | An Alberta supplier's older contracts are often missing, and the page says so |
| Grants, one year | Amounts written ".000" | Read correctly |

## Not checked

| What | Why |
| --- | --- |
| The Alberta Acts themselves | The King's Printer site was down on 2026-12-23. Rules come from official guides and pages |
| Sites this environment can't reach: the RCMP, Cybertip, the privacy commissioner, the Competition Bureau, the securities commission, the Ombudsman, canada.ca and the federal Procurement Ombud | Seen in search results only. **Someone should open each one and check the phone numbers on the report page before anyone relies on it** |
| The Auditor General's site | It showed our link check a security test, which we didn't try to get around |
| Alberta's tender site | It asks robots to stay out. A person has to look |
| Other tools (Alberta Lens, The Public Ledger, LiveWire) | Mostly search results. Open them before saying in public what they lack |

## Questions still open

| ID | Question |
| --- | --- |
| Q1 | Do people read a question as a question, or as an accusation? |
| Q2 | Do departments answer polite letters about published contracts? How long does it take? |
| Q3 | Could a small firm named after its owner be personal information under Alberta privacy law? We treat it as if it could |
| Q4 | Would a corrections page meet what a court expects of careful publishing? |
| Q5 | How should an organisation prove it is who it says when it asks for a correction? |
| Q6 | How many true matches does the matcher miss? The data page has a measure, from a small sample. On 338 pairs that AI readers judged, it joined 206 of the 289 that were one body, and wrongly joined 2 of the other 49. Most of what it misses shows as "might be the same" |
| Q7 | Who pays for this without having an interest in the answers? |

## Data to add, checked but not loaded

| Data | What it adds | Watch for |
| --- | --- | --- |
| Blue Book, 2016-17 to 2020-21 | Five more years of supplier payments. 2021-22 on is loaded | The 2020-21 files overlap |
| Lobbyist registry | Who talks to which department | We found no open licence. Link only |
| Federal corporations files | Status, number and business number of about 1.6 million federal companies, updated daily, under the federal open licence | They don't say who owns a company or name its directors. The host isn't allowed here yet. Join on the business number first |
| CCAA list | Companies given protection from creditors since 2009 | We read only the page about it. Linked for now |
| OpenSanctions | Sanctions and barred companies from many countries | Non-commercial licence (CC BY-NC 4.0), and it covers people. Companies only, if ever |
| Elections Alberta donations | Organisations' donations, allowed until 2015 and again since July 4, 2025 | Non-commercial terms, and the lists name people. Link only |
| Voter lists | Nothing we need | Never. Misuse can mean a fine of up to $1 million or prison |

## Invented, and labelled so

Everything under *Example issue*: the town, the factory, the substance, the documents, the numbers and
the processes. None of it describes a real place.
