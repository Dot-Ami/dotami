# Civic Trace: product requirements

*Alberta version, on real records. "Built" means it works and a test covers it. Written 2026-12-23. It
replaces the version of 2026-10-26. The requirements for the invented example, the claim and evidence
method, are kept in § 6.*

## 1. Problem

- **The records are public and unreadable.** Alberta publishes millions of grant payments as yearly
  files. Few people will open one.
- **The same organisation has many names.** Without joining them, every total is wrong.
- **Nothing says what's normal.** A list of contracts can't tell you which ones deserve a question.
- **Suspicion has nowhere to go.** People share a screenshot, or give up, because nobody told them
  which body can answer.

## 2. What success looks like

1. In ten minutes, a resident finds who was paid for something they care about and says what they
   think of it.
2. A person takes one pattern and either explains it or knows which record would.
3. Whatever they think, they find a way to act that is open to them today.
4. Nobody is wrongly accused, and no private person appears.

## 3. People

- **Dana, resident.** Hears that "millions went to consultants". Has a phone and twenty minutes.
- **Marcus, researcher.** Retired bookkeeper. Good with tables, new to access requests, afraid of
  being wrong in public.
- **Ines, organiser.** Runs a parents' group and needs one clear ask and the right body.
- **The organisation on the page.** Didn't ask to be here. Needs the record to be right, the ordinary
  reasons shown, and a way to correct us.

## 4. Requirements

### Money

| ID | Requirement | State |
| --- | --- | --- |
| M1 | Load Alberta grants, sole-source contracts and supplier payments, and federal contracts with Alberta suppliers, from official files | Built |
| M2 | Keep each file's address, licence, download date and SHA-256, and say what it leaves out | Built |
| M3 | Ask each site no faster than its robots.txt allows, and never read a site that closes itself to robots | Built |
| M4 | Drop private people's names before anything is stored | Built. The measured miss rate is on the data page |
| M5 | Join spellings of one organisation, show the match and its confidence, and never join two places, two kinds of body, or a public and a Catholic school board | Built |
| M6 | Show totals by year, department and organisation, and split public bodies from the rest | Built. The split goes by name |
| M7 | Flag files with faults, and keep rows that can't be trusted out of organisation totals | Built. Three faults are on record; one is bad enough to leave out |
| M8 | Show what departments paid each supplier, from the Blue Book, by year, department and organisation | Built, 2021-22 on |
| M9 | Mark contracts that look entered twice, and leave them out of totals and patterns | Built |
| M10 | Every headline is its own sum, and lists that stop short say what the rest comes to | Built |
| M11 | Add the non-profit list and charity returns, with gifts seen from both ends, and leave out every director | Built, 2014 to 2025 |
| M12 | Add the federal company register, say how each line was joined, and link to the official page that names directors and controllers without copying them | Built |

### Questions

| ID | Requirement | State |
| --- | --- | --- |
| Q1 | Fixed rules, written down, the same for every organisation. No model decides what is flagged | Built, seven rules |
| Q2 | Each question shows the test, why it matters, the ordinary reasons, the rows, and a link to the source | Built |
| Q3 | Show how often chance alone would make the pattern, where shuffling is a fair test | Built for three rules |
| Q4 | No combined score, no ranking by suspicion | Built |
| Q5 | The question goes to the department that decided, not to the supplier | Built |
| Q6 | A firm that may be one person's own isn't named in a question or a ranked list | Built |
| Q7 | One program that used many suppliers makes one question about the department, not one per supplier | Built |

### Case files

| ID | Requirement | State |
| --- | --- | --- |
| C1 | Steps for getting unstuck, each naming a record, where it is, what it costs and what to do if it's refused | Built, nine steps |
| C2 | Mark each step as explained, unexplained, waiting or stuck, with notes | Built, kept in the browser |
| C3 | Copy the case as text, always with the ordinary reasons | Built |
| C4 | Draft the letter or access request. The person sends it | Built |
| C5 | A group works on one case | Later. Needs accounts and moderation |

### Photos and videos

| ID | Requirement | State |
| --- | --- | --- |
| E1 | Add photos and videos to a question, or to none yet. They stay in the browser, and nothing is uploaded | Built |
| E2 | Fingerprint each file, and hand back the original byte for byte | Built |
| E3 | Show what the file says about when, where and with what it was made, apart from what the person was told | Built for JPEG, HEIC, PNG, MP4 and MOV. It doesn't look everywhere, and the page says so |
| E4 | Say what a missing date, an editing program, an AI label or a mismatch can mean, ordinary reasons first. Never call a file real or fake | Built |
| E5 | Work out where the sun was, to test a time and place against the shadows | Built |
| E6 | Point out pictures that may be copies, so two copies don't count as two witnesses. The person compares them | Built. Plain pictures, such as letters and night shots, are never matched |
| E7 | Keep a moment of a video as a picture that points back to the video | Built |
| E8 | Save a copy with faces and plates covered, without the camera's date and place | Built, by mouse, finger or keyboard |
| E9 | List the files, with fingerprints, in the saved case file | Built |
| E10 | Read signs and documents in a picture, on this computer | Not built |
| E11 | What public records say about someone's public role | Offices built, with who counts written down. Lobbying and appointments are links to search by hand, because copying them isn't clearly allowed. Not joined to payments or questions, on purpose |
| E12 | The minister who answered for a department on a day | Built |

### Your cases

| ID | Requirement | State |
| --- | --- | --- |
| W1 | Keep events, people, organisations, places, notes, records and photos as cards, in the browser only | Built |
| W2 | Every card and link says how it is known: seen, on record, told, or a guess. The person has to pick, and nothing is picked for them. Nothing is shown as surer than what it rests on | Built |
| W3 | Pick names, days, phone numbers, plates and sums out of a note, and offer them. Nothing is added until the person says so | Built, by fixed rules. It misses some and offers a few wrong ones |
| W4 | Draw the case as a map, and show how any two cards are joined | Built |
| W5 | Draw it as a storyboard in date order, with the gaps written out and a table of who was there. Being named, or telling someone about it, never counts as being there | Built |
| W6 | Suggest possible links, each with its reason and why it may be chance. A person says yes or no, and a no is remembered | Built |
| W7 | Compare two organisations in the public records, and say how many others share the same thing. Never send a name that is on a person's card | Built |
| W8 | List the weakest points of the case, and what to try when stuck | Built |
| W9 | Weigh explanations by what goes against each, with an ordinary one always asked for | Built. It helps with order. Studies found it doesn't cure bias |
| W10 | Write down every change, and let the last one be undone | Built. Undo doesn't reach photos, and says so |
| W11 | Save the whole case as one file with a fingerprint for each part, and open it again | Built. Not locked with a password |
| W12 | Make a file for police, to print or save as a folder with the untouched originals. Guesses go in their own part, and a warning shows when a name that was left out is still in the text | Built. No police service has looked at it |
| W13 | Look up or identify a person | Not offered |

### Having a say

| ID | Requirement | State |
| --- | --- | --- |
| S1 | Who decides what, and your MLA by riding | Built |
| S2 | Ways to act, from five minutes to running for office, each with who can, cost, time, limits and the official page | Built |
| S3 | Show what's open, closed or over today, and warn when the rules haven't been re-read lately | Built |
| S4 | Record what you think, for yourself | Built, kept in the browser |
| S5 | Tell people where a crime goes, and what not to do | Built |
| S6 | How government and contractors work, in plain words | Built |
| S7 | One button clears everything the browser kept | Built |
| S8 | Help a person see what is online about them and get it removed, without asking them anything or looking anyone up | Built, as links and letters |

### Access

| ID | Requirement | State |
| --- | --- | --- |
| A1 | Read-only API over the same queries as the pages | Built |
| A2 | MCP server over the same queries | Built, for the real records |
| A3 | MCP tools for federal contracts and grants, company families, offshore companies, court decisions, news releases and old copies of pages, by organisation only | Built. Old copies tested on invented answers only |
| A4 | For any organisation, say where to look next: registers, courts, lists and leaks, each with what its answer doesn't mean | Built, as links |
| A5 | Check a name against Canada's sanctions and terrorist lists on this computer, and never call a shared name a match | Built |

## 5. Rules that don't bend

1. **Organisations and offices, never private people.** There is no face search, and nothing that finds
   where a person lives or is.
2. **A pattern is a question.** No page says or hints that anyone did wrong.
3. **Every number comes from a file you can open.**
4. **Nothing is sent.** No code in the app can send, file or publish. A test fails if someone adds it.
5. **What you think and write stays in your browser.**
6. **Invented and real never share a page.**
7. **We say what we don't know**, including what the files leave out.

## 6. The invented example

It keeps the first version's method, for following one decision closely. These still hold, and are
tested:

- A quotation is a reference to a passage in a stored source. No screen types one.
- A claim is one precise statement with a status. With no matching evidence it shows as unresolved.
- Repeats of one source count once.
- A proposed rule is never shown as in force, and a guideline is never shown as a limit.
- A deadline counts as open only if it is ahead and was checked in the last 14 days.
- Relationships are typed exactly: owning, funding, contracting and employing are different. There is
  no "controls".
- Nothing is copied out of the drafting box until the person approves that exact text.

## 7. Accessibility and privacy

- Target: WCAG 2.2 AA. Checked at phone width with no sideways scrolling, in light and dark.
- *Not done:* an audit with people who use assistive technology, a reading-level test, French.
- No accounts, cookies, analytics or third-party scripts. The app answers only on this computer.
- Cases, photos and videos are kept in the browser's own storage. The clear button removes them.
- Search words stay on the machine, because the app does.

## 8. How we'll know it works

| Question | How we'd find out |
| --- | --- |
| Do people understand that a question isn't a finding? | Ask them to explain one back to us. If more than one in five calls it proof, reword it |
| Are the questions worth asking? | Send ten to departments and log the answers |
| Is the matching right? | A person checks 100 joined names per release |
| Does it lead to action? | Self-reported: did you write, ask, or show up? |
| Is it fair? | Ask organisations that appear in it |

## 9. Risks

| Risk | What limits it |
| --- | --- |
| Someone is wrongly suspected | Question wording, ordinary reasons, chance comparison, lawyers before launch |
| Two bodies joined as one | Hard rules against known traps, a high bar, every joined spelling shown on the page. The December 2026 review found wrong joins, now fixed. A person still has to check a sample |
| A private person slips through | The filter leans toward dropping names, and stricter rules were added after the December 2026 review found some. Nobody has read the finished file yet. A business run under a person's name can still be found by searching |
| The rules change | Dates on every rule, a warning when they get old |
| The government's file is wrong | Known faults listed, amounts shown as published |
| The tool is used to harass | The only people named on purpose hold or held a public office. They are found by first and last name, and never shown beside a question. Someone can be hidden at once. Content check, report page |
