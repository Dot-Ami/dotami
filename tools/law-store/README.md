# The law store's builder tools

Python that turns Canadian statutes into one SQLite file, cuts each Act into the pieces its official file marks,
and checks citations against it. It is for maintainers and CI: it never runs on a person's computer, and nothing
here goes into the installer.

| Path | What it is |
| --- | --- |
| `contract/build.py` | The one command that builds a whole store: every federal law, dated from its own page, or a named reason and exit 1 |
| `contract/corpus_contract.py` | The only writer and reader. Refuses undated documents, unregistered sources, quotes outside their section, a batch of pieces that does not add up, and deletes |
| `contract/selftest.py` | Proves each refusal fires, and that the pieces and the look-up are right. Offline, on a temporary store and on an invented Act |
| `contract/cite_check.py` | Checks that cited sections, and places inside them, exist, with deliberately fake controls that must not be found |
| `contract/piece_check.py` | Checks the stored pieces of the three real federal laws against their official files. Needs a built store |
| `contract/pieces.py` | Cuts one Act's XML into pieces. Pure functions, no database, standard library only |
| `contract/ingest_xml.py`, `fetch_document.py`, `parse_provisions.py`, `extract_references.py` | Fetch a source, split it into provisions and pieces, find its cross-references |
| `contract/lookup.py` | One provision's words, or one place inside it, as JSON, for "Show the words". Refuses a place that is not there |
| `contract/new_store.py` | Makes an empty `law.db` from `migrations/` |
| `testdata/widget-act.xml` | An invented Act, in the official file's element names, that the selftest cuts and asks about. It holds no law |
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
python tools/law-store/contract/cite_check.py
python tools/law-store/contract/piece_check.py
python tools/law-store/contract/lookup.py --source ita --label 18 --sub "(12)"
```

## Building the store: `build.py`

`build.py --out PATH` makes a new store at `PATH` and fills it with every registered source that is read from an
XML file: the Income Tax Act (`ita`), the Income Tax Regulations (`itr`) and the Canada Business Corporations Act
(`cbca`). For each one it reads the "current to" line on the law's own page (the registry's `urls[0]`, found by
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
pieces.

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
| `--keep DIR` | Also write each file read into `DIR/KEY.xml`, so `piece_check.py --xml` can check against the very bytes built from |

Exit codes: 0 built; 1 refused or failed; 2 a command line it cannot read. Alberta's Act is not built yet: its
sections need a parser of their own, and the build names it as not built rather than leaving it out silently.

## The two dates

Each document keeps two dates, apart. The **page date** is the "current to" date the law's own page printed when the
store was built (migration `0009`, column `page_date`): it is the date to cite. The **file date** is the date inside
the XML file (`lims:current-date`), which can be months older: on 2026-11-17 the corporations Act's file said
2026-03-31 while its page said 2026-10-29. The look-up answers with both, as `pageDate` and `fileDate`.
`documentCurrency` keeps its old meaning, the file's date. A document stored without a page read (by `ingest_xml.py`
alone) has `pageDate: null`; it is never filled in from the file's date.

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
- Alberta. Its Act is not read from an official XML file, so it has no pieces, and `build.py` does not build it
  yet (it says so); its sections need a parser of their own, the next step.
- Where each definition applies. A definition is a piece; its reach is not recorded.
- Cross-references per piece. They are still found per section.

## What never goes in this repository

No built store (`*.db` is ignored by git) and no Act text beyond short test quotes. The invented Act in
`testdata/` holds no law. Whether law text may ship in a public release is a question for a lawyer, and the answer
is not in yet.
