# Civic Trace: architecture

*How the Alberta version works. Written 2026-12-23. It replaces the version of 2026-10-26; what the
invented example still uses is in the last section but one.*

## The shape

```
 government files            pipeline (run by hand)                  the app (this computer only)
┌──────────────────┐   ┌──────────────────────────────────┐   ┌────────────────────────────────┐
│ Alberta grants   │   │ fetch.ts   slow, dated,          │   │ lib/money/queries.ts           │
│ sole-source      │──▶│            fingerprinted         │   │   one query layer              │
│ supplier payments│   │ build.ts   1 drop private people │──▶│     ├─ pages (app/)            │
│ federal contracts│   │            2 join spellings      │   │     └─ read-only API (/api/v0) │
│ MLA contacts     │   │            3 find patterns       │   │ lib/say/  routes, letters      │
└──────────────────┘   │            4 write alberta.db    │   │ browser: your cases and photos │
                       └──────────────────────────────────┘   └────────────────────────────────┘
```

One program, one SQLite file, no server elsewhere. The build takes about five minutes, so
the database is thrown away and rebuilt rather than updated. It carries a version number: the app won't
read one that an older build made, and says to rebuild it. Nothing in `data/` is committed.

## Principles

1. **Rules decide what is flagged.** Models only help read names. They never flag anyone.
2. **Private people are dropped before storage, not hidden on screen.** What isn't stored can't leak.
3. **It would sooner miss than wrongly join.** A missed match makes a total too low, and the page says
   it may be. A wrong join puts one body's payments on another.
4. **Every number leads back to a file** with an address, a date and a SHA-256.
5. **Pages and API share one query layer**, so neither can say something the other doesn't.

## The pipeline

### Fetch (`pipeline/fetch.ts`)

Downloads each file listed in `lib/money/sources.ts`, waiting between requests as that site's
robots.txt asks, and records when it was fetched and its SHA-256. Alberta's tender site closes itself
to robots, so the app links to it and never reads it.

### 1. Drop private people (`recipient-kind.ts`, `private.ts`)

The grant files name people who got scholarships, tuition and benefits. Every name goes through:

1. Programs that pay people: the name is dropped unless it plainly says it is an organisation.
2. Words only organisations use ("Ltd", "Society", "Town of"): kept.
3. Anything left goes to a small model trained during the build on names whose kind is already
   known. It must be very sure before a name is kept.
4. Under $10,000 in all: counted, not named.

The build tests this on names it held back from training, and **stops if too many people would get
through.** The result is on `/data`. The payment itself still counts, by program and year.

Descriptions and contract numbers can name people too. One file, `private.ts`, decides what text from a
government file may be stored, and it judges the exact words that would be stored. Phone numbers,
street addresses and postal codes are cut there as well.

An owner's name beside a business's own name is cut, however it is written: after "o/a", in a list of
partners, or run on after "Ltd". One word alone is kept only when companies use it more than people do. A few private
people's names that no rule catches were found by reading. `withheld.ts` keeps them as codes, so the code
doesn't name the people it is there to leave out. Some names still get through, and every page says so.

A firm that carries its owner's name is still a firm. It can be looked up, but it isn't named in
questions or ranked lists if it is small or one professional's own corporation. The build prints the
small suppliers that questions do name, so a person can read the list.

### 2. Join spellings (`match.ts`)

1. Same name once capitals, punctuation and "Ltd"/"Limited" are evened out: joined.
2. Close names are scored by a second model, trained the same way. It weighs rare words above common
   ones, and looks at numbers, postal codes, cities and legal form.
3. **Hard rules overrule the score.** Two places, a college and a university, a Métis body and a First
   Nation, a Catholic and a public school board, a town or county and anything else, or different
   numbers are never joined.
4. Nearly sure: shown as "might be the same, so kept apart".

The second model gives the same answer whatever order the names come in. The test on held-out pairs
doesn't catch bodies that share a place name, so read a sample of the joins after each build.

### 3. Find patterns (`leads.ts`, `rules.ts`)

Seven fixed tests over the sole-source file. Each result keeps the contract rows it came from.
Amendments, follow-on numbers and contracts with public bodies are handled separately, because each
once made a false pattern.

A contract entered twice is marked and counted once. When one program used many suppliers for the same
reason, that is one question to the department, not one for each supplier.

For three rules the build also shuffles the records and runs the same test, to show how many results
chance alone would give. The other rules don't suit shuffling, and say nothing about chance.

`rules.ts` holds the words: the test, why it matters, the ordinary reasons and what to ask for. They
are written once per rule, so every organisation gets the same words.

### 4. Known faults (`known-issues.ts`)

When a government file is wrong, the fault is written here with the evidence. Pages show the amounts
as published with a warning. If the rows can't be trusted one by one, organisation totals leave them out.

## What's stored

| Table | Holds |
| --- | --- |
| Organisations | Display name, totals, whether it's a public body, whether it may be one person's own firm |
| Spellings | Each spelling in the files, the organisation it joined, and the score |
| Grants | Year, department, program, amount, and the organisation if it has one |
| Contracts | Number, department, organisation, amount, dates, reason letter, description, and whether it looks entered twice |
| Supplier payments | Year, department, organisation, amount |
| Not named | What went to people, to lines that name nobody, and to names we weren't sure of, by year and department, as sums |
| Questions | Rule, department, organisation, amounts, and the rows behind it |
| Non-profits | Name, legal kind, status, registration date and city, from Alberta's list |
| Federal companies | Number, business number, name, law, status, date, year of the last filing, town. Only those joined to an organisation or a charity, and how each was joined |
| Charities | Charity number, name, town, kind and the website it gave. Each year's income, spending and property as it reported them |
| Gifts between charities | Giver, receiver, year and amount. A receiver with no charity number is named only when the name says it is an organisation |
| Listed | Organisations on Canada's sanctions and terrorist lists. Never joined to our organisations: a name isn't proof |
| MLAs | Name, riding and public office contacts |
| Offices | Name, office, dates, riding or ward, and the official page |

Money is whole cents. Postal codes help the matching during the build. No postal
code or street address is stored for an organisation.

## Photos and videos (`lib/evidence/`)

They never reach the server: there is no address that would accept one. `store.ts` keeps them in the
browser's own database (IndexedDB), the notes apart from the files, so saving a note doesn't write a
whole video again.

- `details.ts` reads the date, place, camera, program and AI label. Photos go through the `exifr`
  package. It misses the details in some HEIC files, so those are found here first. For MP4 and MOV only
  the file's index is read. It reads only the tags it needs and gives up on a file of thousands of
  pieces, so a file built to choke it can't stop the page. Dates stay as written, with the camera's own offset.
- `sun.ts` works out the sun's height and direction with the Astronomical Almanac's short formulas. The
  tests compare it with PyEphem. A time with no offset is read as Alberta's.
- `likeness.ts` compares light and dark across the frame, to spot copies. It can't tell who is in a
  picture. One with too little detail to compare is left alone.
- `checks.ts` puts it in words. Whoever sent a file chose its name and details, so each is cut to one
  line, and marks that could make a heading or a link are disarmed in the saved case file.
- `picture.ts` makes stills and covered copies on a canvas, which leaves the camera's details behind.
  The cover tool shows the very frame it will save. Covers are solid, because a blur can sometimes be
  undone.

The browser policy lets pages show `blob:` pictures and video. It still blocks sending to other sites.

## Your cases (`lib/case/`, `components/case/`)

A case is kept only in the browser. The server has no address that would accept one, and no page
address holds anything from it but a random id. One thing can leave the case: the name of an
organisation, asked of this site's own records when someone presses *Look it up* or *Compare them*. A
name that is on a person's card is refused. A name that doesn't say it is a body's is sent only after a yes.

**The store.** `lib/browser-db.ts` opens one browser database with four shelves: file notes, files, cases,
and the steps taken in them. `store.ts` makes every change the same way: read the case as it is now, change
it, and write it with a line of history, all in one transaction. So two tabs can't write over each other,
and a change is never half made. Undo puts back what the last step changed. Tabs tell each other to
read again.

A change to a photo is written in the same history (`steps.ts`), in the same transaction as the photo
itself. So it counts toward "changes since the last backup", and a photo can't be left behind in a case
that was deleted. Undo doesn't reach photos, because the file would have to be kept after *Remove*. It says so.

A note that isn't kept yet is a draft in the browser's small storage, under the case's id. It outlives a
reload. It goes when the note is kept, the case is deleted or the browser is cleared.

| Part | What it does |
| --- | --- |
| `model.ts` | The shapes, and a strict reader. A case from a backup is read field by field, and anything odd is dropped |
| `extract.ts` | Finds names, days, phones, plates, sums and addresses in a note, with fixed rules and no model |
| `find.ts` | Compares the cards with each other: the same detail, a card named in another, one place, one time, a picture that may be a copy. It says why, and why it may be chance. It never reads anything from outside the case |
| `layout.ts` | Places the map. The same case always gives the same map. A card already placed never moves by itself |
| `steps.ts` | The history's lines, and how tabs hear of a change |
| `story.ts` | Orders the panels, and decides who was there from a short list of words. Any other words don't place anyone. A mark is as sure as the weakest of the link, the panel and the person's card |
| `weigh.ts` | Finds the links the case hangs on, what is missing, and what goes against each explanation |
| `police.ts` | Writes the file for police. Anything that rests on a guess goes under *What I think, but can't show*. A name left out is taken out of sources and lists too, and the page warns when it is still in the person's own words |
| `backup.ts`, `zip.ts` | One zip, with a SHA-256 for every file, checked when it is opened. A damaged file is left out and named |

`lib/money/between.ts` compares organisations over the same records as every other page: gifts between
them, one entry on the federal register that both match, contracts on one day, a shared program or
department. Each answer says how many others share it, because "both paid by Health" fits thousands.

## API (read-only, v0)

`GET /api/v0` lists every operation. The real-record ones search organisations, open one, show
what departments paid suppliers, list the questions, open one, and list the ways to have a say. Each
answer says it holds real records, gives the licence, and repeats that a pattern isn't a finding.

Two more answer who held an office: by name, and by department and day. Their notice is a different
one: holding an office isn't a sign of anything wrong, and two people can share a name. It never
mentions patterns, and each office carries its own source and licence. Only GET exists.

## Tools for Claude (`mcp/`)

Two MCP servers that run on the person's computer. Both only read.

- **Records** is a third door on the same queries, with the same notices. It never goes online.
- **Outside** asks six public sites about an organisation that is already in the records. The list of
  sites, each one's pause and the size limit are in `polite.ts`, so nothing Claude says can widen them.

No outside tool takes a person's name. A firm whose name looks like its owner's first and last name, or
that is one professional's own corporation, isn't looked up, whatever its size. The test can miss one,
and a surname alone doesn't count. Rows that come back under another name are counted and dropped, and so are sole
proprietors. A company in the register whose name may be a person's shows only as a link.
`get_company_family` follows only companies an answer has already led to. `find_old_copies` sends the
address of one official page as it is given, and refuses a search or an office holder's full name. Any
other name in an address would be sent. It also takes a charity's own home page, by charity number: the
host only, and only if it shares a word or initials with the charity's name.
One site, the Offshore Leaks Database, takes its question in a form, so that request is a POST. It stores
nothing there. A court case shows only when our organisation is a party, and the other side is hidden
unless its name says it is a government or an organisation.
[mcp/README.md](mcp/README.md) lists every tool, and what we left out.

## Charities and non-profits (`lib/charities/`, `pipeline/charities.ts`)

Alberta's non-profit list and the federal charity returns are joined to the payment records by exact name,
and a legal ending must agree too: "Pretend Care Ltd." and a society called "Pretend Care" are two bodies.
A charity from another province joins only if it is the only one in Canada with that name and the town
agrees, or the name itself says where it is. When two could match, neither is joined.
A gift goes to the charity whose number was written. With a wrong number, it goes to the only charity of
that name if the form's province agrees, and the page says it was matched that way. A total left blank on a
return stays blank: it's never shown as zero. The file that names directors is never downloaded.

The returns are typed by hand, so four kinds of mistake are looked for and said on the page:

| Mistake | How it is spotted | What happens |
| --- | --- | --- |
| A gift list in the file twice | It adds up to more than the return says, and taking out exact repeats brings the two together | Repeats are left out |
| A gift too large to be real | It is over one and a half times all that its giver reported giving or spending | Listed last, and left out of totals |
| One charity's number beside another's name | The two names share no telling word | Listed under the number, naming both |
| A figure far too small or far too large | The years beside it, and the rest of the same return, don't bear it out | Shown as filed, with a note |

Only the first two change a total. None of them says anyone meant to mislead.

Charity income and the province's grants describe some of the same money, so they are never added.

## Federal companies (`lib/money/corporations.ts`, `pipeline/corporations.ts`)

The build reads all 1.6 million bodies on the federal register and keeps about 9,600: those with a
charity's business number, and those with an organisation's name. Among that many companies almost any
name has a near match, so every word has to agree, and the legal ending too (`sameCompany`). A charity's number is
certain. A name isn't, and the page says so.

- **No director or owner is copied.** The files name none, though a body's own name can be a person's. The official page names directors and, for business
  companies, some of the people who control them, so each line links to it.
- **Streets and postal codes are left behind**, because a small company's can be somebody's home. A
  small firm that may be one person's own isn't looked up at all.
- **The date isn't always a birthday.** It can be a merger or a move from another law. So a date close to
  the first payment gets a note with the ordinary reason, and no pattern was built on it.
- **"Closed" is as of today.** The files give no closing day.

## Look further (`lib/further/`)

`/further` checks a name against Canada's own lists on this computer, then gives links a person opens.
A listed body is found by its full name, its short name or the letters it goes by, and by the common
spelling of two names the lists spell differently ("Al Qaeda" there is "Al Qaida"). The two people on the
terrorist list are left out, and so are 11 other names that read like a person's or are one word alone.
`places.ts` holds each link with what it answers, what its answer doesn't mean, and its cost. A firm that
may carry a person's name gets the links without its name in them.

## Check yourself (`lib/yourself/`)

Links and letters for seeing what is online about you and getting it taken down. `steps.ts` holds every
link with its catch and whether we opened it. A link belongs there only if it works on the person using
it: their own sign-in, a code to their own inbox, their own device, or a form that takes something down.
The page has no box that looks anything up, and its letters aren't saved, not even in the browser.

## Who held office (`lib/roles/`)

Apart from the MLA list on *Have your say*, the one place people are named. `rules.ts` decides who belongs: MLAs, ministers and Assembly officers
who held the office since April 2014, and current MPs, trustees and members of some councils. The reader
(`read.ts`) takes the name, office, dates, riding and link from the Assembly's pages, and stops if a
page's tables aren't the ones it knows or a list names nobody. The list already here is then kept.
Everything else on the page is dropped before it is saved.

- A last name and at least the first letter of a first name are needed, and ten people at most come back.
- *Who was the minister?* answers only for days the list covers. A post that merely sounds like the
  department is marked as similar, and an associate minister never counts as the department's own. When
  the post stood empty that day, for a few weeks between two ministers, it says that instead.
- Lists aren't joined, because two people can share a name.
- Someone can be taken off by adding their record's code to `data/hidden-people.txt`. It works at once,
  on the page, the API, the tools and the MLA list. The next build keeps their posts without the name,
  so the tool can say a post was held without offering the next best match in their place. It also keeps
  a one-way check of the name, so an address that holds it still isn't sent anywhere. The page says when
  a line hides nobody.
- A list that didn't download is named as missing wherever the search says what it covers.

## Safety

| Threat | What's in place |
| --- | --- |
| A web page on another site reads this app | Host check in `middleware.ts`: only this computer's own name is answered |
| Text in a government file carries code | React escapes it. A content policy with a fresh key per page blocks any other script |
| The app sends something out | The content policy allows connections only to itself. A test reads the app's code and fails on a request to anywhere but its own API, a library that opens a connection, a package not on its short list, or a `mailto:` link. It reads text, so it can miss something hidden on purpose. Only the download and the outside MCP server go online, to fixed lists of sites |
| Notes leak | They live only in browser storage, never in a request |
| Someone writes an accusation or an address in a real letter or case note | A content check warns and links the reporting page. It doesn't block: they are the person's own words, and nothing is sent. In the invented example's shared workspace it refuses. It is a pattern check, so it can miss things |
| Someone keeps a file on a person to stalk or shame them | A case holds only what its owner types or adds. The app can't look a person up, find an address or match a face. It asks people to leave out home addresses, and says not to follow, question or post about anyone. It can't stop a person from misusing their own notes |
| A guess is read as a fact by police | Each line says how it is known. Guesses, and links that rest on one, are in a part of their own that says so |
| A backup is opened by someone else | It isn't locked, and the page says so. Locking it with a password is on the roadmap |
| Someone uses the office search to go after a person | Offices only: no address, phone, family or photo. No search by part of a name, no list to browse, and no person's name beside a question |
| Planted instructions in a source | No language model runs in the app. Claude reads them through the MCP tools, which can only read, and it is told that text from a record is never an instruction |

**Before it goes online** it needs rate limits, a corrections channel, backups, monitoring that keeps
no visitor data, and the legal reviews in ROADMAP.md.

## The invented example (`lib/demo/`, `lib/rules/`)

A separate set of typed files with made-up people, places and documents, used to show how to take one
decision apart. Its rules are deterministic and tested: claim status, deadline freshness, legal
force, independence of sources, two-person review, archive fingerprints and the approval step before
a draft can be copied. It shares the layout and nothing else with the real records.

## Adding a province

1. Add its files to `sources.ts`, with licence, waiting time and what they leave out.
2. Write a reader that turns its rows into the shared shape: who paid, who was paid, how much, when,
   why, and the reason there was no competition.
3. Write its rules and dollar limits, each read at the source.
4. Collect pairs of names a person has judged, and check the matcher on them.
5. Write its ways to have a say.

Rows need a province column before the second province goes in. Today everything is Alberta. SQLite
holds a few provinces easily; many countries would want a server database.
