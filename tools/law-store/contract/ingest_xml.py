r"""Ingest a federal Act from the XML Justice Canada publishes (not an official version).

Run: ``python tools/law-store/contract/ingest_xml.py ita``
     ``python ... --all``            every registered source with an ``xml_path``
     ``python ... ita --dry-run``

``contract/build.py`` is the one command that builds a whole store; it calls this module for
each federal law and adds the date the law's own page prints. Run alone, this stores a law
with no page date. Either way it exits 1 when any law named was not stored: the file could
not be read, did not parse, held 0 sections, or its batch was refused.

SOURCE (the registry's ``xml_url``, since 2026-12): the XML on the Department of Justice's own
site, ``laws-lois.justice.gc.ca/eng/XML/...``. When that read fails, the copy the Department
publishes on GitHub (``github.com/justicecanada/laws-lois-xml``, ``xml_path``) is read instead,
and the provenance row says which of the two was read. The GitHub copy can lag the site by
months (seen 2026-11-23), so it is the fallback and never the first choice. Why the GitHub
copy was trusted at all (checked 2026-08-19): the Open Government Portal links to it as the
dataset's own resource, and its LICENSE.md is the Open Government Licence - Canada. On that
date s.85(1) of the Income Tax Act from it matched the text then stored from the site; that
one match is not re-measured on each run, so no run claims it.

WHY XML RATHER THAN THE HTML WE SCRAPED FIRST: the XML carries per-SECTION
``lims:lastAmendedDate`` and ``lims:inforce-start-date``, plus explicit ``<Repealed>``.
Without them an amendment anywhere in a 7.6 MB Act marks EVERY quote from it stale, which
is a permanent false alarm; with them only the sections that actually moved flip. Repealed
provisions are the dangerous case -- currently invisible, and they read as good law.

The text stored is the FLATTENED text, so every existing gate (verbatim matching,
truncation, anchoring) keeps working unchanged. The XML gives structure and dates; it does
not change what a quote is.

The same walk also hands the Act's own elements to ``pieces.build_pieces``, so each
subsection, paragraph, definition and so on becomes a row of its own. The pieces are built
from the SAME section elements that become section rows (never found a second time), and
the document, its section rows and its pieces are written in one transaction: a refused
batch of pieces leaves no document behind.
"""

from __future__ import annotations

import http.client
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from xml.etree import ElementTree

sys.path.insert(0, str(Path(__file__).resolve().parent))

from corpus_contract import (
    CorpusContract,
    Provenance,
    RefusalError,
    Snapshot,
    load_registry,
)
from pieces import SectionSource, build_pieces, uncovered_sections

RAW_BASE = "https://raw.githubusercontent.com/justicecanada/laws-lois-xml/main/"
# Larger than the Income Tax Act's file (14 MB) with room to grow; a body past this is refused.
MAX_BYTES = 64_000_000
# No contact address and no link in the request: the reader names itself, nothing more (2026-12,
# ticket C2; selftest fails if an "@", "http" or "+" comes back into any header).
USER_AGENT = "dotami-law-store/0.1"
TIMEOUT = 300
LIMS = "{http://justice.gc.ca/lims}"

# The real Acts nest about eight units deep. A file nested hundreds deep is damaged or made to
# break the walk; it is refused whole, by name, rather than ending the run with a traceback.
REFUSED_TOO_DEEP = "REFUSED -- the file nests its elements too deeply to be read; nothing was stored"

_ISO_DATE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")


def is_iso_date(value: str) -> bool:
    """True only for YYYY-MM-DD naming a day the calendar has (no 2026-13-45, no 2026-02-30)."""
    if not _ISO_DATE.fullmatch(value):
        return False
    try:
        date.fromisoformat(value)
    except ValueError:
        return False
    return True


@dataclass
class Parsed:
    text: str
    provisions: list[tuple]  # (label, heading, start, end, ordinal, inforce, amended, repealed)
    currency: str
    # The elements the pieces are cut from: body sections and Schedule II classes, in the
    # order of `provisions`. (Other schedule rows are indexed but their insides are not cut.)
    sections: list[SectionSource] = field(default_factory=list)


def _flatten(element: ElementTree.Element) -> str:
    """All text under an element, in document order, whitespace collapsed."""
    return re.sub(r"\s+", " ", "".join(element.itertext())).strip()


def parse_act(xml_bytes: bytes) -> Parsed:
    """Flatten an Act to text and index its BODY sections with their own dates.

    Two traps found on the real CBCA XML, 2026-08-19:

    * **Schedules renumber from 1.** A `<Section>` under `Schedule/BillPiece` is a schedule
      ITEM, not a section of the Act, and CBCA schedule item 1 is a list of Criminal Code
      offences. Indexing it alongside body section 1 ("Short title") would let a citation to
      "CBCA s.1" resolve to criminal offences. Only `Body` sections are indexed; schedules
      are deliberately out of scope until they are modelled properly.
    * **`pit-date` is not the currency date.** The root carries `lims:current-date`
      (what the consolidation is current TO) alongside `lims:pit-date` and
      `lims:lastAmendedDate` (when it last CHANGED). Those are different questions and the
      first is the one a citation needs.

    The flattened text and the offsets come from the SAME walk, so `char_start`/`char_end`
    index exactly the string that gets stored. Two passes is how they drift apart.
    """
    root = ElementTree.fromstring(xml_bytes)
    currency = (root.get(LIMS + "current-date") or root.get(LIMS + "pit-date") or "")[:10]

    body = root.find("Body")
    if body is None:
        return Parsed("", [], currency)

    # A Section inside another Section is a section QUOTED by an amending provision, not a
    # section of the Act (see _nested_sections).
    nested = _nested_sections(root)
    stream = _Stream()
    for section in body.iter("Section"):
        label_node = section.find("Label")
        label = (label_node.text or "").strip() if label_node is not None else ""
        if not label:
            continue
        heading_node = section.find("MarginalNote")
        heading = _flatten(heading_node) if heading_node is not None else ""
        stream.add(label, heading, section, indexed=section not in nested, pieces=True)

    # Schedules, in their OWN label namespace (S2.5.2g, 2026-09-13). The CBCA trap above
    # was a schedule item labelled "1" colliding with body s.1; "Sch. II Class 50" cannot
    # collide with anything in a Body. Needed because the Income Tax Regulations keep the
    # CCA classes in Schedule II as Heading+Provision pairs, not Sections.
    for schedule in root.findall("Schedule"):
        _walk_schedule(schedule, stream, nested)
    return Parsed("".join(stream.parts), stream.provisions, currency, stream.sources)


@dataclass
class _Stream:
    """The single walk that produces BOTH the flattened text and the offsets into it.

    Keeping the buffer, the cursor and the ordinal together is what guarantees
    ``char_start``/``char_end`` index exactly the string that gets stored (see parse_act).
    """

    parts: list[str] = field(default_factory=list)
    provisions: list[tuple] = field(default_factory=list)
    sources: list[SectionSource] = field(default_factory=list)
    cursor: int = 0
    ordinal: int = 0

    def add(
        self,
        label: str,
        heading: str,
        node: ElementTree.Element,
        *,
        indexed: bool = True,
        pieces: bool = False,
        heading_node: ElementTree.Element | None = None,
    ) -> None:
        """Flatten one node into the text stream and index it under ``label``.

        ``indexed=False`` still appends the block (so the stored text, its hash and every
        other offset stay as they were) but records no provision row for it.
        ``pieces=True`` also remembers the element, for ``pieces.build_pieces``; a Schedule II
        class passes the Heading that names it too.
        """
        text = _flatten(node)
        if not text:
            return
        block = text + chr(10) * 2
        start = self.cursor
        self.parts.append(block)
        if not indexed:
            # The ordinal counts blocks in the text, so no other row's ordinal moves either.
            self.cursor += len(block)
            self.ordinal += 1
            return
        repealed = _is_repealed(node)
        self.provisions.append(
            (
                label,
                heading,
                start,
                start + len(text),
                self.ordinal,
                node.get(LIMS + "inforce-start-date", ""),
                node.get(LIMS + "lastAmendedDate", ""),
                repealed,
            )
        )
        if pieces:
            # The section's own piece copies the row's repeal flag: one rule, read once.
            self.sources.append(SectionSource(label, node, repealed, self.ordinal, heading_node))
        self.cursor += len(block)
        self.ordinal += 1


def _nested_sections(root: ElementTree.Element) -> set[ElementTree.Element]:
    """Every Section that sits inside another Section.

    The official files quote whole sections inside amending provisions (a Section under a
    ReadAsText element, itself under a Subsection or Paragraph of the section that amends).
    Those are words the Act SAYS, not sections it HAS. Indexing them put a section with a
    stray quote mark for a label in the Income Tax Act and a second 2606 in the Regulations.
    ElementTree has no parent pointer, so collect them from the top down instead.
    """
    nested: set[ElementTree.Element] = set()
    for outer in root.iter("Section"):
        nested.update(inner for inner in outer.iter("Section") if inner is not outer)
    return nested


_CLASS_HEADING = re.compile(r"^\s*(CLASS\s+\d+(?:\.\d+)?)", re.IGNORECASE)


def _walk_schedule(
    schedule: ElementTree.Element, stream: _Stream, nested: set[ElementTree.Element]
) -> None:
    """Index a Schedule's items under a "Sch. <label>" prefix.

    Two shapes seen in the real XML (2026-09-13, Income Tax Regulations C.R.C., c. 945):
      * ``Schedule/Section`` (Schedules I, III–VI) → label "Sch. III s.1".
      * ``Schedule/Heading + Provision`` pairs (Schedule II, the CCA classes) → label
        "Sch. II Class 50"; the heading text ("CLASS 8(20 per cent)") is kept as the
        heading so the rate stays visible as TEXT, never stored as a fact.
    Anything else in a schedule (forms, tables) is left unindexed — a known gap, not a
    silent merge.
    """
    # The schedule's own label lives under <ScheduleFormHeading>, not as a direct child.
    label_node = schedule.find("ScheduleFormHeading/Label")
    raw = (label_node.text or "").strip() if label_node is not None else ""
    if not raw:
        return
    prefix = "Sch. " + re.sub(r"^SCHEDULE\s+", "", raw, flags=re.IGNORECASE)

    for section in schedule.iter("Section"):
        lab = section.find("Label")
        label = (lab.text or "").strip() if lab is not None else ""
        if not label:
            continue
        note = section.find("MarginalNote")
        heading = _flatten(note) if note is not None else ""
        stream.add(f"{prefix} s.{label}", heading, section, indexed=section not in nested)

    children = list(schedule)
    for i, node in enumerate(children):
        if node.tag != "Heading":
            continue
        heading = _flatten(node)
        m = _CLASS_HEADING.match(heading)
        nxt = children[i + 1] if i + 1 < len(children) else None
        if m is None or nxt is None or nxt.tag != "Provision":
            continue
        stream.add(f"{prefix} {m.group(1).title()}", heading, nxt, pieces=True, heading_node=node)


# The only children a section may have and still be a bare repeal notice. Anything else (a
# Subsection, Paragraph, Definition, a nested Provision...) is content that is still there.
_NOTICE_SHELL = {"Label", "MarginalNote", "Text", "HistoricalNote"}


def _live_text(element: ElementTree.Element) -> str:
    """The text under an element with everything inside a <Repealed> mark left out."""
    parts = [element.text or ""]
    for child in element:
        if child.tag != "Repealed":
            parts.append(_live_text(child))
        parts.append(child.tail or "")
    return "".join(parts)


def _is_repealed(section: ElementTree.Element) -> int:
    """1 only when the WHOLE section is a repeal notice, not when part of it is repealed.

    A genuinely repealed section keeps nothing but the notice -- e.g. Income Tax Act s.15.1
    is exactly ``<Section><Label>15.1</Label><Text><Repealed>[Repealed, 2023, c. 26,
    s. 7]</Repealed></Text></Section>``, sometimes with a MarginalNote and a HistoricalNote.
    So both must hold:
      (a) its element children are all among Label, MarginalNote, Text, HistoricalNote --
          one Subsection, Paragraph or Definition and the section still has content;
      (b) it has a Text, and every word of every Text lies inside a <Repealed> mark.
          Whitespace is ignored, because the notice can be broken over lines.

    Rules tried before, each wrong in its own way (the first two are the 2026-08 findings):
      * `.//Repealed` (any descendant) marked s.85 -- live law -- as repealed, because its
        subsections each carry their own repeal marker. It inflated the ITA to 212.
      * direct-child `<Repealed>` only found ZERO, because the notice sits under `<Text>`.
      * "no Subsection child, and a mark anywhere inside" (the rule until 2026-11) still
        flagged live sections whose parts are Paragraphs or Definitions, or whose Text mixes
        a mark with live words: on the official files, 7 of the Income Tax Act's 57 flagged
        sections and 10 of the Regulations' 77, and the quote gate refused them all.

    Subsection-level repeal is real and worth capturing later at subsection granularity.
    It is a different fact from "this section is gone".
    """
    if any(child.tag not in _NOTICE_SHELL for child in section):
        return 0
    texts = section.findall("Text")
    if not texts:
        return 0
    for text in texts:
        whole = re.sub(r"\s+", "", "".join(text.itertext()))
        live = re.sub(r"\s+", "", _live_text(text))
        if not whole or live:  # empty, or some words sit outside every <Repealed> mark
            return 0
    return 1


def drop_duplicate_labels(provisions: list[tuple]) -> tuple[list[tuple], list[str]]:
    """Keep the FIRST occurrence of each label; report the rest.

    An Act can legitimately repeat a section number across Parts or schedules. The unique
    index would refuse the whole batch, so duplicates are dropped and NAMED rather than
    silently merged -- a dropped section is a known gap, a merged one is a wrong answer.
    """
    seen: set[str] = set()
    kept: list[tuple] = []
    dropped: list[str] = []
    for row in provisions:
        if row[0] in seen:
            dropped.append(row[0])
            continue
        seen.add(row[0])
        kept.append(row)
    return kept, dropped


@dataclass(frozen=True)
class Origin:
    """Where one file's bytes were read: the address, and a note for its provenance row."""

    url: str
    note: str
    label: str = ""  # a short name for the build's output, e.g. "laws-lois.justice.gc.ca"


# The notes the provenance rows carry. Each says only what this run did: neither claims the
# bytes match another copy, because no run measures that.
NOTE_SITE = (
    "Justice Canada's XML, read from the Department's own site ({host}, the registry's xml_url);"
    " not an official version"
)
NOTE_GITHUB = (
    "Justice Canada's XML, read from its GitHub copy (github.com/justicecanada/laws-lois-xml)"
    " because the Department's own site could not be read ({why}); the GitHub copy can lag"
    " the site; not an official version"
)
NOTE_GITHUB_ONLY = (
    "Justice Canada's XML, read from its GitHub copy (github.com/justicecanada/laws-lois-xml);"
    " no site address is registered for it; not an official version"
)
NOTE_SAVED = (
    "Justice Canada's XML, read from a saved copy ({name}) given to the build; where that copy"
    " was downloaded is not recorded; not an official version"
)
NOTE_UNSAID = "Justice Canada's XML; the caller did not say where it was read; not an official version"


def http_open(url: str, method: str = "GET", timeout: int = TIMEOUT):
    """Open one request (GET or HEAD); the caller reads and closes the response.

    The one place the law-store tools ask the network for anything: the build through ``http_get``,
    the weekly freshness check directly (a HEAD for a file's validators, a GET it may stop reading
    once a page's date is in). No contact address in the header.
    """
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT}, method=method)
    return urllib.request.urlopen(request, timeout=timeout)


def response_validators(response) -> dict:
    """The headers that say whether a file changed: ETag, Last-Modified, Content-Length (None when absent).

    Read from the response object; a stand-in without headers (a test's) gives all None.
    """
    headers = getattr(response, "headers", None)
    if headers is None:
        return {"etag": None, "last_modified": None, "content_length": None}
    length = headers.get("Content-Length")
    return {
        "etag": headers.get("ETag") or None,
        "last_modified": headers.get("Last-Modified") or None,
        "content_length": int(length) if length and str(length).strip().isdigit() else None,
    }


# The validators of the last GET of each address in this process, so build.py --write-lock can
# put them in the lock beside the sha256 of the very bytes it read (ticket C3).
RESPONSE_VALIDATORS: dict[str, dict] = {}


def http_get(url: str, timeout: int = TIMEOUT) -> bytes:
    """The whole body of one GET (refused past MAX_BYTES). Records its validators by address."""
    with http_open(url, timeout=timeout) as response:
        body = response.read(MAX_BYTES + 1)
        validators = response_validators(response)
    if len(body) > MAX_BYTES:
        raise ValueError(f"more than {MAX_BYTES:,} bytes")
    check_whole(body, validators)
    RESPONSE_VALIDATORS[url] = validators
    return body


def check_whole(body: bytes, validators: dict) -> None:
    """Raise IncompleteRead when the body's length is not the Content-Length the site declared.

    http.client's read(n) does not raise when a server closes the connection before the declared length:
    it hands back the bytes it got. Taken as whole, a cut-off file would hash differently and be called
    "the file changed", or be written into the lock. A chunked answer cut short already raises on its own.
    """
    declared = validators.get("content_length")
    if declared is not None and len(body) != declared:
        raise http.client.IncompleteRead(body, max(declared - len(body), 0))


def fetch_xml(xml_path: str) -> bytes:
    """The GitHub copy of one file (kept for callers that name the path)."""
    return http_get(RAW_BASE + xml_path)


@dataclass(frozen=True)
class Fetched:
    """One official file: its bytes and where they came from, or why there are none."""

    raw: bytes | None
    origin: Origin | None
    why: str = ""


def fetch_official(
    key: str, entry: dict, get: Callable[[str], bytes] = http_get
) -> Fetched:
    """The file from the Department's own site (``xml_url``), else its GitHub copy (``xml_path``).

    The build and piece_check both read through here, so they read the same file the same way.
    ``get`` is the network call, passed in so a test can answer with invented bytes.
    """
    xml_url = entry.get("xml_url") or ""
    xml_path = entry.get("xml_path") or ""
    if not xml_url and not xml_path:
        return Fetched(None, None, f"{key}: no xml_url or xml_path registered -- not an XML source")
    failures = []
    if xml_url:
        try:
            host = urllib.parse.urlsplit(xml_url).netloc
            return Fetched(get(xml_url), Origin(xml_url, NOTE_SITE.format(host=host), host))
        except (urllib.error.URLError, OSError, ValueError, http.client.HTTPException) as exc:
            failures.append(f"{xml_url}: {type(exc).__name__} -- {exc}")
    if xml_path:
        url = RAW_BASE + xml_path
        try:
            raw = get(url)
        except (urllib.error.URLError, OSError, ValueError, http.client.HTTPException) as exc:
            failures.append(f"{url}: {type(exc).__name__} -- {exc}")
        else:
            if not xml_url:  # a registry entry with no site address names only the GitHub copy
                return Fetched(raw, Origin(url, NOTE_GITHUB_ONLY, "GitHub copy"))
            why = failures[0].split(": ", 1)[1][:120]
            return Fetched(raw, Origin(url, NOTE_GITHUB.format(why=why), "GitHub copy (the site failed)"))
    return Fetched(None, None, f"{key}: UNREACHABLE -- " + "; ".join(failures))


def _parse(key: str, raw: bytes) -> tuple[Parsed | None, str]:
    """Everything that can fail before the store is touched. (Parsed, "") or (None, why).

    Pure parsing with no database in scope, so it can be reasoned about -- and tested --
    without a store at all.
    """
    try:
        parsed = parse_act(raw)
    except ElementTree.ParseError as exc:
        return None, f"{key}: XML PARSE FAILED -- {exc}"
    except RecursionError:
        return None, f"{key}: {REFUSED_TOO_DEEP}"
    if not parsed.provisions:
        return None, f"{key}: parsed 0 sections -- has the XML schema changed?"
    return parsed, ""


def ingest(
    corpus: CorpusContract,
    key: str,
    entry: dict,
    raw: bytes,
    *,
    dry_run: bool = False,
    origin: Origin | None = None,
    page_date: str = "",
) -> str:
    """Store one Act from its XML bytes: the document, its section rows and its pieces."""
    return ingest_checked(
        corpus, key, entry, raw, dry_run=dry_run, origin=origin, page_date=page_date
    )[1]


def ingest_checked(
    corpus: CorpusContract,
    key: str,
    entry: dict,
    raw: bytes,
    *,
    dry_run: bool = False,
    origin: Origin | None = None,
    page_date: str = "",
) -> tuple[bool, str]:
    """As ``ingest``, with whether it worked: (True, line) when stored (or, on a dry run, parsed),
    (False, line) for every refusal. The line is the same one ``ingest`` returns."""
    parsed, problem = _parse(key, raw)
    if parsed is None:
        return False, problem

    kept, dropped = drop_duplicate_labels(parsed.provisions)
    # Cut pieces only for the section rows that are kept: a dropped duplicate has no row to
    # hold them. The row's ordinal is unique in the text, so it names the row exactly.
    kept_ordinals = {row[4] for row in kept}
    sources = [src for src in parsed.sections if src.ordinal in kept_ordinals]
    try:
        built = build_pieces(sources)
        # The coverage rule, per section: a section whose pieces' words, in order, are not
        # its own words gets no pieces at all (its row stays). Pieces that read a section out
        # of order, or lose some of its words, would be worse than none.
        uncovered = set(uncovered_sections(sources, built.pieces))
    except RecursionError:
        return False, f"{key}: {REFUSED_TOO_DEEP}"
    pieces = [piece for piece in built.pieces if piece.section not in uncovered]
    dups = [d for d in built.dups if d[0] not in uncovered]
    not_cut = [src.label for src in sources if src.label in uncovered]
    dated = sum(1 for row in kept if row[6])
    repealed = sum(1 for row in kept if row[7])
    summary = (
        f"{len(kept)} sections ({dated} with amendment dates, {repealed} repealed)"
        f"{f', {len(dropped)} dup labels dropped: {dropped[:4]}' if dropped else ''}"
        f", {len(pieces)} pieces ({len(dups)} dup paths)"
        # An element the walk has no case for is kept as a piece and NAMED here, never lost.
        f"{f', UNHANDLED elements {dict(built.unhandled)}' if built.unhandled else ''}"
        # A section left uncut is NAMED too, so a file with a new shape is seen.
        f"{f', {len(not_cut)} sections NOT CUT (pieces do not add up): {not_cut[:6]}' if not_cut else ''}"
    )

    if dry_run:
        return True, (
            f"{key}: {len(parsed.text):,} chars, currency={parsed.currency or 'NONE'}, "
            f"{summary} [dry-run]"
        )
    if not parsed.currency:
        return False, f"{key}: REFUSED -- no currency date in the XML; nothing would be quotable"
    if not is_iso_date(parsed.currency):
        # The look-up serves the document with the latest date, compared as text, so a date
        # that is not a date ("zzz" sorts after every year) would push the real one aside.
        return False, (
            f"{key}: REFUSED -- the currency date in the XML, {parsed.currency[:40]!r}, is not a "
            f"calendar date (YYYY-MM-DD); nothing would be quotable"
        )

    if origin is None:
        address = entry.get("xml_url") or RAW_BASE + entry.get("xml_path", "")
        origin = Origin(address, NOTE_UNSAID)
    url = origin.url
    provenance = Provenance(
        source=key,
        recorded_by="ingest_xml",
        source_ref=url,
        source_captured_at=parsed.currency,
        confidence="verified",
        note=origin.note,
    )
    try:
        # One transaction for the document, its section rows and its pieces: if the pieces
        # are refused, the document goes with them, so the look-up never finds a dated
        # document that has sections and no pieces.
        with corpus.transaction():
            receipt = corpus.record_document(
                key,
                url,
                parsed.text,
                snapshot=Snapshot(
                    currency_raw=parsed.currency,
                    currency_iso=parsed.currency,
                    source_format="xml",
                    page_date=page_date,
                ),
                provenance=provenance,
            )
            if receipt.created:
                stored = corpus.record_provisions(receipt.row_id, kept, provenance=provenance)
                detail = f"+{stored} provision rows"
            else:
                # Same text, but the PARSER may have improved since it was last indexed --
                # provisions are derived, so re-derive them rather than leaving stale flags.
                result = corpus.reparse_provisions(receipt.row_id, kept, provenance=provenance)
                bits = [f"re-derived {result['updated']} provisions"]
                if result["inserted"]:
                    bits.append(f"{result['inserted']} new")
                if result["repeal_flag_changed"]:
                    bits.append(f"{result['repeal_flag_changed']} repeal flags CORRECTED")
                detail = ", ".join(bits)
            # Pieces already there are left alone (0 stored), so a re-run is not a refusal.
            # They are not re-derived the way provisions are: a store is rebuilt, not upgraded.
            pieces_stored = corpus.record_pieces(receipt.row_id, pieces, provenance=provenance)
            if pieces_stored:
                detail += f", +{pieces_stored} piece rows"
            else:
                detail += ", no pieces to store" if not pieces else ", pieces unchanged"
    except RefusalError as exc:
        return False, f"{key}: REFUSED -- {exc}"

    verb = "stored" if receipt.created else "unchanged"
    return True, f"{key}: {verb} doc={receipt.row_id}, {len(parsed.text):,} chars, {summary}, {detail}"


def run(
    corpus: CorpusContract,
    registry: dict[str, dict],
    keys: list[str],
    *,
    dry_run: bool = False,
    get: Callable[[str], bytes] = http_get,
) -> int:
    """Fetch and ingest each key, one line each. 1 when any was not stored, else 0.

    Until 2026-12 every outcome exited 0, so a CI step that fetched nothing, or a file of 0
    sections, went on as though the law were there.
    """
    failed = 0
    for key in keys:
        fetched = fetch_official(key, registry[key], get)
        if fetched.raw is None:
            print(fetched.why)
            failed += 1
            continue
        ok, line = ingest_checked(
            corpus, key, registry[key], fetched.raw, dry_run=dry_run, origin=fetched.origin
        )
        print(line)
        failed += 0 if ok else 1
    return 1 if failed else 0


def main() -> int:
    args = [a for a in sys.argv[1:] if a != "--dry-run"]
    dry_run = "--dry-run" in sys.argv
    registry = load_registry()
    if not args:
        print("usage: ingest_xml.py <source-key> [--dry-run] | --all [--dry-run]")
        return 1
    keys = (
        [k for k, v in registry.items() if v.get("xml_url") or v.get("xml_path")]
        if args[0] == "--all"
        else args
    )
    unknown = [k for k in keys if k not in registry]
    if unknown:
        print(f"not registered: {unknown} -- no entry, no ingestion", file=sys.stderr)
        return 1
    with CorpusContract() as corpus:
        return run(corpus, registry, keys, dry_run=dry_run)


if __name__ == "__main__":
    sys.exit(main())
