# Civic Trace (prototype)

See what Alberta's government spends and who it pays, decide what you think of it, and find out what
you can do about it. It runs on your own computer.

- **Money.** Grants since 2014-15, contracts given without competition since 2015, what departments paid
  suppliers since 2021-22, and federal contracts with Alberta suppliers, by department, organisation
  and year.
- **Questions.** Seven patterns worth asking about. Each comes with the exact test, the ordinary
  reasons, and a case file for working it through.
- **Photos and videos.** Keep them with a question, check when and where they were taken, and cover faces
  before sharing. They stay in your browser.
- **Your cases.** Photos, dates, notes and records as cards. See how they join on a map and as a
  storyboard, check possible links, and make a file to hand to police. It stays in your browser.
- **Have your say.** Your MLA, letters to start from, and fifteen ways in, from an email to running for
  office.
- **Charities and non-profits.** What each Alberta charity reported since 2014: income from governments,
  spending, and who it gave to and got from. Alberta's non-profit list says how each stands today.
- **Federal companies.** When an organisation or charity is also on the federal register, its page says how
  it stands and links to the official page, which names its directors and can show who really controls it.
- **Look further.** From any organisation: a check of Canada's sanctions lists, then links to company
  registers, courts, offshore leaks, barred suppliers and more, with what each answer doesn't mean.
- **Check yourself.** See what others can find about you online, take it down, and make companies tell you
  what they hold. Links and letters: it asks you nothing and keeps nothing.
- **Who held office.** Look up a name, or find the minister who answered for a department on a day.
- **Tools for Claude.** Let Claude search all this, and check federal contracts, company families,
  offshore companies, court decisions, news releases and old copies of pages: [mcp/README.md](mcp/README.md).
- **Example issue.** An invented town and an invented factory, to show how to take one decision apart.

> **A pattern is a question for a department. It is never proof that anyone did wrong.** The only people
> named on purpose hold or held a public office. The app sends nothing. It isn't legal advice.

*Working name. It needs a new one before anyone else sees it: [CONCEPT.md](CONCEPT.md#the-name).*

## Run it

Needs Node.js 22.18 or later.

```bash
cd civic
npm install
npm run data         # downloads the government files, slowly on purpose, then builds the database
npm run build
npm start            # http://127.0.0.1:3200
```

The download takes about 45 minutes, because the sites ask for a wait between requests. If it stops,
run it again the same day and it carries on. Without the
data, or with a file an older version built, the app still runs and shows how to get it.

Later on:

| Command | What it does |
| --- | --- |
| `npm run data:offices` | Reads who holds office again, about half an hour. Worth doing after an election or a cabinet change |
| `npm run data:refresh` | Downloads everything again, except what was already downloaded today |
| `npm run data:build` | Builds the database again without downloading, about five minutes. Needed after an update to this code |

## Check it

```bash
npm run check                     # types, unit tests, production build
npx playwright install chromium   # once
npm run test:browser              # browser tests, on an invented database
```

If Chromium is already installed somewhere, point the browser tests at it with
`PLAYWRIGHT_CHROMIUM_EXECUTABLE`.

The tests never need the real files. They build a small invented set with planted patterns, and check
that each planted pattern is found, that look-alikes aren't, and that no invented person gets through.

## A tour in five minutes

1. **Home**: search for a town, charity or company you know.
2. Its page: what it was paid each year, by whom and for what, and which spellings were joined.
3. **Money**: pick a year and a department. *Suppliers it paid* shows the other half: who sold to them.
   *Charities* shows where charities' money comes from.
4. **Questions**: open one. Read the ordinary reasons first, then work through the steps under it.
5. **Photos and videos**: add a picture. See what the file says about itself, check its shadows against
   the sun, and save a copy with faces covered.
6. **Your cases**: press *Look around a made-up case*, then open each part from left to right.
7. **Who held office**: find who ran a department on the day a contract started.
8. **Have your say**: find your MLA, then open any route.
9. **Where the numbers come from** (`/data`): every file, its fingerprint, how often the name filter and the matching
   get it wrong, and the faults we found in the government's files.

## The documents

| File | What it answers |
| --- | --- |
| [NORTH_STAR.md](NORTH_STAR.md) | Where is this going, and what do we do when someone covers their trail? |
| [CONCEPT.md](CONCEPT.md) | What is it, who is it for, and what won't it do? |
| [PRD.md](PRD.md) | What must it do, and what's built? |
| [USER_JOURNEYS.md](USER_JOURNEYS.md) | What is it like to use? |
| [ARCHITECTURE.md](ARCHITECTURE.md) | How does it work? |
| [ROADMAP.md](ROADMAP.md) | What comes next, province by province? |
| [RESEARCH_REGISTER.md](RESEARCH_REGISTER.md) | What did we check, and what hasn't been checked? |

## What to know before relying on it

- **Alberta only**, and only what these files hold. Supplier
  payments cover tendered work and goods, but as one sum a year with no reason given. Most agencies,
  health bodies, what schools buy, and cities are missing.
- **Totals can be too low** where two spellings weren't joined.
- **No lawyer and no person has checked it.** The rules and phone numbers were read by AI models on
  2026-12-23, some only in search results.
- **The photo checks were tested on files we made**, not on pictures from a range of real phones.
- **Cases, photos and videos live in the browser.** Clearing it deletes them, so keep the originals and
  save backups. A backup isn't locked: anyone who gets the file can read it. The limit
  is 500 MB a file. Some phone formats (HEIC, HEVC) can be kept but not shown in every browser.
- **No police service or lawyer has looked at the file for police.** A possible link is a question. It
  isn't evidence.
- **It hasn't been tried with real users**, or by people who use assistive technology. English only.
- **There's no way to ask for a correction yet**, which is one reason it isn't online.
- **The office list has gaps.** Most councils aren't in it. Neither are past councillors, MPs and
  trustees, senior staff or people appointed to boards. The page says so.
- **MLA records belong to the Assembly**, which allows personal and public non-commercial use.

## Where this lives

In its own folder in the DotAmi repository for now. It shares no code with DotAmi, in either direction,
so it can move out as it is.

## Licence of the data

Contains information licensed under the
[Open Government Licence – Alberta](https://open.alberta.ca/licence) and the
[Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada).
MLA records © Legislative Assembly of Alberta. Members of Parliament and council members come from
[Represent](https://represent.opennorth.ca/), run by the non-profit Open North, which copies them from each
body's own site. We found no licence for that data on Represent. None of these bodies endorses this.
