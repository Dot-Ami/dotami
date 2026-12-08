r"""Alberta's Act from the King's Printer's HTML page: its date, its words and its sections.

The page at the registry's ``text_url`` is one HTML file with two parts this module reads:

  * a ``<div class="currentToDate">`` holding one line, "Current as of September 02, 2026". The date is
    read from that block only, so a later "Current as of" in the Act's own words can never be taken
    for the page's date;
  * a ``<div class="htmlDocument">`` holding the Act as a Microsoft Word export. Every paragraph
    carries a Word style as its class: ``Title``, ``Chapter``, the table of contents (``TOC...``),
    ``Enacting``, the headings between sections (``Sidenote``, ``Sidenote2``, ``SidenoteXSB``), the
    titles of Parts and Divisions (``PartTitle``, ``DivisionTitle``, ``Heading``), and the Act itself
    (``Section``, then ``Subsection``, ``Clause``, ``Subclause``, ``Paragraph``, ``andoror`` and the
    history line ``Citation``).

Why the classes and not the text: the page's text is flat lines indented with non-breaking spaces,
and a section number looks like the start of a wrapped line or a history line ("1981 cB-15 s2"). Read
from the text, a section-start pattern found 17 false sections and missed real ones (2026-12-07, on
the real page). The classes say which paragraph starts a section, and a ``Section`` paragraph's
number is the text of its ``SectionNumber...`` spans, never guessed from the shape of the line.

What is stored: the Act's own words, one paragraph per line, with no table of contents, no navigation
and no footer (the footer carries "(c) 1995 - 2026 Government of Alberta", which is not the Act's
notice). Inline spans are joined as printed, with no space put in between, so "the Gadget Act," keeps
its comma against the title; runs of spaces and non-breaking spaces are one space. Other characters
are kept as printed (the page writes its hyphens in names as U+2011, the non-breaking hyphen).

A section runs from its ``Section`` paragraph to its own last paragraph, its history line included;
the heading before the next section, a Part's title and the page's footer are never part of it. A
range the page prints as one paragraph ("52 to 80 Repealed ...") is one row labelled as printed. A
section is flagged repealed only when every paragraph of it but its history line is a "Repealed" line,
so "271(1) Repealed ..." followed by a live (2) is not repealed.

The parse checks itself against the page and refuses the whole source, by name, when:
  * the page's bytes are not UTF-8 (the site serves it as UTF-8, whatever its own meta tags say);
    decoded loosely, a damaged byte would be stored in the Act's words as a replacement character;
  * the page holds no Act text (no ``Title`` paragraph or no ``Section`` paragraph: an error page, or
    a challenge page answered with 200);
  * the page is not whole: the Act's ``htmlDocument`` block never closes, or the page's footer does
    not follow it. A copy cut at a paragraph boundary is otherwise well formed, and a cut inside the
    last section would leave that section found but short;
  * a paragraph of the Act has no closing ``</p>`` (the Word export closes every one). Read on, the
    next ``<p>`` would start over it and its words would be dropped without a word said;
  * a paragraph of the Act has a class this module does not know;
  * a ``Section`` paragraph has no section number, or one that is not a number, a decimal number or
    a range of them;
  * the section numbers do not rise strictly from first to last;
  * a number the table of contents lists is not among the sections found, or fewer sections were
    found than the table lists.
The table of contents does not list every section (ranges and some repealed sections are not in it),
so sections found that it does not list are allowed, counted and named in the build's output.

Standard library only; no database and no network here. ``build.py`` reads the page and stores what
``read_page`` returns.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from html.parser import HTMLParser

LAYOUT = "kings-printer"

# Said with every reason Alberta's page could not be used, whatever the reason.
BROWSER_SENTENCE = "The build does not try again; a person can open the page in DotAmi's own browser instead."

# The headings printed just before a section (its own heading is the last one before it).
HEADING_CLASSES = frozenset({"Sidenote", "Sidenote2", "SidenoteXSB"})
# Titles between sections: kept in the stored text, never part of a section, never its heading.
TITLE_CLASSES = frozenset({"PartTitle", "DivisionTitle", "Heading"})
# Paragraphs that carry on the section before them.
INSIDE_CLASSES = frozenset({"Subsection", "Clause", "Subclause", "Paragraph", "andoror", "Citation"})
FRONT_CLASSES = ("Title", "Chapter")

# A label as the page prints it: "1", "1.1", "25.1", or a range "52 to 80".
LABEL_SHAPE = re.compile(r"\d+(?:\.\d+)*(?: to \d+(?:\.\d+)*)?")
# A paragraph that is only a repeal notice: "Repealed 2006 cS-4.5 s106.", "(1) Repealed ...",
# "(3), (4) Repealed ...". A lowercase "repealed" inside live words is not one.
REPEALED_LINE = re.compile(
    r"(?:\(\w+(?:\.\w+)?\)(?:\s*(?:,|and|to)\s*\(\w+(?:\.\w+)?\))*\s*)?Repealed\b"
)


class PageRefused(Exception):
    """The page cannot be read as Alberta's Act. The message names why."""


@dataclass
class _Para:
    cls: str
    raw: str = ""
    number_end: int = -1  # where the text of the last SectionNumber span ends in `raw`
    has_number: bool = False

    @property
    def line(self) -> str:
        return " ".join(self.raw.split())

    @property
    def label(self) -> str:
        return " ".join(self.raw[: self.number_end].split()) if self.has_number else ""

    @property
    def rest(self) -> str:
        """The paragraph's words after its section number."""
        return " ".join(self.raw[self.number_end :].split()) if self.has_number else self.line


class _Reader(HTMLParser):
    """One pass over the page: the date block's text, and the paragraphs of the Act's block."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.date_text = ""
        self.paras: list[_Para] = []
        self.saw_document = False
        self._date_depth = 0  # >0 while inside div.currentToDate
        self._doc_depth = 0  # >0 while inside div.htmlDocument
        self._para: _Para | None = None
        self._spans: list[str] = []
        self.doc_closed = False  # the htmlDocument block's own </div> was read
        self.footer_after = False  # the page's footer (div id="footer") came after that block
        self.unclosed: list[str] = []  # the opening words of each paragraph left without its </p>

    def _drop_open_para(self) -> None:
        """A paragraph is still open where it must have ended: note it, so the page is refused."""
        if self._para is not None:
            self.unclosed.append(self._para.line[:40])
            self._para = None

    def handle_starttag(self, tag: str, attrs: list) -> None:
        cls = next((value or "" for name, value in attrs if name == "class"), "")
        if tag == "div":
            self._drop_open_para()  # no div sits inside a paragraph of the Word export
            if self.doc_closed and ("id", "footer") in attrs:
                self.footer_after = True
            if self._date_depth:
                self._date_depth += 1
            elif cls == "currentToDate":
                self._date_depth = 1
            if self._doc_depth:
                self._doc_depth += 1
            elif cls == "htmlDocument":
                self._doc_depth = 1
                self.saw_document = True
        elif tag == "p" and self._doc_depth:
            self._drop_open_para()  # the paragraph before this one was never closed
            self._para = _Para(cls)
            self._spans = []
        elif tag == "span" and self._para is not None:
            self._spans.append(cls)
        elif tag == "br":
            if self._para is not None:
                self._para.raw += "\n"
            if self._date_depth:
                self.date_text += " "

    def handle_endtag(self, tag: str) -> None:
        if tag == "div":
            self._drop_open_para()
            if self._date_depth:
                self._date_depth -= 1
            if self._doc_depth:
                self._doc_depth -= 1
                if not self._doc_depth:
                    self.doc_closed = True
        elif tag == "p" and self._para is not None:
            self.paras.append(self._para)
            self._para = None
        elif tag == "span" and self._para is not None and self._spans:
            self._spans.pop()

    def handle_data(self, data: str) -> None:
        if self._date_depth:
            self.date_text += data
        if self._para is None:
            return
        self._para.raw += data
        if any(cls.startswith("SectionNumber") for cls in self._spans) and data.strip():
            self._para.number_end = len(self._para.raw)
            self._para.has_number = True


def _label_key(label: str) -> tuple[tuple[int, ...], tuple[int, ...]]:
    """(first number, last number) of a label, each as a tuple of ints: "25.1" -> (25, 1)."""
    first, _, last = label.partition(" to ")
    return _numbers(first), _numbers(last or first)


def _numbers(text: str) -> tuple[int, ...]:
    return tuple(int(part) for part in text.split("."))


@dataclass
class Page:
    """What one read of Alberta's page gives: the date's words, the Act's text, and its sections."""

    date_text: str
    text: str
    # (label, heading, char_start, char_end, ordinal, inforce, amended, repealed): the shape the
    # contract's record_provisions takes. No in-force or amendment dates: the page prints none per
    # section, and its history line is kept as words, not read as a date.
    provisions: list[tuple] = field(default_factory=list)
    toc_labels: list[str] = field(default_factory=list)
    not_in_toc: list[str] = field(default_factory=list)

    @property
    def repealed(self) -> int:
        return sum(1 for row in self.provisions if row[7])


def _decode(raw: bytes) -> str:
    """The page's bytes as UTF-8, strictly. A byte that is not UTF-8 refuses the page by name."""
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise PageRefused(
            f"the page's bytes are not UTF-8 (byte {exc.start} cannot be read): its words would be stored"
            " damaged"
        ) from None


def read_date_text(raw: bytes) -> str:
    """The words of the page's currentToDate block, whitespace collapsed ("" when it has none).

    Raises PageRefused when the bytes are not UTF-8.
    """
    reader = _Reader()
    reader.feed(_decode(raw))
    reader.close()
    return " ".join(reader.date_text.split())


def read_page(raw: bytes) -> Page:
    """Read one King's Printer page. Raises PageRefused, with the reason, when it is not usable."""
    reader = _Reader()
    reader.feed(_decode(raw))
    reader.close()
    paras = reader.paras
    classes = {para.cls for para in paras}
    if not reader.saw_document or "Title" not in classes:
        raise PageRefused("the page holds no Act text: no Title paragraph in an htmlDocument block")
    if "Section" not in classes:
        raise PageRefused("the page holds no Act text: no Section paragraph")
    if not reader.doc_closed or not reader.footer_after:
        # Checked before the paragraphs: a page cut mid-paragraph also leaves that paragraph open.
        where = "the Act's block never closes" if not reader.doc_closed else "no page footer follows the Act"
        raise PageRefused(f"the page is not whole ({where}): it was cut short, so its last section may be too")
    if reader.unclosed:
        raise PageRefused(
            f"{len(reader.unclosed)} paragraph(s) of the Act have no closing </p>, so their words would be"
            f" lost: {reader.unclosed[:3]}"
        )

    lines: list[str] = []
    cursor = 0

    def add(text: str) -> tuple[int, int]:
        """Append one line to the stored text; (start, end) of its words."""
        nonlocal cursor
        if lines:
            cursor += 1  # the newline before it
        start = cursor
        lines.append(text)
        cursor += len(text)
        return start, cursor

    toc: list[str] = []
    rows: list[tuple] = []
    heading = ""
    current: dict | None = None  # the section being read: label, heading, start, end, texts

    def close() -> None:
        nonlocal current
        if current is None:
            return
        texts = current["texts"]
        repealed = int(bool(texts) and all(REPEALED_LINE.match(text) for text in texts))
        rows.append((current["label"], current["heading"], current["start"], current["end"],
                     len(rows), None, None, repealed))
        current = None

    body = False  # past the table of contents (the Enacting paragraph)
    for para in paras:
        cls, line = para.cls, para.line
        if not body:
            if cls in FRONT_CLASSES and line:
                add(line)
            elif cls.startswith("TOC"):
                if cls == "TOCContents" and line:
                    # One entry can list two sections under one heading: "127,128 Deemed insiders".
                    toc.extend(part.strip() for part in line.split()[0].split(","))
            elif cls == "Enacting":
                body = True
                add(line)
            elif cls:  # the navigation above the title has no class
                raise PageRefused(f"a paragraph before the Act's words has a class it does not know: {cls!r}")
            continue
        if cls == "Section":
            close()
            if not para.has_number:
                raise PageRefused(f"a Section paragraph has no section number: {line[:40]!r}")
            label = para.label
            if not LABEL_SHAPE.fullmatch(label):
                raise PageRefused(f"a section number is not a number or a range of numbers: {label[:30]!r}")
            start, end = add(line)
            current = {"label": label, "heading": heading, "start": start, "end": end, "texts": [para.rest]}
            heading = ""
        elif cls in INSIDE_CLASSES:
            if not line:
                continue  # an empty history line (a non-breaking space alone)
            if current is None:
                raise PageRefused(f"a {cls} paragraph comes before any section: {line[:40]!r}")
            _start, current["end"] = add(line)
            if cls != "Citation":
                current["texts"].append(line)
        elif cls in HEADING_CLASSES:
            close()
            heading = line  # "" for a heading of a non-breaking space alone
            if line:
                add(line)
        elif cls in TITLE_CLASSES:
            close()
            heading = ""
            if line:
                add(line)
        else:
            raise PageRefused(f"a paragraph of the Act has a class this parser does not know: {cls!r}")
    close()

    _check_order_and_toc(rows, toc)
    found = {row[0] for row in rows}
    listed = set(toc)
    return Page(
        date_text=" ".join(reader.date_text.split()),
        text="\n".join(lines),
        provisions=rows,
        toc_labels=toc,
        not_in_toc=[row[0] for row in rows if row[0] not in listed],
    ) if found else Page("", "")


def _check_order_and_toc(rows: list[tuple], toc: list[str]) -> None:
    """The oracle the page gives: numbers rise strictly, and every number its contents list is found."""
    for before, after in zip(rows, rows[1:]):
        if _label_key(after[0])[0] <= _label_key(before[0])[1]:
            raise PageRefused(
                f"the section numbers do not rise: {after[0]!r} comes after {before[0]!r}"
            )
    bad_toc = [label for label in toc if not LABEL_SHAPE.fullmatch(label)]
    if bad_toc:
        raise PageRefused(f"a table-of-contents entry has no section number: {bad_toc[:3]}")
    found = {row[0] for row in rows}
    lost = [label for label in toc if label not in found]
    if lost:
        raise PageRefused(
            f"{len(lost)} section(s) its table of contents lists were not found: {lost[:6]}"
        )
    if len(rows) < len(toc):
        raise PageRefused(f"{len(rows)} sections found, fewer than the {len(toc)} its table of contents lists")
