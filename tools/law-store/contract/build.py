r"""Build a whole law store with one command.

    python tools/law-store/contract/build.py --out tools/law-store/law.db
    python tools/law-store/contract/build.py --out law.db --saved ita=saved/ita.xml --page-date ita=2026-11-12
    python tools/law-store/contract/build.py --out law.db --keep saved/

What it does, for every registered source that is read from an XML file (today the Income Tax
Act, the Income Tax Regulations and the Canada Business Corporations Act):

  1. reads the "current to" line on the source's own page (``urls[0]``, found by its
     ``currency_selector``), then the XML file (``xml_url`` on the Department's own site, or its
     GitHub copy when the site cannot be read), then the page again. The two reads of the page
     must give the same date, and the file's own date may not be later than the page's: either
     way the source is refused, because the page and the file would not be the same
     consolidation. The date must follow the selector straight away; a page that prints the
     line with no date, or twice with two different dates, is refused. The file must also name
     itself, in its <Identification>, by the registry's ``xml_id`` ("I-3.3", "C.R.C., c. 945"):
     another law's file is refused, never stored under this law's name;
  2. stores the law, its section rows and its pieces in one transaction (``ingest_xml``), with
     both dates: the page's (the one to cite) and the file's;
  3. checks, once every source has run, that each one is in the store, dated from its page,
     with section rows and pieces.

The store is built at ``PATH.partial``. Only when every source passes is it renamed to
``PATH``; on any failure (Ctrl-C included) it is renamed to ``PATH.failed`` (an older ``.failed``
is replaced; when that cannot be done the failed store is removed instead, and the output says
so) and the build exits 1 with one named reason per failed source. A store that failed is never
at the finished path. ``PATH`` itself is never overwritten: if it exists the build refuses
before reading anything.

``--saved KEY=FILE`` uses a saved copy of a law's XML instead of reading it from the network
(a run that must not depend on the site). Its page date then comes from
``--page-date KEY=YYYY-MM-DD`` when given, else from one read of the page; the output says
which. ``--keep DIR`` writes each file the build read into ``DIR/KEY.xml``, so
``piece_check.py --xml`` can check the store against the very bytes it was built from.

Alberta's Business Corporations Act (``abca``) is read another way, because the King's Printer
publishes no XML: the registry names a ``text_layout`` (``kings-printer``, parsed by
``kings_printer.py``) and ``page_date_from: text_url``. Its page is read ONCE: the "Current as of"
date and the Act's words come from the same bytes, so there is nothing to read before and after.
Its sections become rows; it is not cut into pieces (``pieces_required: false``), and the end check
does not ask it for any. When the site refuses the read (403), asks for fewer reads (429), cuts
the page short, cannot be reached, or answers with a page that holds no Act text (a challenge
page answered with 200), the source fails with that reason by name and the sentence that a person
can open the page in DotAmi's own browser. The build never tries again and never changes how it
presents itself to get past a block. ``--saved abca=FILE`` reads a saved copy of the page instead;
its date is the saved page's own, and a ``--page-date`` that differs from it is refused.

Alberta failing fails the build: exit 1, the store set aside as ``PATH.failed``, never at
``PATH``. The federal laws are still read, stored and checked in the same run, and each is
reported on its own line, so their counts are seen whatever Alberta did. ``--skip KEY`` (may
repeat) leaves a registered source out on purpose, for a run that must not read its site (the
pull-request checks skip ``abca``): the output says ``SKIPPED``, the build can then exit 0, and
the store holds no document for it, so the look-up answers "no dated document ingested" for it.
A ``--skip`` naming a source that is not registered is a command line it cannot read (exit 2).

A registered source with neither an XML file nor a text layout is named as not built. One
registered as not ingestible is named and skipped.

``--write-lock PATH`` (ticket C3) also writes the lock that ``freshness.py`` compares with each week
(``tools/law-store/sources.lock.json``, see ``lock.py``): per source, the page's date and, for the file
the build read (a federal law's XML, Alberta's page), its address, ETag, Last-Modified (as a
fingerprint), length and sha256, all from the very bytes and response of this build. It is written only
when every source was built, and only when each file was read from its official address (the
registry's ``xml_url``, or Alberta's ``text_url``): a federal file that came from the GitHub copy fails
the build with that reason, because the lock would then describe a file the weekly check never reads.
``--write-lock`` cannot be given with ``--saved`` or ``--skip`` (exit 2): a saved file has no response to
take validators from, and a lock with a source left out would make every weekly check red. The lock is
written after the store is at ``PATH``; if writing it fails the build says so and exits 1, with the
store left at ``PATH`` and the old lock untouched.

Exit codes: 0 built; 1 refused or failed (one reason per source); 2 a command line it cannot
read. Nothing printed carries a time of day: the dates are the page's and the file's, and the
provenance rows' ``recorded_at`` is never printed here.
"""

from __future__ import annotations

import http.client
import os
import re
import sys
import urllib.error
import urllib.parse
from collections.abc import Callable
from dataclasses import dataclass, field
from io import BytesIO
from pathlib import Path
from xml.etree import ElementTree

sys.path.insert(0, str(Path(__file__).resolve().parent))

import ingest_xml  # noqa: E402
import kings_printer  # noqa: E402
import lock as lock_file  # noqa: E402
from corpus_contract import (  # noqa: E402
    REGISTRY_PATH,
    CorpusContract,
    Provenance,
    RefusalError,
    Snapshot,
    load_registry,
)
from fetch_document import html_to_text, to_iso  # noqa: E402
from ingest_xml import (  # noqa: E402
    LIMS,
    NOTE_SAVED,
    Fetched,
    Origin,
    fetch_official,
    http_get,
    ingest_checked,
    is_iso_date,
)
from new_store import create  # noqa: E402

USAGE = (
    "usage: build.py --out PATH [--saved KEY=FILE ...] [--page-date KEY=YYYY-MM-DD ...] [--keep DIR]"
    " [--skip KEY ...] [--write-lock PATH]"
)
# The parsers for sources read from an HTML page rather than an XML file, by the registry's text_layout.
TEXT_LAYOUTS = {kings_printer.LAYOUT: kings_printer}
BROWSER_SENTENCE = kings_printer.BROWSER_SENTENCE
_PRINTED_DATE = r"[A-Z][a-z]+ \d{1,2}, \d{4}|\d{4}-\d{2}-\d{2}"
# The elements in a federal file's <Identification> that carry its own number: an Act's
# consolidated number ("I-3.3"), a regulation's instrument number ("C.R.C., c. 945").
_ID_TAGS = ("ConsolidatedNumber", "InstrumentNumber")


class _BadCommandLine(Exception):
    """The command line is not one the build reads (exit 2)."""


@dataclass
class Options:
    out: Path
    saved: dict[str, Path] = field(default_factory=dict)
    page_dates: dict[str, str] = field(default_factory=dict)
    keep: Path | None = None
    skip: list[str] = field(default_factory=list)
    write_lock: Path | None = None


def parse_args(argv: list[str]) -> Options:
    """``--opt VALUE`` or ``--opt=VALUE``; --saved, --page-date, --skip may repeat. Anything else is refused.

    A --skip key is checked against the registry by build(), which has read it.
    """
    out: Path | None = None
    saved: dict[str, Path] = {}
    page_dates: dict[str, str] = {}
    keep: Path | None = None
    skip: list[str] = []
    write_lock: Path | None = None
    args = list(argv)
    while args:
        arg = args.pop(0)
        name, eq, value = arg.partition("=")
        if name not in ("--out", "--saved", "--page-date", "--keep", "--skip", "--write-lock"):
            raise _BadCommandLine(f"not an option the build reads: {arg!r}")
        if not eq:
            if not args:
                raise _BadCommandLine(f"{name} needs a value")
            value = args.pop(0)
        if name == "--out":
            if out is not None:
                raise _BadCommandLine("--out is given once")
            out = Path(value)
        elif name == "--keep":
            keep = Path(value)
        elif name == "--write-lock":
            if write_lock is not None:
                raise _BadCommandLine("--write-lock is given once")
            write_lock = Path(value)
        elif name == "--skip":
            if not value:
                raise _BadCommandLine("--skip needs a source key")
            skip.append(value)
        else:
            key, sep, rest = value.partition("=")
            if not sep or not key or not rest:
                raise _BadCommandLine(f"{name} takes KEY=VALUE, got {value!r}")
            if name == "--saved":
                saved[key] = Path(rest)
            else:
                if not is_iso_date(rest):
                    raise _BadCommandLine(f"--page-date {key}: {rest!r} is not a date (YYYY-MM-DD)")
                page_dates[key] = rest
    if out is None:
        raise _BadCommandLine("--out PATH is required")
    stray = sorted(set(page_dates) - set(saved))
    if stray:
        # A page date typed by hand is only for a saved file; a live read always reads the page.
        raise _BadCommandLine(f"--page-date is only for a source given with --saved: {stray}")
    if write_lock is not None and (saved or skip):
        # The lock must describe what the weekly check reads: every source, from its own site.
        raise _BadCommandLine(
            "--write-lock is written from a build that reads every source from its site: not with --saved or --skip"
        )
    return Options(out, saved, page_dates, keep, skip, write_lock)


# --- the two dates -------------------------------------------------------------------------


def page_dates_in_html(body: bytes, selector: str) -> list[tuple[str, str]]:
    """Every "current to" line on a page: [(YYYY-MM-DD or "" when not a calendar date, as printed)].

    The date has to follow the selector straight away ("Act current to 2026-11-12"). A line
    such as "Act current to the latest consolidation. Last amended on 2026-11-30" holds no
    date of its own, and the next date along is some other date, so it is not counted.
    """
    return dates_in_text(html_to_text(body.decode("utf-8", errors="replace")), selector)


def dates_in_text(text: str, selector: str) -> list[tuple[str, str]]:
    """As ``page_dates_in_html``, on words already out of their HTML (Alberta's date block)."""
    if not selector:
        return []
    text = re.sub(r"\s+", " ", text)
    pattern = re.compile(re.escape(selector) + r" ?:? ?(" + _PRINTED_DATE + ")")
    found = []
    for match in pattern.finditer(text):
        iso = to_iso(match.group(1))
        found.append((iso if is_iso_date(iso) else "", match.group(1)))
    return found


def _distinct(found: list[tuple[str, str]]) -> list[str]:
    """The different dates a page printed, as printed ("2026-11-12" and "November 12, 2026" are one)."""
    seen: dict[str, str] = {}
    for iso, printed in found:
        seen.setdefault(iso or printed, printed)
    return sorted(seen.values())


def page_date_from_html(body: bytes, selector: str) -> tuple[str, str]:
    """(YYYY-MM-DD, the words as printed) from a page's "current to" line, or ("", printed).

    ("", "") when the page has no such line; ("", "A and B") when it prints two different ones,
    because then the page does not say which consolidation it is.
    """
    found = page_dates_in_html(body, selector)
    if not found:
        return "", ""
    dates = _distinct(found)
    if len(dates) > 1:
        return "", " and ".join(dates)
    return found[0]


def read_page_date(
    key: str, entry: dict, get: Callable[[str], bytes]
) -> tuple[str, str]:
    """(date, "") from the source's own page, or ("", why) when it cannot be read or holds none."""
    url = (entry.get("urls") or [""])[0]
    selector = entry.get("currency_selector") or ""
    if not url or not selector:
        return "", f"no page address or currency_selector registered for {key}"
    try:
        body = get(url)
    except (urllib.error.URLError, OSError, ValueError, http.client.HTTPException) as exc:
        # HTTPException: a page cut off mid-read (IncompleteRead) is neither a URLError nor an
        # OSError, and uncaught it would end the whole build instead of failing this source.
        return "", f"the page {url} could not be read ({type(exc).__name__} -- {exc})"
    dates = _distinct(page_dates_in_html(body, selector))
    if len(dates) > 1:
        return "", (
            f"the page {url} prints '{selector}' with {len(dates)} different dates ({', '.join(dates)}),"
            " so it does not say which consolidation it is"
        )
    iso, printed = page_date_from_html(body, selector)
    if not iso:
        shown = f" (it printed {printed!r})" if printed else ""
        return "", f"the page {url} shows no '{selector}' date{shown}"
    return iso, ""


def file_date(raw: bytes) -> str:
    """The date inside the file (``lims:current-date``, else ``pit-date``), read from its root
    element alone, the same way ``ingest_xml.parse_act`` reads it. "" when there is none."""
    try:
        for _event, element in ElementTree.iterparse(BytesIO(raw), events=("start",)):
            return (element.get(LIMS + "current-date") or element.get(LIMS + "pit-date") or "")[:10]
    except ElementTree.ParseError:
        return ""  # the ingest names the parse failure itself
    return ""


def file_identity(raw: bytes) -> str:
    """The number the file gives itself in its <Identification> ("I-3.3", "C.R.C., c. 945"), or "".

    Read before the law's body, and only from the Identification block, so a number quoted
    somewhere in the text is never taken for the file's own.
    """
    try:
        for event, element in ElementTree.iterparse(BytesIO(raw), events=("start", "end")):
            name = element.tag.rsplit("}", 1)[-1]
            if event == "start" and name == "Body":
                return ""  # past the Identification block without a number
            if event == "end" and name in _ID_TAGS:
                return " ".join("".join(element.itertext()).split())
            if event == "end" and name == "Identification":
                return ""
    except ElementTree.ParseError:
        return ""
    return ""


def check_entry(key: str, entry: dict) -> str:
    """Why a registered XML source cannot be built as registered, or "".

    Both fields are read before anything is fetched: an entry with no ``xml_url`` would fall back
    to the GitHub copy without a word, and one with no ``xml_id`` leaves no way to tell that the
    file read is the law the key names.
    """
    if not entry.get("xml_url"):
        return (
            "no xml_url registered for it: the build reads the Department's own site first, and the"
            " GitHub copy only when that read fails"
        )
    if not entry.get("xml_id"):
        return "no xml_id registered for it: the build cannot tell that the file it reads is this law"
    return ""


# --- one source ----------------------------------------------------------------------------


@dataclass
class SourceResult:
    key: str
    reasons: list[str] = field(default_factory=list)
    page_date: str = ""
    page_how: str = ""
    file_date: str = ""
    sections: int = 0
    pieces: int = 0
    origin: str = ""
    detail: str = ""  # the ingest's own line: counts, NOT CUT and UNHANDLED notes
    # False for a source the registry says is not cut into pieces (pieces_required: false).
    pieces_required: bool = True
    # True for a source read from one HTML page: no file of its own, so no file date.
    from_page: bool = False
    # What the lock records (build.py --write-lock): where the date was read, and the file read.
    page_address: str = ""
    file_address: str = ""
    file_raw: bytes | None = field(default=None, repr=False)

    @property
    def ok(self) -> bool:
        return not self.reasons


def _reason(key: str, line: str) -> str:
    """A line from ingest_xml without its leading "key: ", so the reason is not named twice."""
    return line[len(key) + 2 :] if line.startswith(f"{key}: ") else line


def _read_file(key: str, entry: dict, saved: Path | None, get) -> Fetched:
    """The law's XML: a saved copy when one was given, else the official read."""
    if saved is None:
        return fetch_official(key, entry, get)
    try:
        raw = saved.read_bytes()
    except OSError as exc:
        return Fetched(None, None, f"the saved file {saved.name} could not be read ({exc.strerror})")
    # Only the file's name goes into the store: a folder on someone's computer is not provenance.
    origin = Origin(f"saved:{saved.name}", NOTE_SAVED.format(name=saved.name), f"saved file {saved.name}")
    return Fetched(raw, origin)


def build_source(
    corpus: CorpusContract,
    key: str,
    entry: dict,
    opts: Options,
    get: Callable[[str], bytes],
) -> SourceResult:
    """Read one law's page date and file and store it. Never raises for a bad source."""
    result = SourceResult(key)
    wrong_entry = check_entry(key, entry)
    if wrong_entry:
        result.reasons.append(wrong_entry)
        return result
    saved = opts.saved.get(key)
    if saved is not None and key in opts.page_dates:
        page, result.page_how = opts.page_dates[key], "given on the command line"
        fetched = _read_file(key, entry, saved, get)
    elif saved is not None:
        page, why = read_page_date(key, entry, get)
        if not page:
            result.reasons.append(why)
            return result
        result.page_how = "read from the page once (the file is a saved copy)"
        fetched = _read_file(key, entry, saved, get)
    else:
        # Before and after the file: a site that moves its consolidation while the file is being
        # read would otherwise pair one consolidation's page with another's file.
        before, why = read_page_date(key, entry, get)
        if not before:
            result.reasons.append(why)
            return result
        fetched = _read_file(key, entry, None, get)
        if fetched.raw is None:
            result.reasons.append(_reason(key, fetched.why))
            return result
        after, why = read_page_date(key, entry, get)
        if not after:
            result.reasons.append(f"after the file was read, {why}")
            return result
        if before != after:
            result.reasons.append(
                f"the page's date changed while the file was read (before {before}, after {after});"
                " build again"
            )
            return result
        page, result.page_how = before, "read from the page before and after the file"
    if fetched.raw is None:
        result.reasons.append(_reason(key, fetched.why))
        return result
    result.page_date = page
    result.origin = f"{fetched.origin.label} ({fetched.origin.url})"
    result.page_address = (entry.get("urls") or [""])[0]
    result.file_address = fetched.origin.url
    if opts.write_lock is not None:  # kept only for the lock: the ITA's file is 14 MB
        result.file_raw = fetched.raw
    # The file must be the law its key names: a saved copy of another Act, or a site answering
    # with the wrong file, would otherwise be stored and cited under this law's name.
    own = " ".join(str(entry["xml_id"]).split())
    named = file_identity(fetched.raw)
    if named != own:
        says = f"its Identification names {named}" if named else "its Identification names no number"
        result.reasons.append(
            f"the file is not {entry.get('name', key)}: {says}, and the registry's xml_id is {own}"
        )
        return result
    result.file_date = file_date(fetched.raw)
    if is_iso_date(result.file_date) and result.file_date > page:
        result.reasons.append(
            f"the file says current to {result.file_date}, later than its page's {page}:"
            " the page and the file are not the same consolidation"
        )
        return result
    if opts.keep is not None:
        target = opts.keep / f"{key}.xml"
        try:
            opts.keep.mkdir(parents=True, exist_ok=True)
            with open(target, "xb") as handle:  # never over a file already there
                handle.write(fetched.raw)
        except OSError as exc:
            result.reasons.append(f"--keep: {target} could not be written ({exc.strerror})")
            return result
    ok, line = ingest_checked(corpus, key, entry, fetched.raw, origin=fetched.origin, page_date=page)
    result.detail = line
    if not ok:
        result.reasons.append(_reason(key, line))
    return result


def check_stored(corpus: CorpusContract, result: SourceResult) -> None:
    """What the finished store must hold for this source, read back from the store itself.

    Not trusted from the ingest's own report: a source the loop skipped or half-stored is found
    here by what the store lacks.
    """
    doc = corpus.latest_document(result.key)
    if doc is None:
        result.reasons.append("no dated document for it is in the store")
        return
    result.sections, result.pieces = corpus.count_rows(doc["id"])
    if not doc["page_date"]:
        result.reasons.append("its document carries no page date")
    elif result.page_date and doc["page_date"] != result.page_date:
        result.reasons.append(
            f"its document carries page date {doc['page_date']}, not the {result.page_date} read"
        )
    if not result.sections:
        result.reasons.append("its document has no section rows")
    if not result.pieces and result.pieces_required:
        result.reasons.append("its document has no pieces")


def _describe(result: SourceResult) -> str:
    if result.from_page:
        return (
            f"{result.key}: page date {result.page_date or '-'} ({result.page_how or 'not read'}),"
            f" no file date (the date and the words are one page), {result.sections:,} sections,"
            " no pieces (not cut for this source), page from"
            f" {result.origin or '-'}"
        )
    return (
        f"{result.key}: page date {result.page_date or '-'} ({result.page_how or 'not read'}),"
        f" file date {result.file_date or '-'}, {result.sections:,} sections, {result.pieces:,} pieces,"
        f" file from {result.origin or '-'}"
    )


# --- a source read from one HTML page (Alberta's Act) -------------------------------------------


def is_text_source(entry: dict) -> bool:
    """Read from an HTML page by a parser named in the registry, not from an XML file."""
    return bool(entry.get("text_layout")) and not (entry.get("xml_url") or entry.get("xml_path"))


def check_text_entry(key: str, entry: dict) -> str:
    """Why a registered page source cannot be built as registered, or "". Read before any fetch."""
    layout = entry.get("text_layout")
    if layout not in TEXT_LAYOUTS:
        return f"its text_layout {layout!r} is not one this build has a parser for ({sorted(TEXT_LAYOUTS)})"
    if entry.get("page_date_from") != "text_url":
        return (
            "its page_date_from must be text_url: the date is read from the same page as the Act's words"
            f" (registered: {entry.get('page_date_from')!r})"
        )
    if not entry.get("text_url"):
        return "no text_url registered for it: there is no page to read the Act from"
    if not entry.get("currency_selector"):
        return "no currency_selector registered for it: the page's date cannot be found"
    return ""


def fetch_page(url: str, get: Callable[[str], bytes]) -> tuple[bytes | None, str]:
    """(the page's bytes, "") or (None, why). One read, never repeated.

    Each refusal is named on its own, because each asks for something different of a person: a 403
    is the site refusing this reader, a 429 the site asking for fewer reads, a page cut short a bad
    connection. Every reason ends with the sentence that a person can open the page in DotAmi's own
    browser. Nothing here retries, waits, or changes the request to get past a block.
    """
    try:
        return get(url), ""
    except urllib.error.HTTPError as exc:  # before URLError, which it is a kind of
        if exc.code == 403:
            why = "the site refused the read (HTTP 403)"
        elif exc.code == 429:
            why = "the site asked for fewer reads (HTTP 429, too many requests)"
        else:
            why = f"the site answered HTTP {exc.code}"
    except http.client.IncompleteRead:
        why = "the page was cut short while it was read"
    except http.client.HTTPException as exc:
        why = f"the read broke off ({type(exc).__name__})"
    except (urllib.error.URLError, OSError) as exc:
        why = f"the site could not be reached ({type(exc).__name__} -- {getattr(exc, 'reason', exc)})"
    except ValueError as exc:
        why = f"the page could not be read ({exc})"
    return None, f"{url}: {why}. {BROWSER_SENTENCE}"


# The provenance notes for a page source. Each says what this run did, and nothing it did not measure.
NOTE_PAGE_SITE = (
    "{operator}'s HTML page, read once from the registry's text_url ({host}); its date read from the same"
    " bytes as its words; not an official version"
)
NOTE_PAGE_SAVED = (
    "{operator}'s HTML page, from a saved copy ({name}) given to the build; where that copy was read is not"
    " recorded; its date read from the same bytes as its words; not an official version"
)


def store_text_source(
    corpus: CorpusContract, key: str, entry: dict, page, origin: Origin, page_date: str, printed: str
) -> tuple[bool, str]:
    """Store the page's Act and its section rows in one transaction: (True, line) or (False, why).

    The document and its sections land together or not at all, so a refused batch of sections
    never leaves a dated document with none (the look-up would refuse it whole, but the store
    would still hold it).
    """
    provenance = Provenance(
        source=key,
        recorded_by="build.py (kings_printer)",
        source_ref=origin.url,
        source_captured_at=printed,
        confidence="verified",
        note=origin.note,
    )
    try:
        with corpus.transaction():
            receipt = corpus.record_document(
                key,
                origin.url,
                page.text,
                snapshot=Snapshot(
                    currency_raw=printed, currency_iso=page_date, source_format="html", page_date=page_date
                ),
                provenance=provenance,
            )
            stored = corpus.record_provisions(receipt.row_id, page.provisions, provenance=provenance)
    except RefusalError as exc:
        return False, f"REFUSED -- {exc}"
    extra = page.not_in_toc
    listed = f"{len(page.toc_labels)} listed in its table of contents" + (
        f", {len(extra)} found that it does not list: {', '.join(extra[:8])}" if extra else ""
    )
    return True, (
        f"{key}: stored doc={receipt.row_id}, {len(page.text):,} chars, {len(page.provisions)} sections"
        f" ({listed}; {page.repealed} repealed), +{stored} provision rows"
    )


def build_text_source(
    corpus: CorpusContract,
    key: str,
    entry: dict,
    opts: Options,
    get: Callable[[str], bytes],
) -> SourceResult:
    """Read one page source (Alberta's Act) once, take its date and words from those bytes, store it."""
    result = SourceResult(key, pieces_required=entry.get("pieces_required") is not False, from_page=True)
    wrong = check_text_entry(key, entry)
    if wrong:
        result.reasons.append(wrong)
        return result
    url = entry["text_url"]
    operator = entry.get("operator") or key
    saved = opts.saved.get(key)
    if saved is None:
        raw, why = fetch_page(url, get)
        if raw is None:
            result.reasons.append(why)
            return result
        host = urllib.parse.urlsplit(url).netloc
        origin = Origin(url, NOTE_PAGE_SITE.format(operator=operator, host=host), host)
        how = "read from the page, in the same read as the Act's words"
    else:
        try:
            raw = saved.read_bytes()
        except OSError as exc:
            result.reasons.append(f"the saved page {saved.name} could not be read ({exc.strerror})")
            return result
        origin = Origin(
            f"saved:{saved.name}", NOTE_PAGE_SAVED.format(operator=operator, name=saved.name),
            f"saved page {saved.name}",
        )
        how = "read from the saved page itself"
    result.origin = f"{origin.label} ({origin.url})"
    result.page_address = result.file_address = origin.url
    if opts.write_lock is not None:
        result.file_raw = raw
    parser = TEXT_LAYOUTS[entry["text_layout"]]
    try:
        page = parser.read_page(raw)
    except parser.PageRefused as exc:
        # A live read that is not the Act (a challenge page, an error page) is a block like any other.
        result.reasons.append(f"{exc}." + ("" if saved is not None else f" {BROWSER_SENTENCE}"))
        return result
    selector = entry["currency_selector"]
    found = dates_in_text(page.date_text, selector)
    dates = _distinct(found)
    if len(dates) != 1 or not found[0][0]:
        shown = f" (it printed {page.date_text[:60]!r})" if page.date_text else ""
        result.reasons.append(f"the page's currentToDate block shows no single '{selector}' date{shown}")
        return result
    iso, printed = found[0]
    given = opts.page_dates.get(key)
    if given is not None and given != iso:
        result.reasons.append(
            f"--page-date gave {given}, but the saved page itself says {selector} {printed} ({iso}):"
            " the page's own date is the one a citation carries"
        )
        return result
    result.page_date = iso
    result.page_how = how + (", and the same as --page-date" if given else "")
    if opts.keep is not None:
        target = opts.keep / f"{key}.html"
        try:
            opts.keep.mkdir(parents=True, exist_ok=True)
            with open(target, "xb") as handle:  # never over a file already there
                handle.write(raw)
        except OSError as exc:
            result.reasons.append(f"--keep: {target} could not be written ({exc.strerror})")
            return result
    ok, line = store_text_source(corpus, key, entry, page, origin, iso, printed)
    result.detail = line
    if not ok:
        result.reasons.append(_reason(key, line))
    return result


# --- the whole store -----------------------------------------------------------------------


def xml_sources(registry: dict[str, dict]) -> list[str]:
    """The keys this build stores: registered, ingestible, and read from an XML file."""
    return [
        key
        for key, entry in registry.items()
        if entry.get("ingestible") is not False and (entry.get("xml_url") or entry.get("xml_path"))
    ]


def buildable_sources(registry: dict[str, dict]) -> list[str]:
    """The keys this build stores: registered, ingestible, and read from an XML file or, through a
    named text layout, from an HTML page."""
    return [
        key
        for key, entry in registry.items()
        if entry.get("ingestible") is not False
        and (entry.get("xml_url") or entry.get("xml_path") or entry.get("text_layout"))
    ]


def _left_out(registry: dict[str, dict], built: list[str], skipped: list[str]) -> list[str]:
    """One line for each registered source this build does not hold, and why."""
    lines = []
    for key, entry in registry.items():
        if key in built:
            continue
        if key in skipped:
            lines.append(
                f"SKIPPED {key} (by --skip): the store holds no document for it, so the look-up answers"
                " that no dated document is ingested"
            )
        elif entry.get("ingestible") is False:
            lines.append(f"{key}: not built -- registered as not ingestible")
        else:
            lines.append(
                f"{key}: NOT BUILT -- {entry.get('name', key)} names neither an XML file nor a text layout"
                " this build has a parser for"
            )
    return lines


def build(
    opts: Options,
    *,
    registry_path: Path = REGISTRY_PATH,
    get: Callable[[str], bytes] = http_get,
    say: Callable[[str], None] = print,
) -> int:
    """The whole build. 0 when ``opts.out`` holds a finished store, else 1."""
    out = opts.out
    partial = out.with_name(out.name + ".partial")
    failed = out.with_name(out.name + ".failed")
    if out.exists():
        say(f"REFUSED -- {out} already exists; the build only makes a new store")
        return 1
    if partial.exists():
        say(f"REFUSED -- {partial} is there: another build is running, or one stopped part way."
            " Remove it, then build again")
        return 1
    try:
        registry = load_registry(registry_path)
    except RefusalError as exc:
        say(f"REFUSED -- {exc}")
        return 1
    not_registered = sorted(set(opts.skip) - set(registry))
    if not_registered:
        # A typo ("--skip abc") would otherwise skip nothing and read the very site it meant to spare.
        say(f"REFUSED -- --skip names a source that is not registered: {not_registered}")
        return 2
    skipped = [key for key in registry if key in opts.skip]
    keys = [key for key in buildable_sources(registry) if key not in skipped]
    unknown = sorted(set(opts.saved) - set(keys))
    if unknown:
        say(f"REFUSED -- --saved names sources this build does not read: {unknown}")
        return 1

    results: list[SourceResult] = []
    stopped = ""
    try:
        create(partial)
        with CorpusContract(partial, registry_path) as corpus:
            for key in keys:
                entry = registry[key]
                builder = build_text_source if is_text_source(entry) else build_source
                try:
                    results.append(builder(corpus, key, entry, opts, get))
                except Exception as exc:  # noqa: BLE001 -- one source's crash is that source's failure
                    # Named on its own line; the other sources still run and are still reported.
                    crashed = SourceResult(key, pieces_required=entry.get("pieces_required") is not False,
                                           from_page=is_text_source(entry))
                    crashed.reasons.append(f"its build stopped: {type(exc).__name__} -- {exc}")
                    results.append(crashed)
            for result in results:
                check_stored(corpus, result)
            if opts.write_lock is not None:
                for result in results:
                    check_lockable(registry[result.key], result)
    except KeyboardInterrupt:
        # Ctrl-C is a failed build too: named, set aside, so the next build is not blocked.
        stopped = "the build was interrupted (Ctrl-C) before it finished"
    except Exception as exc:  # a crash is a failed build, named, and never a store at `out`
        stopped = f"the build stopped: {type(exc).__name__} -- {exc}"

    for result in results:
        say(_describe(result))
        if result.detail and result.ok:
            say(f"    {result.detail}")
    for line in _left_out(registry, keys, skipped):
        say(line)

    bad = [r for r in results if not r.ok]
    if not keys:
        stopped = stopped or "the registry names no source to build"
    if bad or stopped:
        # The sources that passed are named apart, so a failure of one (Alberta's site) never hides
        # that the others were read, stored and checked in this run.
        passed = [r.key for r in results if r.ok]
        say(
            f"FAILED -- {len(bad)} of {len(keys)} sources (failed: {', '.join(r.key for r in bad) or 'none'};"
            f" stored and checked: {', '.join(passed) or 'none'})" + (f"; {stopped}" if stopped else "")
        )
        for result in bad:
            for reason in result.reasons:
                say(f"  {result.key}: {reason}")
        _set_aside(partial, failed, out, say)
        return 1
    try:
        # `out` was checked at the start. os.rename, not replace: on Windows a file someone put
        # at `out` meanwhile makes this fail rather than vanish (Linux would replace it).
        os.rename(partial, out)
    except OSError as exc:
        say(f"FAILED -- the finished store could not be moved to {out} ({exc.strerror or exc})")
        _set_aside(partial, failed, out, say)
        return 1
    left = f"; left out by --skip: {', '.join(skipped)}" if skipped else ""
    say(f"BUILT {out}: {len(keys)} sources, each dated from its own page{left}")
    if opts.write_lock is not None:
        try:
            lock_file.write(opts.write_lock, lock_entries(results, registry))
        except OSError as exc:
            say(f"FAILED -- the store is built at {out}, but the lock could not be written to {opts.write_lock}"
                f" ({exc.strerror or exc}); the old lock, if any, is as it was")
            return 1
        say(f"LOCK written to {opts.write_lock}: {len(results)} sources, from the bytes this build read")
    return 0


# --- the lock (ticket C3) ---------------------------------------------------------------------


def official_address(entry: dict) -> str:
    """The address the weekly check reads for a source's file: the XML on the site, or the page."""
    if is_text_source(entry):
        return entry.get("text_url") or ""
    return entry.get("xml_url") or ""


def check_lockable(entry: dict, result: SourceResult) -> None:
    """A source the lock can describe: read from its official address, with its bytes in hand."""
    if not result.ok:
        return
    want = official_address(entry)
    if result.file_raw is None or not want:
        result.reasons.append("--write-lock: the build holds no file read from its official address for it")
    elif result.file_address != want:
        result.reasons.append(
            f"--write-lock: its file was read from {result.file_address}, not from {want}, the address the weekly"
            " check reads; the lock would describe another file. Build again when the site answers"
        )


def lock_entries(results: list[SourceResult], registry: dict[str, dict]) -> dict[str, dict]:
    """The lock's entry for each source built, from the bytes read and the response that carried them."""
    entries = {}
    for result in results:
        validators = ingest_xml.RESPONSE_VALIDATORS.get(result.file_address)
        entries[result.key] = {
            "name": registry[result.key].get("name", result.key),
            "page": {"address": result.page_address, "date": result.page_date},
            "file": lock_file.file_entry(result.file_address, result.file_raw or b"", validators),
        }
    return entries


def _set_aside(partial: Path, failed: Path, out: Path, say: Callable[[str], None]) -> None:
    """Move a store that failed to ``failed``; when that cannot be done, remove it instead.

    Either way nothing is left at ``partial``, which would make the next build refuse as if
    another one were running. Only when the store can be neither moved nor removed (a program
    holding it open) is it left there, and the line says so.
    """
    if not partial.exists():
        return
    try:
        os.replace(partial, failed)
    except OSError as exc:
        why = exc.strerror or type(exc).__name__  # .failed read-only, held open, or a folder
    else:
        say(f"the store that failed is at {failed}, never at {out}")
        return
    try:
        partial.unlink()
    except OSError as exc:
        say(f"the store that failed could not be put at {failed} ({why}) nor removed ({exc.strerror});"
            f" it is at {partial}: remove it before building again")
        return
    say(f"the store that failed could not be put at {failed} ({why}), so it was removed; nothing is at {out}")


def main(argv: list[str]) -> int:
    try:
        opts = parse_args(argv)
    except _BadCommandLine as exc:
        print(f"{exc}\n{USAGE}", file=sys.stderr)
        return 2
    # A page's title or an Act's words may hold characters a Windows console cannot print.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(errors="backslashreplace")
    return build(opts)


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
