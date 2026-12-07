r"""Cut an Act's sections into pieces: pure functions from the official XML tree to rows.

A PIECE is one unit the official file itself marks inside a section: a subsection, a
paragraph, a subparagraph, a clause, a definition, a line of a formula, the words that carry
on after a list, a section quoted inside an amending provision. The structure is read from
the file's own elements; nothing is guessed out of run-together text. Standard library only,
no database: ``corpus_contract.record_pieces`` stores what ``build_pieces`` returns.

The path grammar (the place inside a section; ``""`` is the section itself):

  * a labelled unit adds its label:                 ``(12)``  ``(12)(a)(ii)``  clause ``(A)``
  * a decimal label stays one label:                ``(c.3)``
  * a formula letter is in square brackets:         ``(1)(b)[A](ix)``
  * a definition is its quoted term:                ``(1)"widget"``  and its insides
                                                    ``(1)"widget"(e)(iii)(B)``
  * words that carry on after a list:               ``(4){continued#1}``
  * a formula and its "where":                      ``(1)(b){formula#1}``  ``{formula#1}{where}``
  * a unit with no label of its own:                ``{unlabelled#1}``
  * a quoted block inside an amendment:             ``{quoted#1}``
  * a second or later unit with the SAME path in the same section gets ``{dup#2}``,
    ``{dup#3}`` appended, in document order; the first keeps the bare path.

Rules this module holds to (each has a check in selftest.py):

  * ``own_text`` is a piece's own words only: no label, none of its children's words, no
    historical note. Put back in order, the own words of a section's pieces are the section's
    words (see ``coverage_words``).
  * Dates are NOT inherited. ``inforce_start`` is set only where the unit itself carries the
    date; ``last_amended`` only on a section's own piece, which is where the file marks it.
  * ``repealed`` on a section's own piece is the section row's flag, handed in by the caller
    (one rule, one place). On any other piece it is 1 when the piece's own words hold a
    Repealed element or begin with the plain-text notice ``[Repealed``.
  * A Section inside another Section is words the Act QUOTES, not a section it HAS: it stays
    as ``quoted-section`` pieces under the piece that quotes it.
  * An element this walk has no case for is not dropped silently: it becomes an
    ``other:<Tag>`` piece and is counted in ``BuildResult.unhandled``. Its words are every
    word inside it except its label and notes, which go in their own columns as for any unit.
  * Two shapes the walk cannot put in order are left to the coverage rule instead of cut:
    words that follow a child unit, and stray words between units. ``uncovered_sections``
    finds the sections whose pieces do not add up, and the ingest stores NO pieces for them
    (the section row stays, and a place inside it is refused as not held).

``build_pieces`` says nothing about what any piece means for anyone. "Repealed" is only what
the official file marks.
"""

from __future__ import annotations

import re
from collections import Counter
from dataclasses import dataclass, field
from xml.etree.ElementTree import Element

LIMS = "{http://justice.gc.ca/lims}"

# Ordinary numbered units: XML element -> piece kind.
ORDINARY = {
    "Subsection": "subsection",
    "Paragraph": "paragraph",
    "Subparagraph": "subparagraph",
    "Clause": "clause",
    "Subclause": "subclause",
    "Subsubclause": "subsubclause",
}
# Words that carry on after a list, at any depth.
CONTINUED = {
    "ContinuedSectionSubsection",
    "ContinuedParagraph",
    "ContinuedSubparagraph",
    "ContinuedClause",
    "ContinuedSubclause",
    "ContinuedDefinition",
    "ContinuedFormulaParagraph",
}
# Blocks kept whole as one piece (tables): their words are kept, not split further.
LEAF_BLOCKS = {"TableGroup"}
# Quoted text ("... shall be read as follows: ..."): a piece of its own, with the quoted units
# inside it as pieces whose kind starts "quoted-". Their words are the law's words as read in
# that place, not the provision they quote.
QUOTE_BLOCKS = {"ReadAsText", "AmendedText"}
# Children that belong to their parent's row, not rows of their own. HistoricalNote is left
# out on purpose: it is a note about the amendment history, not a piece of the provision.
NOT_PIECES = {"Label", "MarginalNote", "Text", "HistoricalNote", "FormulaTerm", "FormulaText"}
# Marked spans inside a piece's words that the walk needs (the others are not stored).
SPAN_TAGS = {"DefinedTermEn", "Repealed"}
# Pieces whose words are every word inside their element (a table, an element with no case
# here). They have no xml_id: the second oracle compares Text children, which is not what
# these hold.
WHOLE_ELEMENT_KINDS = {"formula-connector", "tablegroup"}

# The official files use U+200B and U+FEFF inside words; both count as spacing here.
_WS = re.compile(r"[\s\u00a0\u2000-\u200b\u202f\u3000\ufeff]+")


@dataclass
class PieceRecord:
    """One piece, in the shape ``CorpusContract.record_pieces`` takes."""

    section: str  # the label of the section row it belongs to
    path: str  # the place inside the section; "" is the section itself
    parent_path: str | None  # the piece above; None for the section's own piece
    ordinal: int  # order in the document (whole document, not per section)
    last_ordinal: int  # ordinal of the last piece under it (its own, when it has none)
    level: int  # depth; 0 is the section
    kind: str
    label: str = ""
    term: str = ""
    heading: str = ""
    own_text: str = ""
    inforce_start: str | None = None
    last_amended: str | None = None
    repealed: int = 0
    xml_id: str | None = None


@dataclass
class SectionSource:
    """One section row's element, and what the caller already decided about the row."""

    label: str  # the provision row's label ("18", "Sch. II Class 50")
    node: Element  # the Section; for a Schedule II class, the Provision that holds it
    repealed: int  # the section row's repeal flag; the section's own piece copies it
    ordinal: int = 0  # the row's ordinal in the document text (lets a caller match kept rows)
    heading_node: Element | None = None  # Schedule II class only: the Heading before the Provision


@dataclass
class BuildResult:
    pieces: list[PieceRecord]
    unhandled: Counter = field(default_factory=Counter)  # element -> count, kept as other:<Tag>
    skipped: Counter = field(default_factory=Counter)  # element -> count, left out on purpose
    dups: list[tuple[str, str]] = field(default_factory=list)  # (section, path) that got {dup#n}


# ----------------------------------------------------------------------------------- words


class _Acc:
    """Collects inline text with spacing made plain, and remembers where marked spans sit."""

    def __init__(self) -> None:
        self.parts: list[str] = []
        self.n = 0
        self.last_space = True
        self.spans: list[tuple[int, int, str]] = []

    def add(self, s: str) -> None:
        s = _WS.sub(" ", s)
        if s.startswith(" ") and self.last_space:
            s = s[1:]
        if not s:
            return
        self.parts.append(s)
        self.n += len(s)
        self.last_space = s.endswith(" ")

    def text(self) -> tuple[str, list[tuple[int, int, str]]]:
        out = "".join(self.parts).rstrip()
        return out, [(a, min(b, len(out)), tag) for a, b, tag in self.spans]


def _inline(el: Element, acc: _Acc) -> None:
    if el.text:
        acc.add(el.text)
    for child in el:
        if isinstance(child.tag, str) and child.tag != "HistoricalNote":
            start = acc.n
            _inline(child, acc)
            if child.tag in SPAN_TAGS:
                acc.spans.append((start, acc.n, child.tag))
        if child.tail:  # the tail belongs to the parent's words, so it is kept either way
            acc.add(child.tail)


def inline_text(el: Element) -> tuple[str, list[tuple[int, int, str]]]:
    acc = _Acc()
    _inline(el, acc)
    return acc.text()


# What an element with no case of its own leaves out of its words: the same things a unit
# keeps apart from its own words (its label and marginal note in their own columns, a note
# ABOUT it, a heading, a formula letter, a not-in-force note). Written out here rather than
# borrowed from the coverage check below, which must share no code with the walk.
NOT_BODY_WORDS = {
    "Label",
    "MarginalNote",
    "HistoricalNote",
    "Heading",
    "FormulaTerm",
    "RelatedOrNotInForce",
}


def _body(el: Element, acc: _Acc) -> None:
    if el.text:
        acc.add(el.text)
    for child in el:
        if isinstance(child.tag, str) and child.tag not in NOT_BODY_WORDS:
            start = acc.n
            _body(child, acc)
            if child.tag in SPAN_TAGS:
                acc.spans.append((start, acc.n, child.tag))
        if child.tail:  # the tail is the parent's words, kept even after a child left out
            acc.add(child.tail)


def body_text(el: Element) -> tuple[str, list[tuple[int, int, str]]]:
    """Every word inside an element except its label, notes and headings (see NOT_BODY_WORDS).
    For an element the walk has no case for: its words are kept, its label is not."""
    acc = _Acc()
    _body(el, acc)
    return acc.text()


def own_text_of(el: Element) -> tuple[str, list[tuple[int, int, str]]]:
    """The words of a unit's own Text children (not its children's), and the marked spans."""
    acc = _Acc()
    for child in el:
        if isinstance(child.tag, str) and child.tag in ("Text", "FormulaText"):
            if acc.n:
                acc.add(" ")
            _inline(child, acc)
    return acc.text()


def label_of(el: Element) -> str:
    lab = el.find("Label")
    return _WS.sub(" ", "".join(lab.itertext())).strip() if lab is not None else ""


def heading_of(el: Element) -> str:
    """The unit's marginal note, every word of it. (One section's note is wholly wrapped in a
    HistoricalNote element, so skipping those as the body words do would leave it blank.)"""
    note = el.find("MarginalNote")
    return _WS.sub(" ", "".join(note.itertext())).strip() if note is not None else ""


def _is_plain_notice(text: str) -> bool:
    # Five pieces of the Income Tax Regulations carry their repeal notice as plain words
    # with no Repealed element, so the element alone would leave them unflagged.
    return text.startswith("[Repealed")


# ----------------------------------------------------------------------------------- builder


@dataclass
class _Node:
    rec: PieceRecord
    parent: _Node | None
    in_definition: bool = False
    in_quote: bool = False


class _Builder:
    def __init__(self) -> None:
        self.nodes: list[_Node] = []
        self.seen: set[tuple[str, str]] = set()
        self.unhandled: Counter = Counter()
        self.skipped: Counter = Counter()
        self.dups: list[tuple[str, str]] = []

    def add(
        self,
        parent: _Node | None,
        el: Element,
        kind: str,
        label: str,
        seg: str,
        *,
        own: tuple[str, list] | None = None,
        term: str = "",
        section: str | None = None,
    ) -> _Node:
        """One row. `seg` is this piece's part of the path; a repeat gets {dup#n}.
        `section` is given for a section's own piece and taken from the parent otherwise."""
        if section is None:
            section = parent.rec.section if parent else ""
        base = parent.rec.path if parent else ""
        path = base + seg
        if (section, path) in self.seen:
            n = 2
            while (section, f"{path}{{dup#{n}}}") in self.seen:
                n += 1
            path = f"{path}{{dup#{n}}}"
            self.dups.append((section, path))
        self.seen.add((section, path))
        text, spans = own if own is not None else own_text_of(el)
        whole_element = kind in WHOLE_ELEMENT_KINDS or kind.startswith("other:")
        rec = PieceRecord(
            section=section,
            path=path,
            parent_path=parent.rec.path if parent else None,
            ordinal=len(self.nodes),
            last_ordinal=len(self.nodes),
            level=parent.rec.level + 1 if parent else 0,
            kind=kind,
            label=label,
            term=term,
            heading=heading_of(el),
            own_text=text,
            inforce_start=el.get(LIMS + "inforce-start-date") or None,
            repealed=int(any(tag == "Repealed" for _a, _b, tag in spans) or _is_plain_notice(text)),
            xml_id=None if whole_element else (el.get(LIMS + "id") or None),
        )
        node = _Node(rec, parent)
        if parent is not None:
            node.in_definition = parent.in_definition
            node.in_quote = parent.in_quote
        self.nodes.append(node)
        return node

    def walk(self, children, owner: _Node) -> None:
        """The children of one unit, in document order. `children` is an element or a list."""
        counters: Counter = Counter()
        for child in children:
            if not isinstance(child.tag, str):
                continue
            tag = child.tag
            if tag in NOT_PIECES or tag == "Heading":
                # A Heading inside a section groups what follows it. Its words are not part
                # of any piece (the coverage rule leaves Heading subtrees out on both sides).
                continue
            if tag in ("RelatedOrNotInForce", "Repealed"):
                self.skipped[tag] += 1
            elif tag in ORDINARY:
                self.ordinary(child, owner, counters)
            elif tag == "Definition":
                self.definition(child, owner, counters)
            elif tag in CONTINUED:
                counters["continued"] += 1
                node = self.add(
                    owner, child, "continued-text", "", f"{{continued#{counters['continued']}}}"
                )
                self.walk(child, node)
            elif tag == "FormulaGroup":
                counters["formula"] += 1
                self.formula_group(child, owner, counters["formula"])
            elif tag == "FormulaDefinition":
                self.formula_definition(child, owner, 0)
            elif tag == "FormulaParagraph":
                label = label_of(child)
                node = self.add(owner, child, "formula-paragraph", label, label)
                self.walk(child, node)
            elif tag == "Provision":
                self.provision(child, owner, counters)
            elif tag in QUOTE_BLOCKS:
                counters["quoted"] += 1
                node = self.add(owner, child, "quoted-text", "", f"{{quoted#{counters['quoted']}}}")
                node.in_quote = True
                self.walk(child, node)
            elif tag == "SectionPiece":  # a wrapper: its units belong to the piece that holds it
                self.walk(child, owner)
            elif tag == "Section" and owner.in_quote:  # a whole section quoted in an amendment
                label = label_of(child)
                counters["section"] += 1
                seg = label or f"{{section#{counters['section']}}}"
                node = self.add(owner, child, "quoted-section", label, seg)
                self.walk(child, node)
            elif tag in LEAF_BLOCKS:
                counters[tag] += 1
                kind = tag.lower()
                self.add(
                    owner, child, kind, "", f"{{{kind}#{counters[tag]}}}", own=inline_text(child)
                )
            else:
                # No case for this element. Keep its words as a piece and COUNT it, so a new
                # element in a file is seen rather than lost. Its label (if it has one) goes in
                # the label column and its marginal note in the heading, as for any unit: own
                # words never hold either.
                self.unhandled[tag] += 1
                counters["other"] += 1
                self.add(
                    owner,
                    child,
                    "other:" + tag,
                    label_of(child),
                    f"{{other#{counters['other']}}}",
                    own=body_text(child),
                )

    def ordinary(self, el: Element, owner: _Node, counters: Counter) -> None:
        kind = ORDINARY[el.tag]
        if owner.in_definition:
            kind = "definition-" + kind
        if owner.in_quote:
            kind = "quoted-" + kind
        label = label_of(el)
        if label:
            seg = label
        else:
            counters["unlabelled"] += 1
            seg = f"{{unlabelled#{counters['unlabelled']}}}"
        node = self.add(owner, el, kind, label, seg)
        self.walk(el, node)

    def definition(self, el: Element, owner: _Node, counters: Counter) -> None:
        own = own_text_of(el)
        terms = [own[0][a:b].strip() for a, b, tag in own[1] if tag == "DefinedTermEn"]
        if terms:
            seg = f'"{terms[0]}"'
        else:
            counters["definition"] += 1
            seg = f"{{definition#{counters['definition']}}}"
        kind = "quoted-definition" if owner.in_quote else "definition"
        node = self.add(owner, el, kind, "", seg, own=own, term=terms[0] if terms else "")
        node.in_definition = True
        self.walk(el, node)

    def provision(self, el: Element, owner: _Node, counters: Counter) -> None:
        label = label_of(el)
        if label:
            node = self.add(owner, el, "provision", label, label)
        else:
            counters["text"] += 1
            node = self.add(owner, el, "provision-text", "", f"{{text#{counters['text']}}}")
        self.walk(el, node)

    def formula_group(self, group: Element, owner: _Node, n: int) -> None:
        seg = f"{{formula#{n}}}"
        for child in group:
            if not isinstance(child.tag, str):
                continue
            if child.tag == "Formula":
                self.add(owner, child, "formula", "", seg)
            elif child.tag == "FormulaConnector":
                self.add(
                    owner, child, "formula-connector", "", seg + "{where}", own=inline_text(child)
                )
            elif child.tag == "FormulaDefinition":
                self.formula_definition(child, owner, n)
            elif child.tag not in NOT_PIECES:
                # Same rule as in walk(): no case for it, so keep its words and count it.
                self.unhandled["FormulaGroup/" + child.tag] += 1
                self.add(
                    owner,
                    child,
                    "other:" + child.tag,
                    label_of(child),
                    seg + "{other}",
                    own=body_text(child),
                )

    def formula_definition(self, el: Element, owner: _Node, n: int) -> None:
        term_el = el.find("FormulaTerm")
        term = _WS.sub(" ", "".join(term_el.itertext())).strip() if term_el is not None else "?"
        # The first formula of a unit puts its letters straight under the unit, which is how
        # the section is cited: (1)(b)[A]. A later formula in the same unit is numbered.
        seg = ("" if n <= 1 else f"{{formula#{n}}}") + f"[{term}]"
        node = self.add(owner, el, "formula-term", term, seg, term=term)
        self.walk(el, node)

    def section(self, src: SectionSource) -> None:
        if (src.label, "") in self.seen:
            raise ValueError(f"two sections are labelled {src.label!r}")
        el = src.node
        if src.heading_node is None:
            root = self.add(None, el, "section", src.label, "", section=src.label)
            children = el
        else:
            # A Schedule II class: the class name sits in the Heading and its words in the
            # Provision after it. No single element holds both, so it has no xml_id.
            title = src.heading_node.find("TitleText")
            root = self.add(None, el, "section", src.label, "", own=("", []), section=src.label)
            root.rec.heading = inline_text(title)[0] if title is not None else ""
            root.rec.xml_id = None
            if label_of(el):
                children = [el]  # a labelled Provision is a piece below the class
            else:
                root.rec.own_text = own_text_of(el)[0]
                children = el
        # The date the file marks on a section sits on the section's own piece only, and its
        # repeal flag is the section row's, not a second reading of the same words.
        root.rec.last_amended = el.get(LIMS + "lastAmendedDate") or None
        root.rec.repealed = int(src.repealed)
        self.walk(children, root)


def build_pieces(sources: list[SectionSource]) -> BuildResult:
    """Every piece of every given section, in document order, ordinals running on across
    sections. The caller decides WHICH sections (the rows it keeps); the walk never looks for
    sections of its own, so the rows and the pieces cannot disagree about what a section is."""
    builder = _Builder()
    for src in sources:
        builder.section(src)
    # Pieces are made in document order, so a piece's subtree is the run of rows after it.
    # Settle each last_ordinal from the leaves up (children have larger ordinals).
    for node in reversed(builder.nodes):
        if node.parent is not None:
            parent = node.parent.rec
            parent.last_ordinal = max(parent.last_ordinal, node.rec.last_ordinal)
    return BuildResult(
        [node.rec for node in builder.nodes], builder.unhandled, builder.skipped, builder.dups
    )


# ------------------------------------------------------------------ checks, apart from the walk
#
# Everything below reads the XML directly and shares no code with the walk above, so a
# mistake in the walk cannot hide in both. selftest.py runs them on the invented Act, and the
# check on the real laws will run the same ones.

# The subtrees whose words are not a section's own words (a label, a note ABOUT the section, a
# heading that groups it, a formula letter, a note that a provision is not yet in force).
EXCLUDED_FROM_COVERAGE = {
    "Label",
    "MarginalNote",
    "HistoricalNote",
    "Heading",
    "FormulaTerm",
    "RelatedOrNotInForce",
}


def compact(text: str) -> str:
    """Every spacing character removed (U+200B and U+FEFF too). The one way two pieces of
    text are compared here: it is blind to spacing and to nothing else."""
    return _WS.sub("", text)


def coverage_words(section_el: Element) -> str:
    """The section's words with the excluded subtrees left out, spacing removed. The pieces'
    own words, joined in ordinal order and compacted, must equal this."""
    out: list[str] = []

    def visit(el: Element) -> None:
        out.append(el.text or "")
        for child in el:
            if isinstance(child.tag, str) and child.tag not in EXCLUDED_FROM_COVERAGE:
                visit(child)
            out.append(
                child.tail or ""
            )  # a tail is the parent's words, kept even after a skipped child

    visit(section_el)
    return compact("".join(out))


def uncovered_sections(sources: list[SectionSource], pieces: list[PieceRecord]) -> list[str]:
    """The labels of the sections whose pieces' own words, in order, are NOT the section's.

    The coverage rule, run per section at ingest time. A shape the walk gets wrong (words that
    follow a child unit, stray words between units) breaks it, and the ingest then stores no
    pieces for that section rather than pieces that read the section out of order or lose
    words. Reads the pieces' columns and the XML, never the walk's own state.
    """
    own: dict[str, list[str]] = {}
    for piece in sorted(pieces, key=lambda p: p.ordinal):
        own.setdefault(piece.section, []).append(piece.own_text)
    return [
        src.label
        for src in sources
        if compact("".join(own.get(src.label, []))) != coverage_words(src.node)
    ]


def elements_by_xml_id(root: Element) -> tuple[dict[str, Element], list[str]]:
    """Every element that carries a lims:id, and the ids that appear more than once."""
    found: dict[str, Element] = {}
    repeated: list[str] = []
    for el in root.iter():
        value = el.get(LIMS + "id")
        if not value:
            continue
        if value in found:
            repeated.append(value)
        else:
            found[value] = el
    return found, repeated


def oracle_words(el: Element) -> str:
    """An element's own words as the file has them: its Text / FormulaText children."""
    return compact(
        "".join(
            "".join(child.itertext())
            for child in el
            if isinstance(child.tag, str) and child.tag in ("Text", "FormulaText")
        )
    )


def oracle_label(el: Element) -> str:
    """The printed label: the Label child, or the letter of a formula's definition."""
    for tag in ("Label", "FormulaTerm"):
        found = el.find(tag)
        if found is not None and (tag == "Label" or el.tag == "FormulaDefinition"):
            return compact("".join(found.itertext()))
    return ""


def oracle_heading(el: Element) -> str:
    note = el.find("MarginalNote")
    return compact("".join(note.itertext())) if note is not None else ""


# ------------------------------------------------------------------ the path, read in segments

# One segment of a path: a bracketed label "(12)" (a label the file prints as a range, such as
# "(8) to (15)" or "(17) and (18)", is one label), a square-bracket letter "[A]", a quoted
# term "widget", or a curly-brace marker "{dup#2}". A formula's own marker and what names a
# part of that formula ("{formula#1}{where}", "{formula#2}[A]") are one segment: both sit
# beside the formula, under the unit that holds it. A quoted term is matched first so that a
# bracket inside a term stays part of the term. A label printed with no brackets ("1.", "0%")
# is not counted: it is whatever the file prints, and nothing here depends on it.
_SEGMENT = re.compile(
    r'"[^"]*"'
    r"|\{formula#[0-9]+\}(?:\{where\}|\{other\}|\[[^\]]*\])"
    r"|\{[^}]*\}"
    r"|\[[^\]]*\]"
    r"|\([^)]*\)(?: (?:to|and) \([^)]*\))?"
)


def path_segments(path: str) -> list[str]:
    """The segments of a path, in order (see _SEGMENT for what counts as one)."""
    return _SEGMENT.findall(path)


def misplaced(path: str, parent_path: str | None) -> str | None:
    """Why a piece's path cannot sit under that parent, or None when it can.

    Two rules a tree that hangs every piece straight under its section cannot keep:
      * a piece's path begins with its parent's path and goes on from it;
      * a piece whose path has more than one segment is not directly under its section's own
        piece (the path ""): something in between holds the segments before the last.
    Checked on paths alone, so it does not depend on the walk that made them.
    """
    if parent_path is None:
        return None if path == "" else "only a section's own piece has the empty path"
    if not path.startswith(parent_path) or len(path) <= len(parent_path):
        return f"its path does not begin with its parent's path {parent_path!r}"
    if parent_path == "" and len(path_segments(path)) > 1:
        return "it has several segments but hangs directly under its section"
    return None
