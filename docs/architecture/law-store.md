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
  "provenance": [ { "source": "…", "sourceRef": "…", "recordedBy": "…", "recordedAt": "…", "confidence": "verified" } ]
}
```

`pageDate` is the "current to" date the Act's own page printed when the store was built: the date
to cite. `fileDate` is the date inside the XML file, which can be months older; `documentCurrency` is the
same file date, kept under its old name so nothing that reads it changes. When no page was read for a document,
`pageDate` is `null`, never the file's date. `recordedAt` in `provenance` carries a time of day: it is for the
store's own audit and is never shown on the screen.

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
the path the app reads. Exit 2 is a command line it cannot read. Alberta's Act is not built by it yet. A store built
before that date (schema version 8) is refused by the look-up with "Build the store with these tools to use it.",
and so is a stored document that has no sections, with its own reason.
