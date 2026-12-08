# The optional statute store behind "Show the words"

`GET /api/law/provision?source=<key>&label=<label>&sub=<path>` can show a provision's own
text next to a citation — the paragraph, the Act's currency date, and where the text came
from. The app does **not** ship the statutes; it calls a local store when one is configured.

## The contract the app expects

`LAW_STORE_PATH` points at a directory containing `contract/lookup.py`. The app runs

```
python <dir>/contract/lookup.py --source ita --label 20 --sub "(1)(a)"
```

and expects **one JSON object on stdout**:

```json
{
  "found": true,
  "source": "ita", "sourceName": "Income Tax Act (Canada)", "citation": "R.S.C., 1985, c. 1 (5th Supp.)",
  "officialUrl": "https://laws-lois.justice.gc.ca/eng/acts/i-3.3/",
  "documentCurrency": "2026-10-29", "pageDate": "2026-11-12", "fileDate": "2026-10-29", "sourceFormat": "xml",
  "label": "20", "heading": "Deductions permitted…", "inforceStart": "…", "lastAmended": null, "repealed": false,
  "text": "…the whole section…", "textLength": 67480,
  "focus": { "sub": "(1)(a)", "found": true, "path": "(1)(a)", "heading": "Capital cost of property", "snippet": "(a) such part of the capital cost…", "truncated": false },
  "notice": {
    "text": "Income Tax Act, current to 2026-11-12. This is a reproduction, not an official version. …",
    "title": "Income Tax Act", "pageDate": "2026-11-12", "pageUrl": "https://laws-lois.justice.gc.ca/eng/acts/i-3.3/",
    "licenceUrl": "https://open.canada.ca/en/open-government-licence-canada"
  },
  "noticeComplete": true,
  "provenance": [ { "source": "…", "sourceRef": "…", "recordedBy": "…", "recordedAt": "…", "confidence": "verified" } ]
}
```

`pageDate` is the "current to" date the Act's own page printed when the store was built: the date
to cite. `fileDate` is the date inside the XML file, which can be months older; `documentCurrency` is the
same file date, kept under its old name so nothing that reads it changes. When no page was read for a document,
`pageDate` is `null`, never the file's date. `recordedAt` in `provenance` carries a time of day: it is for the
store's own audit and is never shown on the screen.

`notice` is the notice that must travel with the words, filled from the store's registry (title, the page's date,
the page's address) in the exact words the maintainer picked: the fullest notice for the federal laws (with the
Open Government Licence – Canada and its link) and, for Alberta, "© Alberta King's Printer, [year]." with its
sentence that the official Statutes and Regulations should be consulted. `noticeComplete` is false while a part is
still a blank: Alberta's year (until the King's Printer says which year), or a federal page date the store does not
hold (the date phrase is then left out). Only answers that carry words have them; a refusal has neither.

For Alberta's Business Corporations Act (`abca`, `sourceFormat: "html"`) the words come from the King's Printer's
HTML page, read once: `pageDate` and `documentCurrency` are that page's "Current as of" date and `fileDate` is
`null` (there is no file apart from the page). Its sections are whole sections only: there are no pieces, so a
`sub` is refused as not cut into pieces, and `inforceStart` and `lastAmended` are `null` (the page's history line
stays part of the section's text). A range the page prints as one paragraph is one section labelled as printed
(`"52 to 80"`, `repealed: true`); a number inside it is "no provision labelled". `officialUrl` (and the notice's
`pageUrl`) is the King's Printer's landing address; `textUrl` is the page the words were read from.

A refusal is `{"found": false, "reason": "…"}` with a non-zero exit. When the section is there but the
place inside it is not a piece of it, the refusal also carries `"sectionFound": true`, the
section's own fields (`label`, `heading`, `officialUrl`, `documentCurrency` and the rest of the
header above), `"focus": { "sub": "(9)(z)", "found": false }` and no words of the Act, and
`reason` is one fixed sentence (the store's `lookup.py` lists them). When only a formula
letter is missing and one place fits, `"didYouMean"` names it; it is never answered with.
Keys: `source` is a registry key
(`ita` Income Tax Act · `itr` Income Tax Regulations · `cbca` · `abca`), `label` is the
section label as the store indexes it (`"20"`, `"1100"`, `"Sch. II Class 50"`), `sub` is a
place inside the section, written as a path (`(1)(a)`, `(2)[A](c.3)`, `(1)"term"`). Each
subsection, paragraph, clause and definition the Act marks is a row of its own, so the place
is either found, with its words and those of everything under it, or refused. Never a
neighbouring paragraph's words. [tools/law-store/README.md](../../tools/law-store/README.md)
lists the path forms. The app's route still accepts only part of that grammar (up to four
bracketed groups of lowercase letters or digits), so a place with a capital letter, a formula
letter, a defined word or a curly-brace marker in its path cannot be asked through it yet.

When the variable is unset, the route answers 503 with a plain reason and every citation
stays a link to the official text. Nothing else in the app depends on the store.

## Why it is not in this repo

Ingesting consolidated statutes is its own project: a registry of sources with their legal
basis, immutable dated snapshots, provenance on every row, and refusals (no undated
document, no unregistered source, no deletes). One such store exists privately and is what
the maintainers verify catalog entries against; the citation fields on every entry
(`verification.status`, `method`, `corpus` pointers) are the visible result. A public,
reusable store is welcome as a separate project that implements the contract above.

Since 2026-11-04 the tools that build and check that store are in this repo, in
[`tools/law-store/`](../../tools/law-store/README.md). The built store is still not, and the app still
reaches it only through `LAW_STORE_PATH`.

Since 2026-12-06 one command builds it: `python tools/law-store/contract/build.py --out <path>/law.db`. It reads
each federal law's page for its date, the XML file from the Department of Justice's own site (its GitHub copy only
when the site fails), and the page again; it refuses a law whose page shows no date (or two different ones), whose
page date moved during the read, whose file is dated after its page, or whose file names itself by another number
than the registry's `xml_id` (another law's file). It exits 0 only when every law is stored, dated from its page, with
sections and pieces; otherwise it exits 1 with one reason per law and leaves the store as `law.db.failed`, never at
the path the app reads. Exit 2 is a command line it cannot read. A store built
before that date (schema version 8) is refused by the look-up with "Build the store with these tools to use it.",
and so is a stored document that has no sections, with its own reason.

Since 2026-12-07 the build also stores Alberta's Business Corporations Act, read once from the King's Printer's HTML
page and cut into sections by the page's own Word classes (`tools/law-store/contract/kings_printer.py`), with no
pieces. A page that is not whole (its Act block or footer missing), has a paragraph with no closing `</p>`, or is
not UTF-8 is refused by name rather than stored short or damaged.
When the site refuses the read (403, 429, a page cut short, a page with no Act text) the build names the
reason, says a person can open the page in DotAmi's own browser, never retries, and exits 1 with the store set aside;
the federal laws are still built and reported on their own lines. `--skip abca` builds without reading that site (the
pull-request checks do); the look-up then answers "no dated document ingested for 'abca'". Requests carry no contact
address.

Since 2026-12-08 a weekly check says when a law moved. `tools/law-store/sources.lock.json` (committed, written only
by `build.py --write-lock`) holds what the last accepted build read: each law's page date and its file's address,
ETag, Last-Modified (as a fingerprint), length and sha256. `freshness.py` compares the sites with it, validators
first and the file's hash only when they differ or are missing, and says SAME, PAGE-DATE-ONLY (the page's date
moved, the file did not: not red), MOVED, UNREACHABLE, NOT-IN-LOCK or LOCK-MISSING. The `Law store` workflow runs it
weekly with the build and the checks and keeps one issue labelled `law-store` up to date (`issue.py`): opened when
something is red, commented on only when the state changes, closed when all is well. A manual run opens a pull
request with a refreshed lock; merging it is the maintainer's click.
