# The law store's builder tools

Python that turns Canadian statutes into one SQLite file, cuts each Act into the pieces its official file marks,
and checks citations against it. It is for maintainers and CI: it never runs on a person's computer, and nothing
here goes into the installer.

| Path | What it is |
| --- | --- |
| `contract/build.py` | The one command that builds a whole store: the three federal laws and Alberta's Act, each dated from its own page, or a named reason and exit 1 |
| `contract/freshness.py` | The weekly check: compares each law's page date and file with `sources.lock.json` and says SAME, PAGE-DATE-ONLY, MOVED, UNREACHABLE, NOT-IN-LOCK or LOCK-MISSING |
| `contract/issue.py` | Keeps one GitHub issue labelled `law-store` in step with the weekly check, through the `gh` command |
| `contract/lock.py` | Reads and writes the lock. Standard library only, no network |
| `sources.lock.json` | The lock: what the last accepted build read, per law. Written only by `build.py --write-lock` |
| `contract/kings_printer.py` | Reads Alberta's Act from the King's Printer's HTML page: its date, its words, its sections. Standard library only, no database |
| `contract/corpus_contract.py` | The only writer and reader. Refuses undated documents, unregistered sources, quotes outside their section, a batch of pieces that does not add up, and deletes |
| `contract/selftest.py` | Proves each refusal fires, and that the pieces and the look-up are right. Offline, on a temporary store and on an invented Act |
| `contract/cite_check.py` | Checks that cited sections, and places inside them, exist, with deliberately fake controls that must not be found |
| `contract/piece_check.py` | Checks the stored pieces of the three real federal laws against their official files. Needs a built store |
| `contract/pieces.py` | Cuts one Act's XML into pieces. Pure functions, no database, standard library only |
| `contract/ingest_xml.py`, `fetch_document.py`, `parse_provisions.py`, `extract_references.py` | Fetch a source, split it into provisions and pieces, find its cross-references |
| `contract/lookup.py` | One provision's words, or one place inside it, as JSON, for "Show the words". Refuses a place that is not there |
| `contract/new_store.py` | Makes an empty `law.db` from `migrations/` |
| `testdata/widget-act.xml` | An invented Act, in the official file's element names, that the selftest cuts and asks about. It holds no law |
| `testdata/fake_gh.py` | A stand-in for the `gh` command that the selftest puts on PATH to test `issue.py`. It never reaches GitHub |
| `testdata/invented-kings-printer.html` | An invented page in the shape of the King's Printer's, that the selftest parses, plants faults in and builds. It holds no law |
| `registry.yaml` | Every source with its legal basis. No entry, no ingestion |

## What a piece is

A piece is one unit the official file marks inside a section: a subsection, a paragraph, a subparagraph, a clause,
a definition, a line of a formula, or the words that carry on after a list. Each piece is a row of its own in the
`piece` table, with its own words, its label, its own heading and its place in the tree.

A place inside a section is then either a row or it is not, so the look-up never has to guess which words belong
to it. A section's row in `provision` is unchanged: it still holds the whole section, and pieces sit beside it.

## Where a piece is: the path

A place inside a section is a path. The empty path is the section itself. Each piece adds one part to its parent's path:

| Form | Example |
| --- | --- |
| a labelled unit adds its label | `(12)`, `(12)(a)(ii)`, and a clause `(1)(b)(ii)(A)` |
| a decimal label stays one label; so does a range the file prints | `(c.3)`, `(8) to (15)` |
| a formula letter is in square brackets | `(1)(b)[A](ix)` |
| a definition is its quoted term, and its insides follow | `(1)"widget"`, `(1)"widget"(e)(iii)(B)` |
| words that carry on after a list | `(4){continued#1}` |
| a formula, and its "where" | `(1)(b){formula#1}`, `(1)(b){formula#1}{where}` |
| a unit with no label | `{unlabelled#1}` |
| a block quoted inside an amendment | `{quoted#1}` |

**A repeated path.** When a second or later unit in the same section has the same path as an earlier one, it
gets `{dup#2}`, then `{dup#3}`, in the order of the document. The first keeps the bare path. Two definitions of
one word, or three lines with the same label under one formula letter, are the cases. Of the three real laws,
only the Income Tax Act has any; `piece_check.py` prints the count so a change is seen.

## Running the checks

```bash
pip install --require-hashes -r tools/law-store/requirements.txt
python tools/law-store/contract/selftest.py
python tools/law-store/contract/build.py --out tools/law-store/law.db
python tools/law-store/contract/build.py --out tools/law-store/law.db --skip abca   # without reading Alberta's site
python tools/law-store/contract/cite_check.py
python tools/law-store/contract/piece_check.py
python tools/law-store/contract/lookup.py --source ita --label 18 --sub "(12)"
python tools/law-store/contract/freshness.py                       # each law against sources.lock.json
python tools/law-store/contract/issue.py --freshness out.json --dry-run
```

## Building the store: `build.py`

`build.py --out PATH` makes a new store at `PATH` and fills it with every registered source it can read: the Income
Tax Act (`ita`), the Income Tax Regulations (`itr`) and the Canada Business Corporations Act (`cbca`) from their XML
files, and Alberta's Business Corporations Act (`abca`) from the King's Printer's HTML page (see "Alberta's Act"
below). For each federal law it reads the "current to" line on the law's own page (the registry's `urls[0]`, found by
its `currency_selector`), then the XML file, then the page again. The file is read from the Department of Justice's
own site (`xml_url`, `laws-lois.justice.gc.ca/eng/XML/...`); only when that read fails is the Department's GitHub copy
read instead (`xml_path`), which can lag the site by months. The output and the provenance row say which was read.

A source is refused, with its reason, when its page shows no date, when the two reads of the page give different
dates, or when the file's own date is later than the page's: either way the page and the file would not be the same
consolidation. The date must follow the selector straight away ("Act current to 2026-11-12"): a "current to" line
with no date of its own is no date, whatever date is printed after it, and a page that prints the line twice with
two different dates is refused. The file must be the law its key names: its `<Identification>` carries its own
number (an Act's `ConsolidatedNumber`, a regulation's `InstrumentNumber`), and that number must be the registry's
`xml_id` (`I-3.3`, `C-44`, `C.R.C., c. 945`), so another law's file, saved or fetched, is never stored under this
law's name. An entry with no `xml_url` or no `xml_id` is refused before anything is read. When every source has
run, the build reads the store back and checks that each one is there, dated from its page, with section rows and
pieces (pieces only where the registry requires them: not for Alberta).

The store is built at `PATH.partial`. Only when every source passes is it renamed to `PATH`. On any failure, Ctrl-C
included, it is renamed to `PATH.failed` (an older `.failed` is replaced; when that cannot be done, because the old
one is read-only, held open or a folder, the failed store is removed instead and the output says so) and the build
exits 1, printing one reason per failed source; a store that failed is never at the finished path, and no
`PATH.partial` is left to block the next build. `PATH` itself is never overwritten: if it exists, the
build refuses before it reads anything.

For each source it prints the page's date and how it was found, the file's date, the counts of sections and pieces,
and where the file came from. It prints no time of day: the provenance rows keep the moment each was written
(`recorded_at`), and that is never printed by the build.

| Option | What it does |
| --- | --- |
| `--out PATH` | Where the store goes. Required; refused if a file is there |
| `--saved KEY=FILE` | Use a saved copy of that law's XML instead of reading it (may repeat). Only the file's name goes into the provenance |
| `--page-date KEY=YYYY-MM-DD` | For a `--saved` law only: the page's date, given by hand. Without it the page is read once. The output says which |
| `--keep DIR` | Also write each file read into `DIR/KEY.xml` (Alberta's page into `DIR/abca.html`), so `piece_check.py --xml` can check against the very bytes built from |
| `--write-lock PATH` | Also write the lock (see "The weekly check") from the bytes this build read. Not with `--saved` or `--skip` (exit 2); a federal file read from the GitHub copy fails the build. Written after the store is at `PATH` |
| `--skip KEY` | Leave a registered source out on purpose (may repeat). The output says `SKIPPED`; the store holds no document for it, so the look-up answers "no dated document ingested" for it. A key that is not registered is exit 2 |

Exit codes: 0 built; 1 refused or failed; 2 a command line it cannot read. **Alberta missing is exit 1**: when its
page cannot be read or parsed, the build still reads, stores and checks the three federal laws in the same run and
prints each on its own line, then names Alberta's reason, sets the store aside as `PATH.failed` and exits 1. A store
with Alberta left out on purpose is made with `--skip abca`, which can exit 0. The pull-request checks build that
way, so they never read Alberta's site; after a merge to main the workflow builds Alberta alone in a step of its own
that cannot stop the job.

## Alberta's Act

The King's Printer publishes no XML, so `abca` is read from its HTML page (the registry's `text_url`), once. The
registry says how: `text_layout: kings-printer` (the parser, `contract/kings_printer.py`), `page_date_from:
text_url` (the "Current as of" date is read from the same bytes as the Act, in the page's `currentToDate` block
only; the landing address in `urls[0]` is a JavaScript shell with no date) and `pieces_required: false`.

- **What is stored.** The Act's own words, one paragraph per line, as printed: no table of contents, no navigation,
  no footer. Inline parts are joined with no space put in between (so a title in italics keeps its comma), runs of
  spaces and non-breaking spaces are one space, and other characters are kept (the page's hyphens in names are
  U+2011, the non-breaking hyphen). A quote copied from the page matches the stored words.
- **Sections.** Every paragraph on the page carries a Word style as its class; a `Section` paragraph starts a
  section, and its number is the text of its `SectionNumber` spans, never guessed from the shape of a line. A section
  runs to its own last paragraph, its history line included; the next section's heading, a Part's title and the
  footer are never inside it. The page's headings (`Sidenote`, `Sidenote2`, `SidenoteXSB`) become the sections'
  headings. A range printed as one paragraph is one row labelled as printed (`52 to 80`, repealed, with no heading):
  a look-up of `60` is refused with the usual "no provision labelled" sentence. A section is flagged repealed only
  when every paragraph of it but its history line is a "Repealed" line, so a section whose (1) is repealed and whose
  (2) is live is not.
- **What it does not have.** No pieces: a place inside an Alberta section (`--sub`) is refused with "is not cut
  into pieces". No in-force or amendment dates per section: the page prints none, and its history line ("RSA 2000
  cB-9 s1;2005 c8 s2") is kept as words, not read as a date. One date for the whole Act, the page's.
- **Checked against the page itself.** The section numbers must rise strictly; every number the page's own table of
  contents lists must be found (the contents do not list ranges or some repealed sections, so sections found beyond
  it are allowed, and the build names them); a paragraph class the parser does not know, a `Section` with no number,
  or a number that is not a number or a range of numbers refuses the whole source by name.
- **Checked that the page is whole and undamaged.** The page must end as the site prints it: the Act's block closed
  and the page's footer after it, so a copy cut short (live or saved) is refused even when the cut falls between two
  paragraphs of the last section. A paragraph with no closing `</p>` is refused rather than dropped, and bytes that
  are not UTF-8 are refused rather than stored as replacement characters.
- **When the site does not give it.** A 403 (the site refuses the read), a 429 (it asks for fewer reads), a page
  cut short, a site that cannot be reached, or a page with no Act text (a challenge page answered with 200) fails
  Alberta with that reason by name and the sentence: "The build does not try again; a person can open the page in
  DotAmi's own browser instead." The build never retries and never changes how it presents itself to get past a
  block. The site's robots file reads `Disallow: /`; the maintainer ruled on 2026-11-23 that the builder keeps
  reading while nothing blocks it (the registry records it).
- **A saved page.** `--saved abca=FILE` reads a saved copy of the page instead; its date is the saved page's own,
  and a `--page-date abca=...` that differs from it is refused.

## The two dates

Each document keeps two dates, apart. The **page date** is the "current to" date the law's own page printed when the
store was built (migration `0009`, column `page_date`): it is the date to cite. The **file date** is the date inside
the XML file (`lims:current-date`), which can be months older: on 2026-11-17 the corporations Act's file said
2026-03-31 while its page said 2026-10-29. The look-up answers with both, as `pageDate` and `fileDate`.
`documentCurrency` keeps its old meaning, the file's date. A document stored without a page read (by `ingest_xml.py`
alone) has `pageDate: null`; it is never filled in from the file's date. A document read from an HTML page (Alberta's
Act, `sourceFormat: "html"`) has no file of its own: its `fileDate` is `null`, and `documentCurrency` and `pageDate`
are both the page's date, read from the same bytes as its words.

## The weekly check: the lock, `freshness.py` and the issue

**The lock.** `sources.lock.json` is committed. For each law the build reads it holds the page's date and, for the
file the build read (a federal law's XML on the Department's site, Alberta's page), its address, its ETag, its
Last-Modified, its length in bytes and its sha256. It is written only by `build.py --write-lock PATH`, from the very
bytes and response that build read; nobody edits it by hand. Last-Modified is kept as a fingerprint
(`sha256:` and the hash of the header's exact words), because the header carries a time of day: it compares just as
exactly and shows none. The King's Printer sends neither ETag nor Last-Modified, so Alberta's are `null`.

**`freshness.py`** compares each law now with the lock. It reads the page's date (a federal law's own page; Alberta's
`text_url` page, only as far as its date block), then the file's validators (a HEAD of the federal XML; for Alberta
the headers of the same read). Only when the validators differ from the lock's or are missing is the whole file read
and its sha256 compared. Each law gets one state:

| State | Means | Red? |
| --- | --- | --- |
| `SAME` | The page's date and the file are as in the lock | no |
| `PAGE-DATE-ONLY` | The page's date moved and the file did not. Said, with both dates. The federal pages share one date across the site (on 2026-12-06 all three read 2026-11-12 while their files had not changed for months), so a moved date alone is not a change of law | no |
| `MOVED` | The file's bytes changed. Both page dates are given, the lock's and now | yes |
| `UNREACHABLE` | The page or the file could not be read (a 403 and a 429 are named; a file cut off before the length the site declared is this, never `MOVED`), or the page shows no date | yes |
| `NOT-IN-LOCK` | The lock has no entry for the law, or locks it at another address than the one the check reads | yes |
| `LOCK-MISSING` | No lock, or a file that is not one. Nothing is read from the network | yes |

Exit 0 when every law is `SAME` or `PAGE-DATE-ONLY`, 1 otherwise, 2 for a command line it cannot read. `--lock PATH`
and `--registry PATH` point elsewhere; `--json PATH` also writes the result as JSON for the issue step (`--json -`
prints only the JSON). It prints dates only, never Last-Modified, and its requests carry no contact address (the
selftest fails if an email address or a link comes back into any header). A site that vouches with its validators is
trusted: a lock whose sha256 was changed by hand while its ETag still matches is not caught until the file moves.

**`issue.py`** keeps one issue, found by the label `law-store` among the open issues (the lowest number when there are
several). When something is red (a law not `SAME` or `PAGE-DATE-ONLY`, a check named with `--failed`, no freshness
result, or one that is red by its own `red` or `lockProblem` or names no law at all) and no issue is open, it
creates the label if missing and opens one with a fixed title; when one is open, it comments only if the state
changed. When all is well it comments and closes the open issue, and with none open it
does nothing. Each text it writes carries the state as one line, `<!-- law-store-state: {...} -->` (each law's state
and page dates, and the failed checks' names), and the last such line in the issue is what it compares with; a
person's comment is passed over. Each failed check and each law not `SAME` is a line of its own. It works only
through the `gh` command; `--dry-run` makes no `gh` call and prints what it would do and the text it would write.
The selftest runs it against `testdata/fake_gh.py` and refuses to run it at all if `gh` is not that stand-in.

**The workflow** (`.github/workflows/law-store.yml`) runs the `weekly` job once a week and when run by hand with job
`weekly`: the selftest, the build of the three federal laws, Alberta's build in a store of its own (a refusal from
its site never stops the rest), the citation and piece checks, `freshness.py`, then `issue.py` with the name of every
step that failed, and it goes red if any did. That job alone has `issues: write`, set on the job, in its own
concurrency group. A run by hand with job `refresh-lock` builds all four laws with `--write-lock`, checks the new lock,
and opens a pull request with it (`contents: write`, `pull-requests: write`, on that job only); the maintainer merges
it. The pull-request checks keep `contents: read` only. GitHub turns a schedule off after 60 days without activity
in the repository; the workflow's page then offers to turn it back on.

## Ingesting one law: `ingest_xml.py`

`ingest_xml.py ita cbca itr` stores laws into the store beside the tools (`law.db`, made by `new_store.py`), with no
page date. It exits 1 when any law named was not stored: the file could not be read, did not parse, held 0
sections, or its batch was refused. It reads the file the same way the build does, and the build stores each law
through it. It cuts each into pieces in the same step: the document, its section rows and its pieces are written
together, so a refused batch leaves nothing behind. Before they are written, each section's
pieces are checked against the section: their own words, put back in order, must be the section's words. A section
that fails (words after a list that the cutting would move, stray words between units) gets no pieces; its row stays,
a place inside it is refused as not held, and the ingest names it and counts it as `NOT CUT`. A law whose currency
date is not a calendar date (`YYYY-MM-DD`), or whose file nests its elements too deeply to read, is refused by name
and nothing of it is stored. `piece_check.py` reads the same three files a second time to compare with, the way
the build reads them, or reads saved copies given as `--xml KEY=FILE`.
`cite_check.py` and `piece_check.py` take `--db PATH` for a store built elsewhere. The `Law store` workflow builds a
throw-away store with `build.py` and runs every check on it.

**A store built before this change must be built again with these tools.** The schema is now version 9 (the page
date). An older store, version 8 included, is refused, and the refusal says to build it again.

## What the look-up answers

- Every answer about a stored document carries `pageDate` (the date to cite) and `fileDate` (see "The two dates").
- Every answer that carries words (`found: true`) carries `notice` and `noticeComplete`. `notice` is the registry's
  notice for the source, filled: `text`, `title`, `pageDate`, `pageUrl` (the registry's `urls[0]`; for Alberta that
  is the King's Printer's landing address, while its date and words were read from `text_url`) and `licenceUrl` (the
  Open Government Licence for the federal laws, null for Alberta). The federal text is the fullest notice the
  maintainer picked, word for word ("…, current to <page date>. This is a reproduction, not an official version. …
  Open Government Licence – Canada."); when no page date is stored the date phrase is left out, never "None" or the
  file's date, and `noticeComplete` is false. Alberta's is the acknowledgement he picked, "© Alberta King's Printer,
  [year]." with its sentence on the official Statutes; the year stays a visible `[year]`, and `noticeComplete` stays
  false, until the King's Printer says which year (the registry's `notice.year`). A refusal carries no notice.
- With no `--sub`: the section's whole text, from its row, as before. A source stored from an older HTML copy has
  no pieces and still answers this way.
- With a `--sub` that is a row: `found: true`. `focus` holds the place's path, its own heading, and its words with
  those of everything under it, one line per piece, indented one step for each level. A long answer is cut at
  4,000 characters and says `truncated: true`.
- With a `--sub` that is not a row: `found: false`, exit 1, and `sectionFound: true` with the section's label,
  heading, official address and date. One reason line says there is no such place. No words of the Act come back
  with a refusal. When only a formula letter is missing and exactly one place fits, `didYouMean` names it. The
  answer is still a refusal.

The reason is always one of a fixed few: the section has no such place; no provision has that label; the stored
copy is not cut into pieces; the stored copy has no sections at all (a document stored half way, refused whole); the
insides of that section are not held; the source is not in the registry; no dated
document is stored; the store is of an older shape; the store or its registry could not be read (a damaged file, a
missing table, YAML that does not parse); or the command line was not one the look-up reads.

Every refusal, whatever the cause, is one line of JSON and exit 1, never a traceback or a usage message. A value
that starts with `-` is read as the value (`--sub -x` asks for the place `-x`).

## What is not covered

- The insides of schedules other than the Regulations' Schedule II classes. Their sections are rows, but they have
  no pieces, and a place inside one is refused with a reason that says so.
- French.
- Alberta's pieces. Its sections are rows, but they are not cut into pieces (whole sections only), and they carry
  no in-force or amendment dates.
- Where each definition applies. A definition is a piece; its reach is not recorded.
- Cross-references per piece. They are still found per section.

## What never goes in this repository

No built store (`*.db` is ignored by git) and no Act text beyond short test quotes. The invented Act in
`testdata/` holds no law. Whether law text may ship in a public release is a question for a lawyer, and the answer
is not in yet.
