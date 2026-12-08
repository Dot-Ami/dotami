r"""Offline selftest for the corpus contract. No network, temp DB, no side effects.

Run: ``python tools/law-store/contract/selftest.py``

Every refusal in the contract gets a case that PROVES it fires, and the happy path gets a
case that proves it does not fire for the wrong reason. A gate with no failing test is a
gate nobody has shown works -- the answer gates' truncation gate shipped green against a
test case that was itself wrong, which is why this file exists in this shape.

The three ``quote_status`` states are checked against real rows rather than asserted,
because that view is the mechanism that keeps an amendment from silently invalidating a
citation, and a view that silently returns the wrong string would look identical.
"""

from __future__ import annotations

import contextlib
import dataclasses
import http.client
import io
import json
import re
import shutil
import sqlite3
import sys
import tempfile
import urllib.error
import urllib.request
from pathlib import Path
from xml.etree import ElementTree

sys.path.insert(0, str(Path(__file__).resolve().parent))

import lookup as lookup_module
from lookup import main as lookup_main

from corpus_contract import (
    CorpusContract,
    ProbeFields,
    Provenance,
    RefusalError,
    Snapshot,
    load_registry,
)
from ingest_xml import drop_duplicate_labels, ingest, parse_act
from pieces import (
    PieceRecord,
    build_pieces,
    compact,
    coverage_words,
    elements_by_xml_id,
    oracle_heading,
    misplaced,
    oracle_label,
    oracle_words,
    path_segments,
)

MIGRATIONS = Path(__file__).resolve().parent.parent / "migrations"
# An invented Act in the official files' element names (see the comment at its top).
WIDGET_XML = Path(__file__).resolve().parent.parent / "testdata" / "widget-act.xml"

REGISTRY_YAML = """sources:
  ita:
    key: ita
    name: Income Tax Act
    kind: structure
    jurisdiction: CA
    urls:
      - https://laws-lois.justice.gc.ca/eng/acts/i-3.3/
    xml_path: eng/acts/I-3.3.xml
  widget:
    key: widget
    name: Widget Act (invented)
    kind: structure
    jurisdiction: CA
    urls:
      - https://example.invalid/widget-act
    xml_path: eng/acts/W-1.xml
  undateable:
    key: undateable
    name: A source whose currency line we cannot read
    kind: structure
    jurisdiction: CA-AB
    urls:
      - https://example.invalid/act
"""

TEXT_V1 = "85 (1) Where a taxpayer has disposed of eligible property, the following rules apply."
TEXT_V2 = "85 (1) Where a taxpayer has disposed of eligible property, other rules now apply."

PROV = Provenance(
    source="ita",
    recorded_by="selftest",
    source_ref="https://example/ita",
    source_captured_at="2026-06-17",
    confidence="verified",
)


def _build_store(tmp: Path) -> tuple[Path, Path]:
    """A v1 store built from the REAL migration file, so the test cannot drift from it."""
    db = tmp / "corpus.db"
    conn = sqlite3.connect(db)
    files = sorted(MIGRATIONS.glob("[0-9][0-9][0-9][0-9]_*.sql"))
    for path in files:
        conn.executescript(path.read_text(encoding="utf-8"))
    conn.execute(f"PRAGMA user_version={len(files)}")
    conn.commit()
    conn.close()
    registry = tmp / "registry.yaml"
    registry.write_text(REGISTRY_YAML, encoding="utf-8")
    return db, registry


def _expect_refusal(name: str, fn) -> bool:
    try:
        fn()
    except RefusalError as exc:
        print(f"  ok  {name}: refused -- {str(exc)[:72]}")
        return True
    print(f"FAIL  {name}: was ALLOWED and should not have been")
    return False


def _check(name: str, condition: bool, detail: str = "") -> bool:
    print(f"{'  ok  ' if condition else 'FAIL  '}{name}{': ' + detail if detail else ''}")
    return condition


def _check_provision_anchoring(corpus, document_id: int) -> list[bool]:
    """The label becomes checkable, or it is decoration.

    Split out of run() when the statement-count rule fired -- these checks are one idea
    (a quote must live inside the section it names) and read better as their own unit.
    """
    passed: list[bool] = []
    # --- provision anchoring: the label becomes checkable -----------------
    # Without this the label is decorative. The 2026-08-14 bug was a quote
    # labelled s.85(1) that was verbatim in the Act and matched elsewhere.
    corpus.record_provisions(document_id, [("85", "Rollover", 0, len(TEXT_V1), 0)], provenance=PROV)
    passed.append(_check("provisions stored", corpus.has_provisions(document_id)))
    passed.append(
        _check(
            "re-parsing is a no-op", corpus.record_provisions(document_id, [], provenance=PROV) == 0
        )
    )
    passed.append(
        _expect_refusal(
            "quote against a label that does not exist",
            lambda: corpus.record_quote(document_id, "9999", "eligible property", provenance=PROV),
        )
    )
    anchored = corpus.record_quote(document_id, "85", "eligible property", provenance=PROV)
    got = corpus.conn.execute(
        "SELECT provision_id FROM quote WHERE id=?", (anchored.row_id,)
    ).fetchone()[0]
    passed.append(_check("anchored quote carries its provision_id", got is not None))
    return passed


def _check_pipeline_preference(corpus, scraped_quote_id: int) -> list[bool]:
    """The registry decides which pipeline is authoritative -- never the date.

    Regression guard for 2026-08-19: HTML rows carry the SITE-WIDE consolidation date
    (one date across every Act at once) and XML rows a per-Act date, so ordering both by
    date kept selecting HTML and the switch to the official XML was silently inert.

    Extended 2026-08-25 (audit F1). That fix reached `latest_document` and stopped there.
    The `quote_status` view and `document_as_of` went on comparing the two date kinds, and
    on the live store the result read backwards in BOTH directions at once: the quote
    anchored to the authoritative XML said SUPERSEDED, and the one from the superseded
    scrape said CURRENT. The trap is reproduced below on purpose -- the XML row here
    carries the OLDER date and is still the row we would cite today.
    """
    passed: list[bool] = []
    xml_doc = corpus.record_document(
        "ita",
        "https://example/ita.xml",
        TEXT_V1 + " XML edition",
        snapshot=Snapshot(
            currency_raw="2026-01-01", currency_iso="2026-01-01", source_format="xml"
        ),
        provenance=PROV,
    )
    chosen = corpus.latest_document("ita")
    passed.append(
        _check(
            "XML wins even with an OLDER date, because the registry prefers it",
            chosen["id"] == xml_doc.row_id and chosen["source_format"] == "xml",
            f"got doc={chosen['id']} format={chosen['source_format']}",
        )
    )
    passed.append(
        _check(
            "sources_for_gates agrees with latest_document",
            corpus.sources_for_gates().get("ita") == chosen["text"],
        )
    )
    xml_quote = corpus.record_quote(
        xml_doc.row_id, "s.85(1)", "the following rules apply", provenance=PROV
    )
    status = {row["quote_id"]: row for row in corpus.quote_status()}
    passed.append(
        _check(
            "quote on the authoritative pipeline is CURRENT despite its older date",
            status[xml_quote.row_id]["status"] == "CURRENT",
            f"got {status[xml_quote.row_id]['status']}",
        )
    )
    passed.append(
        _check(
            "quote on the pipeline we no longer prefer is SUPERSEDED, and says why",
            status[scraped_quote_id]["status"] == "SUPERSEDED"
            and "authoritative" in status[scraped_quote_id]["why"],
            f"got {status[scraped_quote_id]['status']}",
        )
    )
    passed.append(
        _check(
            "point-in-time answer agrees with latest_document, not with the newest date",
            corpus.document_as_of("ita", "2026-12-31")["id"] == chosen["id"],
        )
    )
    return passed


SCHEDULE_XML = (
    '<Regulation xmlns:lims="http://justice.gc.ca/lims" lims:current-date="2026-03-31">'
    "<Body>"
    '<Section lims:inforce-start-date="2017-01-01"><Label>1</Label>'
    "<MarginalNote>Short title</MarginalNote><Text>Body section one.</Text></Section>"
    "</Body>"
    "<Schedule><ScheduleFormHeading><Label>SCHEDULE II</Label>"
    "<TitleText>Capital Cost Allowances</TitleText></ScheduleFormHeading>"
    "<Heading>CLASS 8(20 per cent)</Heading>"
    '<Provision lims:inforce-start-date="2018-06-21"><Text>Machinery.</Text></Provision>'
    "<Heading>CLASS 50</Heading>"
    '<Provision lims:inforce-start-date="2018-06-21">'
    "<Text>Data processing equipment.</Text></Provision>"
    "</Schedule>"
    "<Schedule><ScheduleFormHeading><Label>SCHEDULE III</Label></ScheduleFormHeading>"
    "<Section><Label>1</Label><Text>Schedule three item one.</Text></Section>"
    "</Schedule>"
    "</Regulation>"
)


def _check_schedule_parsing() -> list[bool]:
    """The CBCA trap (schedule item 1 read as body s.1) must stay closed while Schedule II
    classes become citable. Both halves are asserted, and the offsets must index the stored
    text exactly -- the property every verbatim gate depends on."""
    parsed = parse_act(SCHEDULE_XML.encode("utf-8"))
    labels = [row[0] for row in parsed.provisions]
    by_label = {row[0]: row for row in parsed.provisions}
    out = [
        _check("body section keeps its bare label", "1" in labels),
        _check(
            "schedule section is namespaced, never a bare label",
            "Sch. III s.1" in labels and labels.count("1") == 1,
        ),
        _check(
            "Schedule II classes are indexed by class",
            "Sch. II Class 50" in labels and "Sch. II Class 8" in labels,
        ),
        _check(
            "class heading keeps the rate as TEXT",
            by_label.get("Sch. II Class 8", ("", ""))[1] == "CLASS 8(20 per cent)",
        ),
        _check(
            "class provision carries its own in-force date",
            by_label.get("Sch. II Class 50", ("",) * 6)[5] == "2018-06-21",
        ),
    ]
    row = by_label.get("Sch. II Class 50")
    out.append(
        _check(
            "offsets index exactly the stored text",
            row is not None and parsed.text[row[2] : row[3]] == "Data processing equipment.",
        )
    )
    return out


# Invented XML in the official file's shape, for the two section-reading rules. Every word
# is made up; only the element names and nesting follow the real files. No whitespace sits
# between elements (except case 15), so a section's flattened text is its pieces joined end
# to end and the expected strings further down can be written out by hand.
REPEAL_XML = (
    '<Statute xmlns:lims="http://justice.gc.ca/lims" lims:current-date="2026-03-31">'
    "<Body>"
    # 10: a notice and a historical note -> repealed
    "<Section><Label>10</Label><MarginalNote>Old rule</MarginalNote>"
    "<Text><Repealed>[Repealed, 2020, c. 1, s. 2]</Repealed></Text>"
    "<HistoricalNote><HistoricalNoteSubItem>2020, c. 1, s. 2</HistoricalNoteSubItem>"
    "</HistoricalNote></Section>"
    # 11: a notice and nothing else -> repealed
    "<Section><Label>11</Label><Text><Repealed>[Repealed, 2020, c. 1, s. 3]</Repealed></Text>"
    "</Section>"
    # 12: paragraphs, one of them repealed -> live section
    "<Section><Label>12</Label><MarginalNote>Mixed</MarginalNote><Text>Lead-in words:</Text>"
    "<Paragraph><Label>(a)</Label><Text>Live paragraph words.</Text></Paragraph>"
    "<Paragraph><Label>(b)</Label><Text><Repealed>[Repealed, 2019, c. 3, s. 4]</Repealed></Text>"
    "</Paragraph></Section>"
    # 13: subsections, one of them repealed -> live section
    "<Section><Label>13</Label>"
    "<Subsection><Label>(1)</Label><Text>Live subsection words.</Text></Subsection>"
    "<Subsection><Label>(2)</Label><Text><Repealed>[Repealed, 2019, c. 3, s. 5]</Repealed></Text>"
    "</Subsection></Section>"
    # 14: one Text holding a mark AND live words -> live section
    "<Section><Label>14</Label>"
    "<Text><Repealed>[Repealed, 2018, c. 5, s. 6]</Repealed> Other live words here.</Text>"
    "</Section>"
    # 15: a notice broken over lines and padded with blanks -> still repealed
    "<Section><Label>15</Label><Text>\n  <Repealed>[Repealed,\n   2017, c. 7, s. 8]</Repealed>\n"
    "</Text></Section>"
    # 16: a Definition child next to a bare notice -> never flagged as a whole
    "<Section><Label>16</Label><Text><Repealed>[Repealed, 2016, c. 9, s. 1]</Repealed></Text>"
    "<Definition><Text>invented term means something.</Text></Definition></Section>"
    # 17: no Text at all, only a mark in the marginal note -> not flagged
    "<Section><Label>17</Label><MarginalNote><Repealed>[Repealed]</Repealed></MarginalNote>"
    "</Section>"
    "</Body>"
    "<Schedule><ScheduleFormHeading><Label>SCHEDULE II</Label></ScheduleFormHeading>"
    # a class with children, one of them repealed -> live class
    "<Heading>CLASS 7</Heading>"
    "<Provision><Text>Invented class words.</Text><Paragraph><Label>(a)</Label>"
    "<Text><Repealed>[Repealed, 2015, c. 2, s. 2]</Repealed></Text></Paragraph></Provision>"
    # a notice-only class -> repealed
    "<Heading>CLASS 9</Heading>"
    "<Provision><Text><Repealed>[Repealed, 2017, c. 7, s. 8]</Repealed></Text></Provision>"
    "</Schedule>"
    "</Statute>"
)


def _check_repeal_flag() -> list[bool]:
    """A section is repealed only when its whole content is the notice (Rule 1).

    The fault, found on the official Income Tax Act and Regulations files: a section with
    no Subsection and a Repealed mark ANYWHERE inside was flagged whole, so sections made of
    paragraphs or definitions, with one repealed paragraph, were refused as quotes. Each
    case here is one shape from those files, in invented words.
    """
    parsed = parse_act(REPEAL_XML.encode("utf-8"))
    flagged = {row[0]: bool(row[7]) for row in parsed.provisions}
    return [
        _check("notice with a historical note is flagged", flagged["10"]),
        _check("notice with nothing else is flagged", flagged["11"]),
        _check("section of paragraphs, one repealed, is not flagged", not flagged["12"]),
        _check("section of subsections, one repealed, is not flagged", not flagged["13"]),
        _check("Text with a mark and live words is not flagged", not flagged["14"]),
        _check("notice split over lines is still flagged (whitespace ignored)", flagged["15"]),
        _check("section with a Definition is not flagged", not flagged["16"]),
        _check("mark only in the marginal note is not flagged", not flagged["17"]),
        _check("Schedule II class with children is not flagged", not flagged["Sch. II Class 7"]),
        _check("notice-only Schedule II class is flagged", flagged["Sch. II Class 9"]),
    ]


# Sections 2 and 3 each quote a whole section inside an amending provision (under
# ReadAsText), as the real files do. The first quoted label matches no real section; the
# second repeats the label of real section 1. The Schedule item quotes one too.
NESTED_XML = (
    '<Statute xmlns:lims="http://justice.gc.ca/lims" lims:current-date="2026-03-31">'
    "<Body>"
    "<Section><Label>1</Label><MarginalNote>First</MarginalNote><Text>Outer one.</Text></Section>"
    "<Section><Label>2</Label><Text>Amending lead-in.</Text>"
    "<Subsection><Label>(1)</Label><Text>Replace it with:</Text>"
    "<ReadAsText><Section><Label>“88</Label><Text>Quoted words.</Text></Section></ReadAsText>"
    "</Subsection></Section>"
    "<Section><Label>3</Label><Text>Outer three.</Text>"
    "<Subsection><Label>(1)</Label>"
    "<ReadAsText><Section><Label>1</Label><Text>Repeated label words.</Text></Section>"
    "</ReadAsText></Subsection></Section>"
    "<Section><Label>4</Label><Text>Outer four.</Text></Section>"
    "</Body>"
    "<Schedule><ScheduleFormHeading><Label>SCHEDULE I</Label></ScheduleFormHeading>"
    "<Section><Label>1</Label><Text>Item one.</Text><Subsection><Label>(1)</Label>"
    "<ReadAsText><Section><Label>7</Label><Text>Quoted item words.</Text></Section>"
    "</ReadAsText></Subsection></Section>"
    "</Schedule>"
    "</Statute>"
)

# The text block by block, in the order the walk meets the sections; label None = a quoted
# section, which is a block of its own straight after the section holding it. That is where
# its words have always been, and the stored text, its hash and every offset depend on it
# staying there.
NESTED_BLOCKS = [
    ("1", "1FirstOuter one."),
    ("2", "2Amending lead-in.(1)Replace it with:“88Quoted words."),
    (None, "“88Quoted words."),
    ("3", "3Outer three.(1)1Repeated label words."),
    (None, "1Repeated label words."),
    ("4", "4Outer four."),
    ("Sch. I s.1", "1Item one.(1)7Quoted item words."),
    (None, "7Quoted item words."),
]


def _check_nested_sections() -> list[bool]:
    """A Section quoted inside another section is not a section of the Act (Rule 2).

    The official files quote whole sections inside amending provisions. Walking every
    Section element indexed those as sections: one became a row labelled with a stray quote
    mark, another repeated a real label (and was only dropped by the duplicate-label rule).
    The expected text and offsets are built here from the invented strings above, not by
    calling the walk under test.
    """
    parsed = parse_act(NESTED_XML.encode("utf-8"))
    expected_text = "".join(block + "\n\n" for _, block in NESTED_BLOCKS)
    expected_rows: dict[str, tuple[int, int]] = {}
    block_of: dict[str, str] = {}
    cursor = 0
    for label, block in NESTED_BLOCKS:
        if label is not None:
            expected_rows[label] = (cursor, cursor + len(block))
            block_of[label] = block
        cursor += len(block) + 2
    labels = [row[0] for row in parsed.provisions]
    kept, dropped = drop_duplicate_labels(parsed.provisions)
    got_rows = {row[0]: (row[2], row[3]) for row in parsed.provisions}
    return [
        _check(
            "quoted sections get no row; the rows are exactly the real sections",
            labels == list(expected_rows),
            f"got {labels}",
        ),
        _check("no row for the quoted section with a stray label", "“88" not in labels),
        _check(
            "a quoted section repeating a real label leaves no duplicate to drop",
            dropped == [] and len(kept) == len(parsed.provisions),
            f"dropped {dropped}",
        ),
        _check(
            "quoted blocks are still blocks of their own in the document text",
            # Not just a substring: the enclosing section's block repeats these words, so
            # only the blank lines either side prove the standalone block was kept.
            "\n\n“88Quoted words.\n\n" in parsed.text
            and "\n\n1Repeated label words.\n\n" in parsed.text,
        ),
        _check(
            "document text is exactly the blocks, quoted ones included",
            parsed.text == expected_text,
        ),
        _check("every real section keeps its start and end", got_rows == expected_rows),
        _check(
            "every real section keeps its ordinal (its block's place in the text)",
            {row[0]: row[4] for row in parsed.provisions}
            == {lab: i for i, (lab, _) in enumerate(NESTED_BLOCKS) if lab is not None},
        ),
        _check(
            "each row's offsets index its own words",
            all(parsed.text[s:e] == block_of[lab] for lab, (s, e) in got_rows.items()),
        ),
    ]


# ---- pieces: every unit of a section is a row of its own -----------------------------------
#
# All of this runs on the invented Act in testdata/widget-act.xml, offline, in a temporary
# store. Its words are made up and its shapes are the ones the real Acts hold, so a rule that
# breaks on a real file has a case here that breaks too. Every expected string below was
# written out by hand from that file, never produced by the code under test.

PIECE_PROV = Provenance(source="widget", recorded_by="selftest", source_captured_at="2026-03-31")
WIDGET_PIECES = 82  # the whole Act: 12 section rows, 11 of them cut into pieces

# What piece_text must return for each place: label, own words, children below, indented.
PIECE_TEXTS = {
    ("1", "(1)(a)"): "(a) the widget is round, or",
    ("1", "(1)(b)(ii)(A)"): "(A) softly, or",
    ("1", "(1)(b)"): (
        "(b) the widget is blue and\n"
        "    (i) it hums, or\n"
        "    (ii) it glows\n"
        "        (A) softly, or\n"
        "        (B) brightly,\n"
        "    and the maker is told."
    ),
    ("1", "(1)"): (
        "(1) A maker shall tag each widget if\n"
        "    (a) the widget is round, or\n"
        "    (b) the widget is blue and\n"
        "        (i) it hums, or\n"
        "        (ii) it glows\n"
        "            (A) softly, or\n"
        "            (B) brightly,\n"
        "        and the maker is told.\n"
        "    and the tag shall stay on the widget."
    ),
    ("1", "(2)"): "(2) A spare widget is tagged only if\n    (a) it sits in a box.",
    ("1", "(2)(a)"): "(a) it sits in a box.",
    ("1", "(3)(b)"): "(b) it is painted green; or",
    ("1", "(1){continued#1}"): "and the tag shall stay on the widget.",
    ("2", '(1)"gadget"'): "gadget means a small widget.",
    ("2", '(1)"gadget"{dup#2}'): (
        "gadget means, in section 5,\n"
        "    (a) a widget with a handle; or\n"
        "    (b) a widget without one."
    ),
    ("2", '(1)"sprocket"(a)(ii)'): "(ii) quickly, and\n    (A) is oiled.",
    ("3", "(1)[C](b)nil"): "nil for the first line,",
    ("3", "(1)[C](b)nil{dup#3}"): "nil for the third line.",
    ("3", "(1){formula#1}"): "A + B - C",
    ("3", "(1){formula#1}{where}"): "where",
    ("3", "(2)[A](c.3)"): (
        "(c.3) if it is huge,\n    (i) two, for a round widget, and\n    (ii) nil, for any other."
    ),
    ("4", "(1)(b)"): "(b) [Repealed, 2019, c. 3, s. 4]",
    ("5", ""): "5 [Repealed, 2020, c. 1, s. 2]",
    ("7", "(1){quoted#1}"): "[Quoted heading]\n1 Quoted tag words.\n    (1) A quoted subsection.",
    ("8", "{unlabelled#2}"): "Another unlabelled paragraph.",
    ("9", "(1)(h)"): "(h) it is small, and\n    (i) it is inner;",
    ("9", "(1)(i)"): "(i) it is outer.",
    ("Sch. II Class 1", ""): (
        "Sch. II Class 1 Widgets not otherwise included, including\n"
        "    (a) a round widget;\n"
        "    (b) a blue widget."
    ),
    ("1", ""): (
        "(1) A maker shall tag each widget if\n"
        "    (a) the widget is round, or\n"
        "    (b) the widget is blue and\n"
        "        (i) it hums, or\n"
        "        (ii) it glows\n"
        "            (A) softly, or\n"
        "            (B) brightly,\n"
        "        and the maker is told.\n"
        "    and the tag shall stay on the widget.\n"
        "[Spare widgets]\n"
        "(2) A spare widget is tagged only if\n"
        "    (a) it sits in a box.\n"
        "(3) A widget is exempt if\n"
        "    (a) it is cracked;\n"
        "    (b) it is painted green; or\n"
        "    (c) it is lost."
    ),
}

# Places that are NOT rows. The old look-up answered "found" for places like these, with a
# neighbour's words; here each must simply not be there.
NOT_PLACES = [
    ("1", "(2)(b)"),  # (2) holds only (a)
    ("1", "(2)(c)"),
    ("1", "(1)(c)"),  # (1) holds (a) and (b)
    ("1", "(9)"),
    ("1", "(1)(z)"),
    ("1", "(1)(b)(ii)(C)"),  # a clause that is not there
    ("1", "(1)(b)(iii)"),
    ("3", "(2)(c.3)"),  # the place is under the formula letter: (2)[A](c.3)
    ("9", "(1)(h)(ii)"),
    ("2", '(1)"gadget"{dup#3}'),
    ("4", "(2)"),
    ("Sch. III s.1", ""),  # a schedule item: its insides are not cut into pieces
]

# The dates the file marks on a unit, and nowhere else. A piece with no date of its own has
# none; nothing is inherited from the section above it.
WIDGET_DATES = {
    ("1", ""): ("2020-01-01", "2025-05-05"),
    ("1", "(1)"): ("2021-02-02", None),
    ("2", ""): ("2020-01-01", "2024-04-04"),
    ("3", ""): ("2020-01-01", "2023-03-03"),
    ("4", ""): ("2020-01-01", "2022-02-02"),
    ("5", ""): ("2020-01-01", "2021-01-01"),
    ("6", ""): ("2020-01-01", "2021-01-01"),
    ("7", ""): ("2020-01-01", "2021-01-01"),
    ("8", ""): ("2020-01-01", "2021-01-01"),
    ("9", ""): ("2020-01-01", "2021-01-01"),
    ("Sch. II Class 1", ""): ("2018-06-21", None),
    ("Sch. II Class 2", ""): ("2018-06-21", None),
}

WIDGET_HEADINGS = {
    ("1", ""): "Tags on widgets",
    ("1", "(2)"): "Spare widgets",
    ("2", ""): "Definitions",
    ("3", ""): "Widget levy",
    ("4", ""): "Live words with repealed parts",
    ("5", ""): "Old rule",
    ("6", ""): "Mixed text",
    ("7", ""): "Amending rule",
    ("7", "(1){quoted#1}1"): "Quoted heading",
    ("8", ""): "Odd shapes",
    ("9", ""): "Order of letters",
    ("Sch. II Class 1", ""): "(4 per cent)",
    ("Sch. II Class 2", ""): "(6 per cent)",
}

# Repealed means only what the file marks: a Repealed element in the piece's own words, or a
# plain-text notice. (4)(1)(b) has the element, (4)(1)(c) the plain words; section 6 holds a
# notice AND live words, so it is not marked.
WIDGET_REPEALED = {("4", "(1)(b)"), ("4", "(1)(c)"), ("5", ""), ("Sch. II Class 2", "")}


def _piece_map(corpus, document_id: int) -> dict:
    """Every piece of a document by (section label, path), in the contract's own rows."""
    rows = corpus.conn.execute(
        "SELECT piece.*, provision.label AS section FROM piece"
        " JOIN provision ON provision.id = piece.provision_id"
        " WHERE piece.document_id=? ORDER BY piece.ordinal",
        (document_id,),
    )
    return {(row["section"], row["path"]): row for row in rows}


def _check_widget_ingest(corpus, doc, message: str, built) -> list[bool]:
    labels = [
        row["label"]
        for row in corpus.conn.execute(
            "SELECT label FROM provision WHERE document_id=? ORDER BY ordinal", (doc["id"],)
        )
    ]
    rerun = ingest(
        corpus, "widget", load_registry(corpus.registry_path)["widget"], WIDGET_XML.read_bytes()
    )
    return [
        _check(
            "every piece built is a row",
            len(_piece_map(corpus, doc["id"])) == len(built.pieces) == WIDGET_PIECES,
            f"{len(built.pieces)} built",
        ),
        _check(
            "quoted sections are no section of the Act: no row for them, one for the real ones",
            labels
            == [
                "1",
                "2",
                "3",
                "4",
                "5",
                "6",
                "7",
                "8",
                "9",
                "Sch. II Class 1",
                "Sch. II Class 2",
                "Sch. III s.1",
            ],
            f"got {labels}",
        ),
        _check(
            "a schedule item outside Schedule II has a row but no pieces",
            corpus.find_provision(doc["id"], "Sch. III s.1") is not None
            and corpus.list_piece_paths(doc["id"], "Sch. III s.1") == [],
        ),
        _check(
            "an element the walk has no case for is kept, counted and named",
            dict(built.unhandled) == {"Oddment": 1} and "UNHANDLED" in message,
            str(dict(built.unhandled)),
        ),
        _check(
            "re-running on the same file stores nothing new and does not refuse",
            "unchanged" in rerun
            and "pieces unchanged" in rerun
            and "REFUSED" not in rerun
            and len(_piece_map(corpus, doc["id"])) == WIDGET_PIECES,
            rerun[-60:],
        ),
    ]


def _check_places(corpus, doc_id: int) -> list[bool]:
    """A place that is a row returns its own words and nothing of its neighbour; a place that
    is not a row is not found."""
    out = []
    for (section, path), expected in PIECE_TEXTS.items():
        row = corpus.find_piece(doc_id, section, path)
        got = corpus.piece_text(row) if row is not None else None
        out.append(
            _check(f"words of {section}{path or ' (the section)'}", got == expected, f"got {got!r}")
        )
    for section, path in NOT_PLACES:
        out.append(
            _check(
                f"{section}{path} is not a place",
                corpus.find_piece(doc_id, section, path) is None,
            )
        )
    parent = corpus.find_piece(doc_id, "1", "(1)(b)")
    below = corpus.piece_children(parent) if parent is not None else []
    out.append(
        _check(
            "the pieces directly under (1)(b), in order",
            [row["path"] for row in below] == ["(1)(b)(i)", "(1)(b)(ii)", "(1)(b){continued#1}"],
        )
    )
    out.append(
        _check(
            "a place under a formula letter is a row at its full path",
            "(2)[A](c.3)" in corpus.list_piece_paths(doc_id, "3"),
        )
    )
    return out


def _check_tree(corpus, doc_id: int) -> list[bool]:
    """The numbers piece_text trusts: a piece and what is under it are exactly the rows from
    its ordinal to its last_ordinal, and every parent sits above its children."""
    rows = list(_piece_map(corpus, doc_id).values())
    by_id = {row["id"]: row for row in rows}
    under: dict[int, set[int]] = {row["id"]: set() for row in rows}
    for row in rows:
        up = row["parent_id"]
        while up is not None:
            under[up].add(row["ordinal"])
            up = by_id[up]["parent_id"]
    wrong_range = [
        f"{row['section']}{row['path']}"
        for row in rows
        if under[row["id"]] != set(range(row["ordinal"] + 1, row["last_ordinal"] + 1))
    ]
    wrong_parent = [
        f"{row['section']}{row['path']}"
        for row in rows
        if row["parent_id"] is not None
        and not (
            by_id[row["parent_id"]]["ordinal"] < row["ordinal"]
            and by_id[row["parent_id"]]["level"] == row["level"] - 1
            and by_id[row["parent_id"]]["provision_id"] == row["provision_id"]
        )
    ]
    # The tree read from the PATHS alone (the same rule piece_check applies to the real laws).
    # A flat tree keeps every number above and fails this one.
    path_of = {row["id"]: row["path"] for row in rows}
    misplaced_rows = [
        f"{row['section']}{row['path']}"
        for row in rows
        if misplaced(row["path"], None if row["parent_id"] is None else path_of[row["parent_id"]])
    ]
    several = [row for row in rows if len(path_segments(row["path"])) > 1]
    flat_rows = [
        row
        for row in rows
        if row["parent_id"] is not None and misplaced(row["path"], "" if row["level"] > 0 else None)
    ]
    return [
        _check(
            "path segments are cut as the grammar says",
            path_segments("(1)(b)[A](ix)") == ["(1)", "(b)", "[A]", "(ix)"]
            and path_segments('(1)"a (b)"(e)') == ["(1)", '"a (b)"', "(e)"]
            and path_segments("(4){continued#1}") == ["(4)", "{continued#1}"]
            and path_segments("(8) to (15)(a)") == ["(8) to (15)", "(a)"]
            and path_segments("{formula#1}{where}") == ["{formula#1}{where}"]
            and path_segments("") == [],
        ),
        _check(
            "every path begins with its parent's path; none with several segments hangs "
            "directly under its section",
            not misplaced_rows and len(several) >= 20,
            f"{len(several)} places with several segments; misplaced {misplaced_rows[:3]}",
        ),
        _check(
            "the same rule is RED for a tree with every piece put directly under its section",
            len(flat_rows) == len([r for r in several if r["level"] > 1]) > 0,
            f"{len(flat_rows)} flagged",
        ),
        _check(
            "a piece's subtree is exactly the run of rows ordinal..last_ordinal",
            not wrong_range,
            str(wrong_range[:3]),
        ),
        _check(
            "every parent is above its child, one level up, in the same section",
            not wrong_parent,
            str(wrong_parent[:3]),
        ),
        _check(
            "ordinals count 0.. across the whole document",
            [row["ordinal"] for row in rows] == list(range(len(rows))),
        ),
    ]


def _col(rows: dict, key: tuple[str, str], column: str):
    """One column of one piece, or a marker when the piece is not there (so a missing piece is
    a failed check, not a crash that hides the checks after it)."""
    return rows[key][column] if key in rows else "<no such piece>"


def _check_piece_columns(corpus, doc_id: int) -> list[bool]:
    """Headings, dates and the repeal flag sit on the piece that owns them, and only there."""
    rows = _piece_map(corpus, doc_id)
    headings = {key: row["heading"] for key, row in rows.items() if row["heading"]}
    dates = {
        key: (row["inforce_start"], row["last_amended"])
        for key, row in rows.items()
        if row["inforce_start"] or row["last_amended"]
    }
    repealed = {key for key, row in rows.items() if row["repealed"]}
    provision_flag = {
        row["label"]: row["repealed"]
        for row in corpus.conn.execute(
            "SELECT label, repealed FROM provision WHERE document_id=?", (doc_id,)
        )
    }
    disagree = [
        key
        for key, row in rows.items()
        if key[1] == "" and row["repealed"] != provision_flag[key[0]]
    ]
    dup_paths = sorted(path for (_sec, path) in rows if "{dup#" in path)
    return [
        _check(
            "a heading sits on its own piece and no other",
            headings == WIDGET_HEADINGS,
            str(headings),
        ),
        _check(
            "the subsection that has a note owns it; the one above and below do not",
            _col(rows, ("1", "(2)"), "heading") == "Spare widgets"
            and _col(rows, ("1", "(1)"), "heading") is None
            and _col(rows, ("1", "(3)"), "heading") is None,
        ),
        _check(
            "dates are the file's own, not inherited from the section above",
            dates == WIDGET_DATES,
            str(dates),
        ),
        _check(
            "a paragraph under a dated section has no date",
            _col(rows, ("1", "(1)(a)"), "inforce_start") is None
            and _col(rows, ("1", "(1)(a)"), "last_amended") is None,
        ),
        _check(
            "last_amended is on section pieces only",
            all(row["last_amended"] is None for row in rows.values() if row["level"] > 0),
        ),
        _check(
            "repealed is the file's mark, on the piece that holds it",
            repealed == WIDGET_REPEALED,
            str(sorted(repealed)),
        ),
        _check(
            "a repealed section has no piece below its own",
            corpus.list_piece_paths(doc_id, "5") == [""]
            and _col(rows, ("5", ""), "own_text").startswith("[Repealed"),
        ),
        _check(
            "a section with a notice AND live words is not marked, though its words begin with one",
            _col(rows, ("6", ""), "repealed") == 0
            and _col(rows, ("6", ""), "own_text").startswith("[Repealed"),
        ),
        _check(
            "every section's own piece agrees with its section row on repealed",
            not disagree,
            str(disagree),
        ),
        _check(
            "a repeat of a path gets {dup#2}, {dup#3}; the first keeps the bare path",
            dup_paths
            == [
                '(1)"gadget"{dup#2}',
                '(1)"gadget"{dup#2}(a)',
                '(1)"gadget"{dup#2}(b)',
                "(1)[C](b)nil{dup#2}",
                "(1)[C](b)nil{dup#3}",
            ]
            and ("2", '(1)"gadget"') in rows
            and ("3", "(1)[C](b)nil") in rows,
            str(dup_paths),
        ),
    ]


def _check_coverage_and_oracle(corpus, doc_id: int, parsed, root) -> list[bool]:
    """Two checks that do not trust the walk.

    COVERAGE: with every spacing character removed (U+200B and U+FEFF too), a section's pieces'
    own words, joined in ordinal order, equal the section's words with the subtrees of Label,
    MarginalNote, HistoricalNote, Heading, FormulaTerm and RelatedOrNotInForce taken out. It
    sees every word and is blind to nesting, labels and headings, which is why the second
    check exists.

    SECOND ORACLE: for every piece with an xml_id, its words, label and heading equal those of
    the element with that lims:id in the file. That reads the file, not the walk.
    """
    rows = _piece_map(corpus, doc_id)
    held = 0
    short = []
    for src in parsed.sections:
        own = "".join(row["own_text"] for key, row in rows.items() if key[0] == src.label)
        if compact(own) == coverage_words(src.node):
            held += 1
        else:
            short.append(src.label)
    found, repeated = elements_by_xml_id(root)
    checked = 0
    differ = []
    for key, row in rows.items():
        if not row["xml_id"]:
            continue
        el = found.get(row["xml_id"])
        checked += 1
        if (
            el is None
            or compact(row["own_text"]) != oracle_words(el)
            or compact(row["label"]) != oracle_label(el)
            or compact(row["heading"] or "") != oracle_heading(el)
        ):
            differ.append(key)
    return [
        _check(
            "coverage: own words in order equal the section's words (11 of 11 sections)",
            held == len(parsed.sections) == 11 and not short,
            f"{held} of {len(parsed.sections)}; failing {short}",
        ),
        _check("the file's lims:id values are unique", not repeated, str(repeated[:3])),
        _check(
            "second oracle: words, label and heading equal the element with that lims:id",
            checked >= 60 and not differ,
            f"{checked} pieces checked; differing {differ[:3]}",
        ),
    ]


def _with(pieces, at_section: str, at_path: str, **changes):
    """A copy of the batch with the piece at (at_section, at_path) changed."""
    return [
        dataclasses.replace(p, **changes) if (p.section, p.path) == (at_section, at_path) else p
        for p in pieces
    ]


def _refused_for(name: str, fn, saying: str) -> bool:
    """A refusal that fires for the RIGHT reason: the message must say `saying`."""
    try:
        fn()
    except RefusalError as exc:
        return _check(f"record_pieces refuses {name}", saying in str(exc), str(exc)[:70])
    return _check(f"record_pieces refuses {name}", False, "was ALLOWED")


def _check_record_pieces() -> list[bool]:
    """Every refusal, one case each, then the good batch, its provenance and the no-op."""
    raw = WIDGET_XML.read_bytes()
    parsed = parse_act(raw)
    kept, _ = drop_duplicate_labels(parsed.provisions)
    good = build_pieces(parsed.sections).pieces
    xml = Snapshot(currency_raw="2026-03-31", currency_iso="2026-03-31", source_format="xml")
    with tempfile.TemporaryDirectory() as raw_tmp:
        db, registry = _build_store(Path(raw_tmp))
        with CorpusContract(db, registry) as corpus:
            doc = corpus.record_document(
                "widget",
                "https://example.invalid/w",
                parsed.text,
                snapshot=xml,
                provenance=PIECE_PROV,
            )
            corpus.record_provisions(doc.row_id, kept, provenance=PIECE_PROV)
            html = corpus.record_document(
                "ita",
                "https://example.invalid/h",
                "1 (1) Words copied from a page.",
                snapshot=Snapshot(currency_raw="2026-03-31", currency_iso="2026-03-31"),
                provenance=PROV,
            )
            corpus.record_provisions(html.row_id, [("1", "", 0, 5, 0)], provenance=PROV)

            def put(batch, document_id=doc.row_id):
                return lambda: corpus.record_pieces(document_id, batch, provenance=PIECE_PROV)

            cases = [
                ("a document that is not XML", put(good, html.row_id), "official XML"),
                ("a document that does not exist", put(good, 999), "no document"),
                (
                    "a piece whose section is not a row of the document",
                    put(_with(good, "1", "(1)(a)", section="999")),
                    "is a row of this document",
                ),
                (
                    "a duplicate path",
                    # Both are leaves (nothing is below them), so no other refusal can fire
                    # first: take the path check away and this case is ALLOWED.
                    put(_with(good, "1", "(3)(b)", path="(3)(a)")),
                    "two pieces have this path",
                ),
                ("a duplicate ordinal", put(_with(good, "1", "(1)(a)", ordinal=1)), "used twice"),
                (
                    "a piece below the section with no parent",
                    put(_with(good, "1", "(1)", parent_path=None)),
                    "only a section's own piece",
                ),
                (
                    "a missing parent",
                    put(_with(good, "1", "(1)(a)", parent_path="(99)")),
                    "is not in the batch",
                ),
                (
                    "a parent with a larger ordinal",
                    put(_with(_with(good, "1", "(1)", ordinal=2), "1", "(1)(a)", ordinal=1)),
                    "comes after it",
                ),
                (
                    "a last_ordinal below the piece's own",
                    put(_with(good, "1", "(1)(a)", last_ordinal=1)),
                    "below its own ordinal",
                ),
                (
                    "a last_ordinal beyond the last descendant",
                    put(_with(good, "1", "(1)(a)", last_ordinal=3)),
                    "not the largest ordinal",
                ),
                (
                    "a last_ordinal that stops short of a descendant",
                    put(_with(good, "1", "(1)(b)", last_ordinal=7)),
                    "not the largest ordinal",
                ),
                (
                    "a section piece whose repealed differs from its row's",
                    put(_with(good, "5", "", repealed=0)),
                    "the section row says",
                ),
            ]
            out = [_refused_for(name, fn, saying) for name, fn, saying in cases]
            out.append(
                _check(
                    "refused batches left no piece and no provenance behind",
                    not corpus.has_pieces(doc.row_id)
                    and corpus.row_counts()["piece"] == 0
                    and corpus.provenance_for("piece", doc.row_id) == [],
                )
            )
            try:
                stored = corpus.record_pieces(doc.row_id, good, provenance=PIECE_PROV)
            except RefusalError as exc:
                return out + [_check("a good batch is stored whole", False, str(exc)[:80])]
            again = corpus.record_pieces(doc.row_id, good, provenance=PIECE_PROV)
            batch_rows = corpus.provenance_for("piece", doc.row_id)
            out += [
                _check(
                    "a good batch is stored whole",
                    stored == WIDGET_PIECES == corpus.row_counts()["piece"],
                    f"stored {stored}",
                ),
                _check(
                    "a second batch for the same document returns 0 and changes nothing",
                    again == 0 and corpus.row_counts()["piece"] == WIDGET_PIECES,
                ),
                _check(
                    "one provenance row for the batch, keyed ('piece', document id)",
                    len(batch_rows) == 1 and batch_rows[0]["recorded_by"] == "selftest",
                ),
                # Document 1 and provision 1 are both id 1 here: the batch row must not read as
                # the first section's provenance.
                _check(
                    "the batch row is not returned for the provision with the same id",
                    doc.row_id == 1 and len(corpus.provenance_for("provision", 1)) == 1,
                ),
            ]
    return out


def _check_refused_batch_leaves_no_document() -> list[bool]:
    """The document, its sections and its pieces are ONE transaction: if the pieces are
    refused the document goes too, so the look-up never meets a dated document with sections
    and no pieces."""
    raw = WIDGET_XML.read_bytes()
    with tempfile.TemporaryDirectory() as raw_tmp:
        db, registry = _build_store(Path(raw_tmp))
        entry = load_registry(registry)["widget"]
        with CorpusContract(db, registry) as corpus:

            def refuse(*_args, **_kwargs):
                raise RefusalError("planted refusal")

            corpus.record_pieces = refuse
            message = ingest(corpus, "widget", entry, raw)
            counts = corpus.row_counts()
            del corpus.record_pieces
            retry = ingest(corpus, "widget", entry, raw)
            return [
                _check(
                    "ingest reports a refused batch",
                    "REFUSED" in message and "planted refusal" in message,
                    message[:70],
                ),
                _check(
                    "a refused batch of pieces leaves no document, section or provenance behind",
                    counts["document"] == 0
                    and counts["provision"] == 0
                    and counts["provenance"] == 0,
                    str(counts),
                ),
                _check(
                    "the next ingest works (the failed transaction was closed)",
                    retry.startswith("widget: stored"),
                    retry[:60],
                ),
            ]


# ---- the look-up, end to end, on the invented Act -----------------------------------------
#
# lookup() takes the opened contract and the registry, so it runs here against a temporary
# store. Every sentence it may return is one of a fixed list (the panel prints `reason` as it
# is); the list below is written out here by hand and not read from lookup.py, so a sentence
# that drifts in the code is caught here.

REASON_PATTERNS = [
    r"Section .+ of .+ has no place .+\.",
    r"no provision labelled '.+' in .+",
    r"The stored copy of .+ is not cut into pieces, so a place inside a section cannot be"
    r" looked up\.",
    r"Places inside .+ of .+ are not held\.",
    r"The stored copy of .+ has no sections, so nothing in it can be looked up\.",
    r".+ Build the store with these tools to use it\.",
    # The two refusals the look-up has always had for a source that cannot be read at all.
    r"source '.+' is not in the legal-basis registry",
    r"no dated document ingested for '.+'",
    # A store or registry that is there but cannot be read, and a command line it cannot read.
    r"The store or its registry could not be read\. Build the store with these tools again\.",
    r"The look-up takes --source, --label and an optional --sub, each with one value\.",
]
# The same two, written out whole, for the checks that need the exact words.
REASON_DAMAGED = "The store or its registry could not be read. Build the store with these tools again."
REASON_BAD_ARGUMENTS = "The look-up takes --source, --label and an optional --sub, each with one value."
# Words a reason must never hold: it says where the store has nothing, never a verdict on the
# law, and never a time (a document's date is its own field, not a sentence).
FORBIDDEN_IN_REASON = (
    "legal illegal lawful unlawful valid invalid correct incorrect wrong right allowed"
    " forbidden prohibited compliant deductible taxable today yesterday tomorrow now"
    " currently recently soon ago second seconds minute minutes hour hours day days week"
    " weeks month months year years"
).split()


def _reason_is_a_template(reason: str) -> bool:
    # "legal-basis registry" is the name of the registry in today's sentence, not a verdict.
    words = set(re.findall(r"[a-z]+", reason.lower().replace("legal-basis registry", "")))
    fits = any(re.fullmatch(pattern, reason) for pattern in REASON_PATTERNS)
    return fits and not words & set(FORBIDDEN_IN_REASON)


def _run_lookup_main(argv: list[str], db: Path, registry: Path) -> tuple[int, dict, str]:
    """The command line's own path: the JSON it prints, and the exit code."""
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        code = lookup_main(argv, db_path=db, registry_path=registry)
    printed = out.getvalue()
    return code, json.loads(printed.strip().splitlines()[-1]), printed


def _check_lookup_places(corpus, registry: dict, doc) -> tuple[list[bool], list[dict]]:
    """Every real place answers with its own words; every invented place is refused."""
    name = "Widget Act (invented)"
    seen: list[dict] = []  # every answer, for the sentence check at the end

    def ask(label: str, sub: str | None = None) -> dict:
        answer = lookup_module.lookup(corpus, registry, "widget", label, sub)
        seen.append(answer)
        return answer

    out = []
    wrong_words, wrong_shape = [], []
    for (section, path), expected in PIECE_TEXTS.items():
        if not path:
            continue  # the section itself is asked with no --sub
        answer = ask(section, path)
        focus = answer.get("focus") or {}
        if focus.get("snippet") != expected:
            wrong_words.append(f"{section}{path}: {focus.get('snippet')!r}")
        if not (
            answer["found"] is True
            and focus.get("found") is True
            and focus.get("path") == path
            and focus.get("sub") == path
            and focus.get("truncated") is False
            and answer["label"] == section
        ):
            wrong_shape.append(f"{section}{path}")
    out.append(
        _check(
            "look-up: every real place answers with its own words and nothing of a neighbour",
            not wrong_words,
            "; ".join(wrong_words[:2]),
        )
    )
    out.append(
        _check(
            "look-up: a real place answers found, focus found, with its path, not cut",
            not wrong_shape,
            str(wrong_shape[:3]),
        )
    )

    one = ask("1", "(2)")
    out.append(
        _check(
            "look-up: a piece's own heading is focus.heading, the section's is heading",
            one["focus"]["heading"] == "Spare widgets" and one["heading"] == "Tags on widgets",
            f"{one['focus'].get('heading')!r} / {one.get('heading')!r}",
        )
    )
    out.append(
        _check(
            "look-up: the answer keeps every field the panel reads",
            all(
                key in one
                for key in (
                    "found sourceName citation officialUrl documentCurrency label heading"
                    " inforceStart lastAmended repealed text textLength focus"
                ).split()
            )
            and {"sub", "found", "snippet"} <= set(one["focus"])
            and one["sourceName"] == name
            and one["officialUrl"] == "https://example.invalid/widget-act"
            and one["documentCurrency"] == "2026-03-31"
            and one["textLength"] == len(one["text"])
            and one["text"].startswith("1 Tags on widgets (1) A maker shall tag"),
            str(sorted(one)),
        )
    )

    refused_wrong, refused_missing_header = [], []
    for section, path in NOT_PLACES:
        if not path:
            continue  # a schedule row's insides are the check further down
        answer = ask(section, path)
        said = f"Section {section} of {name} has no place {path}."
        if not (
            answer["found"] is False
            and answer["reason"] == said
            and answer["focus"]["found"] is False
            and "snippet" not in answer["focus"]
            and "text" not in answer
        ):
            refused_wrong.append(f"{section}{path}: {answer.get('reason')!r}")
        if not (
            answer.get("sectionFound") is True
            and answer.get("label") == section
            and answer.get("heading") == WIDGET_HEADINGS.get((section, ""))
            and answer.get("officialUrl") == "https://example.invalid/widget-act"
            and answer.get("documentCurrency") == "2026-03-31"
        ):
            refused_missing_header.append(f"{section}{path}")
    out.append(
        _check(
            "look-up: every invented place is refused with the first sentence, no words",
            not refused_wrong,
            "; ".join(refused_wrong[:2]),
        )
    )
    out.append(
        _check(
            "look-up: a refusal still names the section, its heading, address and date",
            not refused_missing_header,
            str(refused_missing_header[:3]),
        )
    )
    # Places that section 1 of the invented Act does not have, each asked outright.
    named = [("1", p) for p in ("(2)(b)", "(2)(c)", "(1)(c)", "(9)", "(1)(z)", "(1)(b)(ii)(C)")]
    out.append(
        _check(
            "look-up: (2)(b), (2)(c), (1)(c), (9), (1)(z) and a clause not there are refused",
            all(ask(s, p)["found"] is False for s, p in named),
        )
    )

    hinted = ask("3", "(2)(c.3)")
    out.append(
        _check(
            "look-up: a place under a formula letter is refused with the hint, never answered",
            hinted["found"] is False
            and hinted.get("didYouMean") == "(2)[A](c.3)"
            and "snippet" not in hinted["focus"],
            str(hinted.get("didYouMean")),
        )
    )
    handed = ask("3", "(2)[A](c.3)")
    out.append(
        _check(
            "look-up: the hinted place asked with its letter answers its own words",
            handed["found"] is True
            and handed["focus"]["snippet"] == PIECE_TEXTS[("3", "(2)[A](c.3)")],
        )
    )
    others = [
        a for a in seen if a["found"] is False and (a.get("focus") or {}).get("sub") != "(2)(c.3)"
    ]
    out.append(
        _check(
            "look-up: no hint is offered where no formula letter was left out",
            all("didYouMean" not in a for a in others),
        )
    )
    mean = lookup_module.did_you_mean
    out.append(
        _check(
            "look-up: a hint is offered only when exactly one place matches",
            mean(["(2)[A](c.3)"], "(2)(c.3)") == "(2)[A](c.3)"
            and mean(["(2)[A](c.3)", "(2)[B](c.3)"], "(2)(c.3)") is None
            and mean(["(2)(c.3)"], "(2)(c.3)") is None
            and mean(["(2)(a)"], "(2)(c.3)") is None,
        )
    )

    schedule = ask("Sch. III s.1", "(1)")
    out.append(
        _check(
            "look-up: a schedule row's insides are not held, said so (not 'no such place')",
            schedule["found"] is False
            and schedule["reason"] == f"Places inside Sch. III s.1 of {name} are not held."
            and schedule["sectionFound"] is True,
            str(schedule.get("reason")),
        )
    )

    # No --sub: the section row answers, as it always has, whatever its insides.
    whole = ask("1")
    stored = corpus.find_provision(doc["id"], "1")
    out.append(
        _check(
            "look-up: no --sub answers from the section row, focus none",
            whole["found"] is True
            and whole["focus"] is None
            and whole["text"] == corpus.provision_text(stored)
            and whole["lastAmended"] == "2025-05-05"
            and whole["repealed"] is False,
        )
    )
    out.append(
        _check(
            "look-up: a schedule row with no pieces still answers with no --sub",
            ask("Sch. III s.1")["found"] is True,
        )
    )
    out.append(
        _check(
            "look-up: a repealed section answers with the flag the file marks",
            ask("5")["repealed"] is True,
        )
    )
    missing = ask("77")
    out.append(
        _check(
            "look-up: a section that is not a row keeps today's sentence",
            missing["found"] is False
            and missing["reason"] == f"no provision labelled '77' in {name}"
            and "sectionFound" not in missing,
        )
    )
    unknown = lookup_module.lookup(corpus, registry, "nosuch", "1")
    seen.append(unknown)
    out.append(
        _check(
            "look-up: a source that is not registered keeps today's sentence",
            unknown["found"] is False
            and unknown["reason"] == "source 'nosuch' is not in the legal-basis registry",
        )
    )

    # The cap: a piece longer than SNIPPET_MAX is cut at it and says so.
    held = lookup_module.SNIPPET_MAX
    lookup_module.SNIPPET_MAX = 40
    try:
        cut = ask("1", "(1)")
    finally:
        lookup_module.SNIPPET_MAX = held
    out.append(
        _check(
            "look-up: a piece over the cap is cut at the cap and marked truncated",
            cut["focus"]["truncated"] is True
            and cut["focus"]["snippet"] == PIECE_TEXTS[("1", "(1)")][:40],
            str(len(cut["focus"]["snippet"])),
        )
    )
    return out, seen


def _check_lookup_exit_codes(db: Path, registry: Path) -> tuple[list[bool], list[dict]]:
    """The command line: what it prints and the exit code it ends with."""
    cases = [
        (["--source", "widget", "--label", "1", "--sub", "(1)(a)"], 0, True),
        (["--source", "widget", "--label", "1"], 0, True),
        (["--source", "widget", "--label", "1", "--sub", "(2)(b)"], 1, False),
        (["--source", "widget", "--label", "3", "--sub", "(2)(c.3)"], 1, False),
        (["--source", "widget", "--label", "77"], 1, False),
        (["--source", "nosuch", "--label", "1"], 1, False),
    ]
    answers, bad = [], []
    for args, want_code, want_found in cases:
        code, answer, printed = _run_lookup_main(args, db, registry)
        answers.append(answer)
        if code != want_code or answer["found"] is not want_found or not printed.isascii():
            bad.append(f"{args[2:]}: exit {code}, found {answer['found']}")
    out = [
        _check(
            "look-up command: exit 0 for a place found, 1 for every refusal, ASCII only",
            not bad,
            "; ".join(bad[:2]),
        )
    ]
    return out, answers


def _check_lookup_other_stores() -> tuple[list[bool], list[dict]]:
    """A copy with no pieces (an older HTML copy), and a store of the old shape."""
    out, answers = [], []
    with tempfile.TemporaryDirectory() as raw_tmp:
        db, registry = _build_store(Path(raw_tmp))
        reg = load_registry(registry)
        with CorpusContract(db, registry) as corpus:
            receipt = corpus.record_document(
                "ita",
                "https://example/ita",
                TEXT_V1,
                snapshot=Snapshot(currency_raw="2026-06-17", currency_iso="2026-06-17"),
                provenance=PROV,
            )
            corpus.record_provisions(
                receipt.row_id, [("85", "Rollover", 0, len(TEXT_V1), 0)], provenance=PROV
            )
            whole = lookup_module.lookup(corpus, reg, "ita", "85")
            inside = lookup_module.lookup(corpus, reg, "ita", "85", "(1)")
            answers += [whole, inside]
            out.append(
                _check(
                    "look-up: a copy with no pieces still answers with no --sub",
                    whole["found"] is True and whole["text"] == TEXT_V1,
                )
            )
            out.append(
                _check(
                    "look-up: a place inside a section of a copy with no pieces is not held",
                    inside["found"] is False
                    and inside["reason"]
                    == "The stored copy of Income Tax Act is not cut into pieces, so a place"
                    " inside a section cannot be looked up."
                    and inside["sectionFound"] is True,
                    str(inside.get("reason")),
                )
            )
        # A store of the old shape: the contract refuses to open it, and the look-up says so
        # and says what to do. Version 8 is the shape before the page date (migration 0009).
        conn = sqlite3.connect(db)
        conn.execute("PRAGMA user_version=8")
        conn.commit()
        conn.close()
        code, answer, _ = _run_lookup_main(
            ["--source", "ita", "--label", "85", "--sub", "(1)"], db, registry
        )
        answers.append(answer)
        out.append(
            _check(
                "look-up command: a store of the old shape is refused with what to do, exit 1",
                code == 1
                and answer["found"] is False
                and answer["reason"]
                == "store is schema v8, this contract speaks v9."
                " Build the store with these tools to use it.",
                str(answer.get("reason")),
            )
        )
    return out, answers


def _check_lookup_on_compact_file(raw: bytes) -> list[bool]:
    """The same places, asked of the same Act with no whitespace between its elements.

    The official files are written that way, so the stored text runs a label straight into its
    words ("(12)Notwithstanding"), which is the shape the old marker-walking look-up was
    written for and answered "found" on. The invented Act is indented, so on its own it would
    let that walk through. Squeezing the file makes this a check the old walk cannot pass: a
    real place must give its own words and an invented place must not be found.
    """
    squeezed = re.sub(rb">\s+<", b"><", raw)
    with tempfile.TemporaryDirectory() as raw_tmp:
        db, registry = _build_store(Path(raw_tmp))
        reg = load_registry(registry)
        with CorpusContract(db, registry) as corpus:
            message = ingest(corpus, "widget", reg["widget"], squeezed)
            doc = corpus.latest_document("widget")
            if doc is None:
                return [_check("the squeezed invented Act ingests", False, message[:90])]
            stored = corpus.provision_text(corpus.find_provision(doc["id"], "1"))
            wrong, found_but_absent = [], []
            for (section, path), expected in PIECE_TEXTS.items():
                if path:
                    got = lookup_module.lookup(corpus, reg, "widget", section, path)
                    if (got.get("focus") or {}).get("snippet") != expected:
                        wrong.append(f"{section}{path}")
            for section, path in NOT_PLACES:
                if path and lookup_module.lookup(corpus, reg, "widget", section, path)["found"]:
                    found_but_absent.append(f"{section}{path}")
            return [
                _check(
                    "look-up, file with no whitespace between elements: the text runs on, as in"
                    " the official files",
                    stored.startswith("1Tags on widgets(1)A maker shall tag"),
                    stored[:50],
                ),
                _check(
                    "look-up, same file: every real place still answers with its own words",
                    not wrong,
                    str(wrong[:3]),
                ),
                _check(
                    "look-up, same file: no invented place is found",
                    not found_but_absent,
                    str(found_but_absent[:3]),
                ),
            ]


def _check_lookup(corpus, db: Path, registry_path: Path, doc) -> list[bool]:
    registry = load_registry(registry_path)
    out, seen = _check_lookup_places(corpus, registry, doc)
    more, from_main = _check_lookup_exit_codes(db, registry_path)
    other, from_others = _check_lookup_other_stores()
    other += _check_lookup_on_compact_file(WIDGET_XML.read_bytes())
    reasons = [a["reason"] for a in seen + from_main + from_others if not a["found"]]
    stray = [r for r in reasons if not _reason_is_a_template(r)]
    return [
        *out,
        *more,
        *other,
        _check(
            "look-up: every reason it gave is one of the fixed sentences, with no verdict or time",
            len(reasons) >= 25 and not stray,
            f"{len(reasons)} reasons; stray: {stray[:2]}",
        ),
        _check(
            "look-up: the sentence check can fail (a verdict, a time, an invented sentence)",
            not _reason_is_a_template("Section 1 of the Widget Act is not valid.")
            and not _reason_is_a_template("Section 1 of the Widget Act has no place (2)(b) now.")
            and not _reason_is_a_template("Not found.")
            and _reason_is_a_template("Section 1 of the Widget Act has no place (2)(b)."),
        ),
    ]


def _check_cite_claims() -> list[bool]:
    """A claim for cite_check may name a place: the place starts at the first bracket."""
    import cite_check  # here, so the other checks never depend on it

    split = cite_check.split_claim
    controls = {(source, claim) for source, claim, _ in cite_check.CONTROLS}
    return [
        _check(
            "cite_check: a claim splits into the section label and the place",
            split("18(12)(a)") == ("18", "(12)(a)")
            and split("110.6") == ("110.6", "")
            and split("Sch. II Class 50") == ("Sch. II Class 50", "")
            and split('1(1)"gadget"') == ("1", '(1)"gadget"')
            and split("1100(2)[A](c.3)") == ("1100", "(2)[A](c.3)"),
        ),
        _check(
            "cite_check: the three invented places are among the controls that must not be found",
            {("ita", "18(12)(d)"), ("ita", "18(12)(a)(iii)"), ("ita", "13(7)(g)(iv)")} <= controls,
        ),
    ]


def _check_pieces() -> list[bool]:
    raw = WIDGET_XML.read_bytes()
    parsed = parse_act(raw)
    built = build_pieces(parsed.sections)
    out = [
        _check(
            "the invented Act holds exactly three paths that repeat",
            len(built.dups) == 3,
            str(built.dups),
        ),
    ]
    with tempfile.TemporaryDirectory() as raw_tmp:
        db, registry = _build_store(Path(raw_tmp))
        with CorpusContract(db, registry) as corpus:
            message = ingest(corpus, "widget", load_registry(registry)["widget"], raw)
            doc = corpus.latest_document("widget")
            out.append(
                _check(
                    "the invented Act ingests offline, from its bytes",
                    doc is not None
                    and message.startswith("widget: stored")
                    and "REFUSED" not in message,
                    message[:90],
                )
            )
            if doc is not None:  # a refused ingest leaves no document, so there is nothing to read
                out += _check_widget_ingest(corpus, doc, message, built)
                out += _check_places(corpus, doc["id"])
                out += _check_lookup(corpus, db, registry, doc)
                out += _check_tree(corpus, doc["id"])
                out += _check_piece_columns(corpus, doc["id"])
                out += _check_coverage_and_oracle(
                    corpus, doc["id"], parsed, ElementTree.fromstring(raw)
                )
    out += _check_record_pieces()
    out += _check_refused_batch_leaves_no_document()
    out += _check_cite_claims()
    return out


# ---- edge cases: the hunt of 2026-12-06 ---------------------------------------------------
#
# Each check below failed on the code before the fix. The XML here is invented, in the official
# files' element names, like testdata/widget-act.xml: every word is made up.

WIDGET_NAME = "Widget Act (invented)"
# A clean second section in every small Act below, so the document still has pieces and a place
# inside an uncut section is refused as "not held", not as "not cut into pieces".
CLEAN_SECTION = (
    "<Section><Label>2</Label><Subsection><Label>(1)</Label><Text>clean words</Text></Subsection></Section>"
)


def _small_act(sections: str, current: str = "2026-03-31") -> bytes:
    """A tiny invented Act: the given Section elements in a Body, dated `current`."""
    return (
        '<Statute xmlns:lims="http://justice.gc.ca/lims" lims:current-date="'
        + current
        + '"><Body>'
        + sections
        + "</Body></Statute>"
    ).encode("utf-8")


def _lookup_safely(argv: list[str], db: Path, registry: Path) -> tuple[int, list[str], str]:
    """The command line run as a caller meets it: exit code, stdout lines, stderr. Unlike
    _run_lookup_main it survives argparse's exit and a traceback, which are what is tested."""
    out, err = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        try:
            code = lookup_main(argv, db_path=db, registry_path=registry)
        except SystemExit as exc:  # argparse's own exit (2 for a usage error)
            code = exc.code if isinstance(exc.code, int) else 2
        except Exception as exc:  # a traceback is what a caller would have seen
            code = -1
            err.write(f"{type(exc).__name__}: {exc}")
    return code, out.getvalue().splitlines(), err.getvalue()


def _one_json_line(lines: list[str]) -> dict | None:
    """The answer, when stdout is exactly one line of JSON; None otherwise."""
    if len(lines) != 1:
        return None
    try:
        answer = json.loads(lines[0])
    except ValueError:
        return None
    return answer if isinstance(answer, dict) else None


def _widget_store(tmp: Path) -> tuple[Path, Path]:
    """A temporary store holding the invented Act, cut into pieces."""
    db, registry = _build_store(tmp)
    with CorpusContract(db, registry) as corpus:
        ingest(corpus, "widget", load_registry(registry)["widget"], WIDGET_XML.read_bytes())
    return db, registry


def _check_lookup_bad_arguments() -> tuple[list[bool], list[dict]]:
    """A value that starts with "-", and a command line the look-up cannot read: one line of
    JSON and exit 1, never argparse's usage message and exit 2."""
    cases = [
        (["--source", "widget", "--label", "1", "--sub", "-x"], f"Section 1 of {WIDGET_NAME} has no place -x."),
        (
            ["--source", "widget", "--label", "1", "--sub", "--help"],
            f"Section 1 of {WIDGET_NAME} has no place --help.",
        ),
        (["--source", "widget", "--label", "-x"], f"no provision labelled '-x' in {WIDGET_NAME}"),
        (["--source", "-widget", "--label", "1"], "source '-widget' is not in the legal-basis registry"),
        (["--source", "widget"], REASON_BAD_ARGUMENTS),
        (["--source", "widget", "--label"], REASON_BAD_ARGUMENTS),
        (["--source", "widget", "--label", "1", "--bogus", "2"], REASON_BAD_ARGUMENTS),
    ]
    answers, bad = [], []
    with tempfile.TemporaryDirectory() as raw_tmp:
        db, registry = _widget_store(Path(raw_tmp))
        for argv, reason in cases:
            code, lines, err = _lookup_safely(argv, db, registry)
            answer = _one_json_line(lines)
            if answer is not None:
                answers.append(answer)
            if code != 1 or answer is None or answer.get("found") is not False or answer.get("reason") != reason:
                bad.append(f"{argv[1:]}: exit {code}, {lines[:1] or err.strip()[-50:]}")
    return [
        _check(
            "look-up command: a value starting with '-', and arguments it cannot read, give one line"
            " of JSON and exit 1",
            not bad,
            "; ".join(bad[:2]),
        )
    ], answers


def _check_lookup_damaged_stores() -> tuple[list[bool], list[dict]]:
    """A store or registry that is there but cannot be read: one line of JSON, the fixed
    sentence, exit 1, never a traceback."""

    def garbage(db: Path, _registry: Path) -> None:
        db.write_bytes(b"these words are not a database at all")

    def cut_short(db: Path, _registry: Path) -> None:
        whole = db.read_bytes()
        db.write_bytes(whole[: len(whole) // 2])

    def a_folder(db: Path, _registry: Path) -> None:
        db.unlink()
        db.mkdir()

    def no_piece_table(db: Path, _registry: Path) -> None:
        conn = sqlite3.connect(db)
        conn.execute("DROP TABLE piece")  # user_version stays 9
        conn.commit()
        conn.close()

    def yaml_unclosed(_db: Path, registry: Path) -> None:
        registry.write_text("::: [unclosed", encoding="utf-8")

    def yaml_a_list(_db: Path, registry: Path) -> None:
        registry.write_text("- one\n- two\n", encoding="utf-8")

    def not_utf8(_db: Path, registry: Path) -> None:
        registry.write_bytes(b"\xff\xfe\x00 sources")

    damages = [garbage, cut_short, a_folder, no_piece_table, yaml_unclosed, yaml_a_list, not_utf8]
    answers, bad = [], []
    for damage in damages:
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as raw_tmp:
            db, registry = _widget_store(Path(raw_tmp))
            damage(db, registry)
            code, lines, err = _lookup_safely(
                ["--source", "widget", "--label", "1", "--sub", "(1)"], db, registry
            )
            answer = _one_json_line(lines)
            if answer is not None:
                answers.append(answer)
            if code != 1 or answer is None or answer.get("reason") != REASON_DAMAGED:
                bad.append(f"{damage.__name__}: exit {code}, {lines[:1] or err.strip()[-60:]}")
    return [
        _check(
            f"look-up command: a damaged store or registry ({len(damages)} kinds) gives the fixed"
            " sentence as one line of JSON, exit 1",
            not bad,
            "; ".join(bad[:2]),
        )
    ], answers


def _piece(section: str, path: str, parent: str | None, ordinal: int, last: int):
    return PieceRecord(
        section=section,
        path=path,
        parent_path=parent,
        ordinal=ordinal,
        last_ordinal=last,
        level=0 if parent is None else path.count("("),
        kind="section" if parent is None else "subsection",
        own_text=f"words {ordinal}",
    )


def _check_piece_ranges() -> tuple[list[bool], list[dict]]:
    """A piece of another branch inside a piece's ordinal range: refused when written, and
    refused when read from a store written before that refusal existed."""
    raw = WIDGET_XML.read_bytes()
    parsed = parse_act(raw)
    kept, _ = drop_duplicate_labels(parsed.provisions)
    xml = Snapshot(currency_raw="2026-03-31", currency_iso="2026-03-31", source_format="xml")
    # '(2)' hangs under the section but sits inside the range of '(1)'.
    same_section = [
        _piece("1", "", None, 1, 4),
        _piece("1", "(1)", "", 2, 4),
        _piece("1", "(2)", "", 3, 3),
        _piece("1", "(1)(a)", "(1)", 4, 4),
    ]
    # Section 2's own piece sits inside the range of section 1's.
    two_sections = [_piece("1", "", None, 1, 3), _piece("1", "(1)", "", 3, 3), _piece("2", "", None, 2, 2)]
    answers: list[dict] = []
    with tempfile.TemporaryDirectory() as raw_tmp:
        db, registry = _build_store(Path(raw_tmp))
        with CorpusContract(db, registry) as corpus:
            doc = corpus.record_document(
                "widget", "https://example.invalid/w", parsed.text, snapshot=xml, provenance=PIECE_PROV
            )
            corpus.record_provisions(doc.row_id, kept, provenance=PIECE_PROV)
            out = [
                _refused_for(
                    "a piece of another branch inside a piece's ordinal range",
                    lambda: corpus.record_pieces(doc.row_id, same_section, provenance=PIECE_PROV),
                    "is not under it",
                ),
                _refused_for(
                    "another section's piece inside a section's ordinal range",
                    lambda: corpus.record_pieces(doc.row_id, two_sections, provenance=PIECE_PROV),
                    "is not under it",
                ),
            ]
            out.append(
                _check("the two refused batches left no piece behind", corpus.row_counts()["piece"] == 0)
            )
            # A store written before the refusal: the same rows put in by hand. (Code without the
            # refusal has already stored them above, so they are only put in when absent.)
            section_id = corpus.find_provision(doc.row_id, "1")["id"]
            ids: dict[str, int] = {}
            for piece in same_section if corpus.row_counts()["piece"] == 0 else []:
                cursor = corpus.conn.execute(
                    "INSERT INTO piece (document_id, provision_id, path, parent_id, ordinal,"
                    " last_ordinal, level, kind, own_text, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
                    (
                        doc.row_id,
                        section_id,
                        piece.path,
                        ids.get(piece.parent_path) if piece.parent_path is not None else None,
                        piece.ordinal,
                        piece.last_ordinal,
                        piece.level,
                        piece.kind,
                        piece.own_text,
                        "2026-12-06",
                    ),
                )
                ids[piece.path] = int(cursor.lastrowid)
            try:
                corpus.piece_text(corpus.find_piece(doc.row_id, "1", "(1)"))
                read = "answered"
            except RefusalError:
                read = "refused"
            except Exception as exc:  # the crash this guards against
                read = type(exc).__name__
            out.append(
                _check(
                    "piece_text refuses a range that holds another branch's piece (an old store)",
                    read == "refused",
                    read,
                )
            )
        code, lines, err = _lookup_safely(["--source", "widget", "--label", "1", "--sub", "(1)"], db, registry)
        answer = _one_json_line(lines)
        if answer is not None:
            answers.append(answer)
        out.append(
            _check(
                "look-up command: that old store gives a refusal as one line of JSON, exit 1",
                code == 1
                and answer is not None
                and answer.get("found") is False
                and str(answer.get("reason", "")).endswith("Build the store with these tools to use it."),
                str(answer.get("reason") if answer else (lines[:1] or err.strip()[-60:])),
            )
        )
    return out, answers


def _ingest_small(raw: bytes) -> tuple[str, Path, Path, Path]:
    """Ingest an invented Act into a new temporary store (the caller removes the folder)."""
    tmp = Path(tempfile.mkdtemp())
    db, registry = _build_store(tmp)
    with CorpusContract(db, registry) as corpus:
        try:
            message = ingest(corpus, "widget", load_registry(registry)["widget"], raw)
        except Exception as exc:  # what the old code did with some of these files
            message = f"RAISED {type(exc).__name__}"
    return message, tmp, db, registry


def _check_coverage_gate() -> list[bool]:
    """Words a section's pieces would put out of order or lose: the section gets no pieces, is
    named by the ingest, and a place inside it is refused as not held. Words of an element with
    no case carry no label or note."""
    not_held = f"Places inside 1 of {WIDGET_NAME} are not held."
    shapes = {
        "words after a child unit": (
            "<Section><Label>1</Label><Subsection><Label>(1)</Label><Text>first words</Text>"
            "<Paragraph><Label>(a)</Label><Text>child words</Text></Paragraph>"
            "<Text>words after the child</Text></Subsection></Section>"
        ),
        "stray words between units": (
            "<Section><Label>1</Label><Subsection><Label>(1)</Label><Text>first words</Text>"
            "</Subsection>stray words here</Section>"
        ),
    }
    out = []
    for name, section in shapes.items():
        message, tmp, db, registry = _ingest_small(_small_act(section + CLEAN_SECTION))
        try:
            reg = load_registry(registry)
            with CorpusContract(db, registry) as corpus:
                doc = corpus.latest_document("widget")
                inside = lookup_module.lookup(corpus, reg, "widget", "1", "(1)") if doc else {}
                whole = lookup_module.lookup(corpus, reg, "widget", "1") if doc else {}
                clean = corpus.list_piece_paths(doc["id"], "2") if doc else []
            out.append(
                _check(
                    f"ingest, {name}: the section is named as not cut, gets no pieces, and a place"
                    " inside it is refused as not held",
                    "1 sections NOT CUT" in message
                    and inside.get("found") is False
                    and inside.get("reason") == not_held
                    and whole.get("found") is True
                    and clean == ["", "(1)"],
                    f"{message[-70:]} | {inside.get('reason')}",
                )
            )
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    # An element with no case, and a FormulaGroup child with no case, each with a label (and a
    # note): the words are kept without them, and the section's words still add up.
    odd = (
        "<Section><Label>1</Label><Text>lead words</Text>"
        "<Wrapper><Label>(q)</Label><MarginalNote>a note</MarginalNote><Text>wrapped words</Text></Wrapper>"
        "<FormulaGroup><Formula><FormulaText>A + B</FormulaText></Formula>"
        "<Oddity><Label>(k)</Label><Text>odd formula words</Text></Oddity></FormulaGroup></Section>"
    )
    raw = _small_act(odd + CLEAN_SECTION)
    message, tmp, db, registry = _ingest_small(raw)
    try:
        with CorpusContract(db, registry) as corpus:
            rows = [
                (row["kind"], row["label"], row["heading"], row["own_text"])
                for row in corpus.conn.execute(
                    "SELECT kind, label, heading, own_text FROM piece WHERE kind LIKE 'other:%' ORDER BY ordinal"
                )
            ]
            own = "".join(
                row["own_text"]
                for row in corpus.conn.execute(
                    "SELECT own_text FROM piece JOIN provision ON provision.id = piece.provision_id"
                    " WHERE provision.label='1' ORDER BY piece.ordinal"
                )
            )
        section_el = parse_act(raw).sections[0].node
        out += [
            _check(
                "an element with no case keeps its words without its label or note (label and note in"
                " their own columns)",
                rows
                == [
                    ("other:Wrapper", "(q)", "a note", "wrapped words"),
                    ("other:Oddity", "(k)", None, "odd formula words"),
                ],
                str(rows),
            ),
            _check(
                "coverage holds for that section, and the ingest cuts it",
                compact(own) == coverage_words(section_el) and "NOT CUT" not in message,
                f"{compact(own)!r} vs {coverage_words(section_el)!r}",
            ),
        ]
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return out


def _check_too_deep() -> list[bool]:
    """Nesting deep enough to exhaust Python's recursion: the law is refused by name, nothing is
    stored, nothing is raised. A moderately deep file is still cut."""
    def nested(depth: int) -> str:
        unit = "<Paragraph><Label>(a)</Label><Text>deep words</Text>"
        return "<Section><Label>1</Label>" + unit * depth + "</Paragraph>" * depth + "</Section>"

    out = []
    message, tmp, db, registry = _ingest_small(_small_act(nested(3000) + CLEAN_SECTION))
    try:
        with CorpusContract(db, registry) as corpus:
            counts = corpus.row_counts()
        out.append(
            _check(
                "ingest: a file nested 3,000 units deep is refused by name, with nothing stored",
                "REFUSED" in message
                and "too deeply" in message
                and counts["document"] == counts["provision"] == counts["piece"] == 0,
                f"{message[-70:]} {counts}",
            )
        )
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    message, tmp, db, registry = _ingest_small(_small_act(nested(40) + CLEAN_SECTION))
    shutil.rmtree(tmp, ignore_errors=True)
    out.append(
        _check(
            "ingest: a file nested 40 deep is still cut",
            message.startswith("widget: stored") and "NOT CUT" not in message,
            message[-70:],
        )
    )
    return out


def _check_currency_dates() -> list[bool]:
    """The currency date the file gives must be a calendar date, or the law is refused: a word
    such as "zzz" sorts after every year and would become the document the look-up serves."""
    out = []
    for value in ("zzz", "2026-13-45", "2026-02-30", "26-03-31"):
        message, tmp, db, registry = _ingest_small(_small_act(CLEAN_SECTION, current=value))
        try:
            with CorpusContract(db, registry) as corpus:
                documents = corpus.row_counts()["document"]
            out.append(
                _check(
                    f"ingest: currency date {value!r} is refused, with nothing stored",
                    "REFUSED" in message and "not a calendar date" in message and documents == 0,
                    message[-70:],
                )
            )
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
    message, tmp, db, registry = _ingest_small(_small_act(CLEAN_SECTION, current="2026-02-28T00:00:00"))
    try:
        with CorpusContract(db, registry) as corpus:
            latest = corpus.latest_document("widget")
        out.append(
            _check(
                "ingest: a real date (with a time after it) is stored as YYYY-MM-DD",
                latest is not None and latest["currency_iso"] == "2026-02-28",
                message[-60:],
            )
        )
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return out


def _check_edge_cases() -> list[bool]:
    out, answers = _check_lookup_bad_arguments()
    more, damaged = _check_lookup_damaged_stores()
    ranges, old_store = _check_piece_ranges()
    out += more + ranges
    half_loaded = _half_loaded_answers()
    reasons = [a["reason"] for a in answers + damaged + old_store + half_loaded if not a.get("found")]
    stray = [r for r in reasons if not _reason_is_a_template(r)]
    out.append(
        _check(
            "look-up: every reason in the edge cases is one of the fixed sentences",
            len(reasons) >= 15 and not stray,
            f"{len(reasons)} reasons; stray: {stray[:2]}",
        )
    )
    out += _check_coverage_gate()
    out += _check_too_deep()
    out += _check_currency_dates()
    return out


# --- C1: one build, two dates, honest exit codes ------------------------------------------
#
# Every check below runs inside _guarded, so on code that lacks what it tests (no build.py, no
# page_date, no run()) it is a named FAIL, not a crash that hides the other checks.

REASON_NO_PROVISIONS = "The stored copy of {name} has no sections, so nothing in it can be looked up."

# Two invented federal laws, an invented provincial one read from HTML, and an index that is
# registered as not ingestible. No address here is real: every read goes to _network below.
BUILD_REGISTRY_YAML = """sources:
  alpha:
    key: alpha
    name: Alpha Act (invented)
    kind: structure
    jurisdiction: CA
    urls:
      - https://example.invalid/alpha/
    currency_selector: "Act current to"
    xml_url: https://example.invalid/XML/alpha.xml
    xml_path: eng/acts/alpha.xml
    xml_id: A-1
  beta:
    key: beta
    name: Beta Regulations (invented)
    kind: structure
    jurisdiction: CA
    urls:
      - https://example.invalid/beta/
    currency_selector: "Regulations are current to"
    xml_url: https://example.invalid/XML/beta.xml
    xml_path: eng/regulations/beta.xml
    xml_id: "B.R.C., c. 2"
  province:
    key: province
    name: Provincial Act (invented)
    kind: structure
    jurisdiction: CA-AB
    urls:
      - https://example.invalid/province
    text_url: https://example.invalid/province/text
    currency_selector: "Current as of"
  index:
    key: index
    name: An index page (invented)
    kind: interpretation
    jurisdiction: CA
    urls:
      - https://example.invalid/index
    ingestible: false
"""
GITHUB = "https://raw.githubusercontent.com/justicecanada/laws-lois-xml/main/"
ALPHA_PAGE, BETA_PAGE = "https://example.invalid/alpha/", "https://example.invalid/beta/"
ALPHA_XML, BETA_XML = "https://example.invalid/XML/alpha.xml", "https://example.invalid/XML/beta.xml"
TWO_SECTIONS = (
    "<Section><Label>1</Label><Subsection><Label>(1)</Label><Text>first words</Text></Subsection>"
    "<Subsection><Label>(2)</Label><Text>second words</Text></Subsection></Section>" + CLEAN_SECTION
)


def _federal(sections: str, current: str, number: str, *, regulation: bool = False) -> bytes:
    """A small invented federal file that names itself, as the real ones do, in <Identification>:
    an Act by its consolidated number, a regulation by its instrument number."""
    if regulation:
        root, ident = "Regulation", f"<InstrumentNumber>{number}</InstrumentNumber>"
    else:
        root, ident = "Statute", f"<Chapter><ConsolidatedNumber>{number}</ConsolidatedNumber></Chapter>"
    return (
        f'<{root} xmlns:lims="http://justice.gc.ca/lims" lims:current-date="{current}">'
        f"<Identification><ShortTitle>Invented</ShortTitle>{ident}</Identification>"
        f"<Body>{sections}</Body></{root}>"
    ).encode("utf-8")


def _alpha(current: str = "2026-03-31", sections: str = TWO_SECTIONS) -> bytes:
    return _federal(sections, current, "A-1")


def _beta(current: str = "2026-04-30", sections: str = CLEAN_SECTION) -> bytes:
    return _federal(sections, current, "B.R.C., c. 2", regulation=True)

def _page(line: str) -> bytes:
    """An invented landing page with one "current to" line in it."""
    return f"<html><body><h1>Invented</h1><p>{line} and last amended on 2026-01-02</p></body></html>".encode()


class _FakeResponse:
    def __init__(self, body: bytes) -> None:
        self._body = body

    def read(self, n: int = -1) -> bytes:
        return self._body if n is None or n < 0 else self._body[:n]

    def __enter__(self) -> "_FakeResponse":
        return self

    def __exit__(self, *_exc: object) -> bool:
        return False


HEADERS_SENT: list[tuple[str, str]] = []


@contextlib.contextmanager
def _network(answers: dict):
    """Stands in for the network: each address answers bytes, raises, or (a list) answers in
    turn. Any other address fails as unreachable, so the selftest never reads the real one.
    Patches urllib itself, so old and new code are both caught by it."""
    real = urllib.request.urlopen
    asked: list[str] = []

    def fake(request, timeout=None):  # noqa: ARG001 -- same shape as urlopen
        url = getattr(request, "full_url", request)
        asked.append(url)
        # Every header every request carried, for the check that no contact address is sent (C2).
        HEADERS_SENT.extend(getattr(request, "header_items", lambda: [])())
        answer = answers.get(url, urllib.error.URLError("no network in the selftest"))
        if isinstance(answer, list):
            answer = answer.pop(0) if len(answer) > 1 else answer[0]
        if isinstance(answer, Exception):
            raise answer
        return _FakeResponse(answer)

    urllib.request.urlopen = fake
    try:
        yield asked
    finally:
        urllib.request.urlopen = real


def _guarded(name: str, fn) -> bool:
    """fn() -> (ok, detail). An exception is a FAIL with its name, never a crash."""
    try:
        ok, detail = fn()
    except Exception as exc:  # what the code before C1 does with most of these
        ok, detail = False, f"raised {type(exc).__name__}: {str(exc)[:80]}"
    return _check(name, ok, detail)


def _good_network(**changes) -> dict:
    """Both invented laws reachable on the site, their pages current to a date after the files'."""
    answers = {
        ALPHA_PAGE: _page("Act current to 2026-04-30"),
        BETA_PAGE: _page("Regulations are current to 2026-04-30"),
        ALPHA_XML: _alpha(),
        BETA_XML: _beta(),
    }
    answers.update(changes)
    return answers


def _run_build(tmp: Path, answers: dict, argv: list[str] | None = None, patch=None,
               registry_text: str = BUILD_REGISTRY_YAML):
    """Run build.py's build() against invented sources. (exit, printed lines, out path, asked)."""
    import build as build_module  # imported here: before C1 there is no build.py

    registry = tmp / "build-registry.yaml"
    registry.write_text(registry_text, encoding="utf-8")
    out = tmp / "built" / "law.db"
    out.parent.mkdir(exist_ok=True)
    opts = build_module.parse_args(["--out", str(out), *(argv or [])])
    lines: list[str] = []
    real = build_module.ingest_checked
    if patch is not None:
        build_module.ingest_checked = patch(real)
    try:
        with _network(answers) as asked:
            code = build_module.build(opts, registry_path=registry, say=lines.append)
    finally:
        build_module.ingest_checked = real
    return code, lines, out, asked


def _failed_cleanly(code: int, lines: list[str], out: Path, saying: str) -> tuple[bool, str]:
    """Exit 1, the reason named, nothing at the finished path, the store left as .failed."""
    failed = out.with_name(out.name + ".failed")
    partial = out.with_name(out.name + ".partial")
    ok = (
        code == 1
        and any(saying in line for line in lines)
        and not out.exists()
        and failed.exists()
        and not partial.exists()
    )
    named = [line for line in lines if saying in line] or lines[-3:]
    return ok, f"exit {code}, finished store there: {out.exists()}, .failed: {failed.exists()}; {named[:1]}"


def _in_tmp(fn):
    """Runs fn(tmp) in a fresh folder that is removed afterwards."""
    tmp = Path(tempfile.mkdtemp())
    try:
        return fn(tmp)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


_TIME_OF_DAY = re.compile(r"\b\d{1,2}:\d{2}\b|T\d{2}:\d{2}|recorded_?at", re.IGNORECASE)


def _check_build() -> list[bool]:
    out: list[bool] = []
    all_lines: list[str] = []

    def happy(tmp: Path):
        code, lines, built, _ = _run_build(tmp, _good_network())
        all_lines.extend(lines)
        reg = load_registry(tmp / "build-registry.yaml")
        with CorpusContract(built, tmp / "build-registry.yaml") as corpus:
            answer = lookup_module.lookup(corpus, reg, "alpha", "1", "(2)")
            prov = corpus.provenance_for("document", corpus.latest_document("alpha")["id"])
        alpha = next((line for line in lines if line.startswith("alpha:")), "")
        ok = (
            code == 0
            and built.exists()
            and not built.with_name("law.db.partial").exists()
            and not built.with_name("law.db.failed").exists()
            and "page date 2026-04-30 (read from the page before and after the file)" in alpha
            and "file date 2026-03-31" in alpha
            and "2 sections" in alpha
            and "file from laws-lois" not in alpha  # the invented site is not named as Justice's
            and ALPHA_XML in alpha
            and answer["found"] is True
            and answer["pageDate"] == "2026-04-30"
            and answer["fileDate"] == "2026-03-31"
            and answer["documentCurrency"] == "2026-03-31"
            and prov[0]["source_ref"] == ALPHA_XML
            and "own site" in (prov[0]["note"] or "")
            and "byte-identical" not in (prov[0]["note"] or "")
        )
        return ok, f"exit {code}; {alpha[:110]}"

    out.append(_guarded("build: every source stored, dated from its page; the look-up gives pageDate and"
                        " fileDate", lambda: _in_tmp(happy)))

    def left_out(tmp: Path):
        code, lines, _, _ = _run_build(tmp, _good_network())
        province = [line for line in lines if line.startswith("province:")]
        index = [line for line in lines if line.startswith("index:")]
        ok = code == 0 and province and "NOT BUILT" in province[0] and index and "not ingestible" in index[0]
        return bool(ok), f"{province[:1]} {index[:1]}"

    out.append(_guarded("build: the provincial (HTML) source is named as not built yet, not silently left out",
                        lambda: _in_tmp(left_out)))

    def existing(tmp: Path):
        target = tmp / "built" / "law.db"
        target.parent.mkdir()
        target.write_bytes(b"an earlier store")
        code, lines, _, asked = _run_build(tmp, _good_network())
        ok = code == 1 and target.read_bytes() == b"an earlier store" and not asked
        return ok, f"exit {code}, network reads {len(asked)}; {lines[:1]}"

    out.append(_guarded("build: refuses a path that exists, reads nothing, leaves the file as it was",
                        lambda: _in_tmp(existing)))

    def fallback(tmp: Path):
        answers = _good_network(
            **{ALPHA_XML: urllib.error.HTTPError(ALPHA_XML, 503, "unavailable", {}, None),
               GITHUB + "eng/acts/alpha.xml": _alpha()}
        )
        code, lines, built, _ = _run_build(tmp, answers)
        with CorpusContract(built, tmp / "build-registry.yaml") as corpus:
            prov = corpus.provenance_for("document", corpus.latest_document("alpha")["id"])
        note = prov[0]["note"] or ""
        alpha = next((line for line in lines if line.startswith("alpha:")), "")
        ok = (code == 0 and "GitHub copy" in alpha and prov[0]["source_ref"].startswith(GITHUB)
              and "GitHub copy" in note and "503" in note and "byte-identical" not in note)
        return ok, f"exit {code}; {note[:100]}"

    out.append(_guarded("build: the site fails, the GitHub copy is read, and provenance says so and why",
                        lambda: _in_tmp(fallback)))

    def dropped(tmp: Path):
        def patch(real):
            def skip_alpha(corpus, key, *args, **kwargs):
                if key == "alpha":
                    return True, "alpha: (planted) reported stored, and never written"
                return real(corpus, key, *args, **kwargs)
            return skip_alpha
        code, lines, built, _ = _run_build(tmp, _good_network(), patch=patch)
        all_lines.extend(lines)
        return _failed_cleanly(code, lines, built, "alpha: no dated document for it is in the store")

    out.append(_guarded("build (planted): a source dropped from the build is found missing, exit 1, .failed",
                        lambda: _in_tmp(dropped)))

    def no_date(tmp: Path):
        code, lines, built, _ = _run_build(tmp, _good_network(**{ALPHA_PAGE: _page("Act as published")}))
        all_lines.extend(lines)
        return _failed_cleanly(code, lines, built, "shows no 'Act current to' date")

    out.append(_guarded("build (planted): a page with no date fails the build, exit 1, .failed",
                        lambda: _in_tmp(no_date)))

    def moved(tmp: Path):
        pages = [_page("Act current to 2026-04-30"), _page("Act current to 2026-05-15")]
        code, lines, built, _ = _run_build(tmp, _good_network(**{ALPHA_PAGE: pages}))
        all_lines.extend(lines)
        return _failed_cleanly(code, lines, built, "changed while the file was read (before 2026-04-30,"
                                                   " after 2026-05-15)")

    out.append(_guarded("build (planted): the page's date differs before and after the file, exit 1",
                        lambda: _in_tmp(moved)))

    def later_file(tmp: Path):
        code, lines, built, _ = _run_build(
            tmp, _good_network(**{BETA_XML: _beta(current="2026-05-01")})
        )
        all_lines.extend(lines)
        return _failed_cleanly(code, lines, built, "beta: the file says current to 2026-05-01, later than"
                                                   " its page's 2026-04-30")

    out.append(_guarded("build (planted): a file dated after its page is refused, exit 1",
                        lambda: _in_tmp(later_file)))

    def unreachable(tmp: Path):
        code, lines, built, _ = _run_build(tmp, _good_network(**{ALPHA_XML: urllib.error.URLError("down")}))
        all_lines.extend(lines)
        ok, detail = _failed_cleanly(code, lines, built, "alpha: UNREACHABLE")
        named = [line for line in lines if "alpha: UNREACHABLE" in line]
        both = bool(named) and ALPHA_XML in named[0] and GITHUB + "eng/acts/alpha.xml" in named[0]
        return ok and both, detail

    out.append(_guarded("build: a file neither the site nor the GitHub copy gives fails, both named",
                        lambda: _in_tmp(unreachable)))

    def zero_sections(tmp: Path):
        code, lines, built, _ = _run_build(tmp, _good_network(**{BETA_XML: _beta(sections="")}))
        return _failed_cleanly(code, lines, built, "beta: parsed 0 sections")

    out.append(_guarded("build: a file of 0 sections fails the build by name", lambda: _in_tmp(zero_sections)))

    def saved(tmp: Path):
        folder = tmp / "private-folder"
        folder.mkdir()
        alpha_file = folder / "alpha-copy.xml"
        alpha_file.write_bytes(_alpha())
        beta_file = folder / "beta-copy.xml"
        beta_file.write_bytes(_beta())
        # Only beta's page may be read; nothing of alpha's, and neither file.
        answers = {BETA_PAGE: _page("Regulations are current to 2026-04-30")}
        code, lines, built, asked = _run_build(
            tmp, answers,
            ["--saved", f"alpha={alpha_file}", "--page-date", "alpha=2026-04-30", f"--saved=beta={beta_file}"],
        )
        with CorpusContract(built, tmp / "build-registry.yaml") as corpus:
            prov = corpus.provenance_for("document", corpus.latest_document("alpha")["id"])
        alpha = next((line for line in lines if line.startswith("alpha:")), "")
        beta = next((line for line in lines if line.startswith("beta:")), "")
        ok = (
            code == 0
            and asked == [BETA_PAGE]
            and "given on the command line" in alpha
            and "read from the page once" in beta
            and prov[0]["source_ref"] == "saved:alpha-copy.xml"
            and "private-folder" not in (prov[0]["note"] or "") + prov[0]["source_ref"]
        )
        return ok, f"exit {code}, read {asked}; {alpha[:80]}"

    out.append(_guarded("build --saved: no read of a saved file; its page date given or read once, and said",
                        lambda: _in_tmp(saved)))

    def keep(tmp: Path):
        kept = tmp / "kept"
        code, _lines, _, _ = _run_build(tmp, _good_network(), ["--keep", str(kept)])
        ok = code == 0 and (kept / "alpha.xml").read_bytes() == _alpha()
        return ok, f"exit {code}"

    out.append(_guarded("build --keep: writes the very bytes each law was built from", lambda: _in_tmp(keep)))

    def bad_command_lines():
        import build as build_module

        wrong = []
        for argv in (["--saved", "alpha=x.xml"], ["--out", "x.db", "--page-date", "alpha=2026-04-30"],
                     ["--out", "x.db", "--saved", "alpha=x", "--page-date", "alpha=2026-02-30"],
                     ["--out", "x.db", "--bogus"]):
            with contextlib.redirect_stderr(io.StringIO()):
                if build_module.main(argv) != 2:
                    wrong.append(argv)
        return not wrong, f"not exit 2: {wrong[:1]}"

    out.append(_guarded("build: a command line it cannot read exits 2 (no --out, a page date with no saved"
                        " file, a bad date, an unknown option)", bad_command_lines))

    def no_times():
        timed = [line for line in all_lines if _TIME_OF_DAY.search(line)]
        return bool(all_lines) and not timed, f"{len(all_lines)} lines; timed: {timed[:1]}"

    out.append(_guarded("build: nothing it prints holds a time of day or recorded_at (NO TIMES)", no_times))
    return out


def _planted_ingest(store):
    """A stand-in for ingest_checked that stores alpha its own way (store(corpus, page_date)) and
    reports it stored, so only the build's own end check can find what is missing."""

    def patch(real):
        def planted(corpus, key, *args, **kwargs):
            if key != "alpha":
                return real(corpus, key, *args, **kwargs)
            return store(real, corpus, key, args, kwargs)
        return planted

    return patch


def _bare_document(corpus, page_date: str) -> int:
    """An alpha document with a date and a page date, and nothing under it."""
    receipt = corpus.record_document(
        "alpha", ALPHA_XML, "1 (1) planted words",
        snapshot=Snapshot(currency_raw="2026-03-31", currency_iso="2026-03-31", source_format="xml",
                          page_date=page_date),
        provenance=PROV,
    )
    return receipt.row_id


def _check_build_end_check() -> list[bool]:
    """The build's last step reads each source back from the store. Each way a source can be
    half there must be named by that step itself, not by the ingest's report."""
    out: list[bool] = []

    def no_sections(real, corpus, key, args, kwargs):
        _bare_document(corpus, kwargs["page_date"])
        return True, "alpha: (planted) stored with no section rows"

    def no_pieces(real, corpus, key, args, kwargs):
        doc_id = _bare_document(corpus, kwargs["page_date"])
        corpus.record_provisions(doc_id, [("1", "planted", 0, 20, 0)], provenance=PROV)
        return True, "alpha: (planted) stored with section rows and no pieces"

    def no_page_date(real, corpus, key, args, kwargs):
        return real(corpus, key, *args, **{**kwargs, "page_date": ""})

    for name, store, saying in (
        ("a document with no section rows", no_sections, "alpha: its document has no section rows"),
        ("a document with sections and no pieces", no_pieces, "alpha: its document has no pieces"),
        ("a document stored with no page date", no_page_date, "alpha: its document carries no page date"),
    ):
        def case(tmp: Path, store=store, saying=saying):
            code, lines, built, _ = _run_build(tmp, _good_network(), patch=_planted_ingest(store))
            return _failed_cleanly(code, lines, built, saying)

        out.append(_guarded(f"build (planted): {name}, reported stored, is found by the end check, exit 1",
                            lambda case=case: _in_tmp(case)))
    return out


# What the real registry must say for each federal law: the Department's own file, and the number
# the file gives itself. A missing xml_url would fall back to the GitHub copy without a word.
FEDERAL_FILES = {"ita": "I-3.3", "cbca": "C-44", "itr": "C.R.C., c. 945"}
JUSTICE_XML = "https://laws-lois.justice.gc.ca/eng/XML/"


def _check_real_registry() -> list[bool]:
    def reads():
        import build as build_module
        from corpus_contract import REGISTRY_PATH

        registry = load_registry(REGISTRY_PATH)
        wrong = []
        for key, number in FEDERAL_FILES.items():
            entry = registry.get(key) or {}
            url = entry.get("xml_url") or ""
            # The file on the site is named after the law's number ("C.R.C.,_c._945.xml").
            if url != JUSTICE_XML + number.replace(" ", "_") + ".xml":
                wrong.append(f"{key}: xml_url {url!r}")
            if str(entry.get("xml_id", "")) != number:
                wrong.append(f"{key}: xml_id {entry.get('xml_id')!r}")
            if not str(entry.get("xml_path", "")).endswith("/" + url.rsplit("/", 1)[-1]):
                wrong.append(f"{key}: xml_path {entry.get('xml_path')!r} is not the same file")
            if build_module.check_entry(key, entry):
                wrong.append(f"{key}: {build_module.check_entry(key, entry)}")
        built = sorted(build_module.xml_sources(registry))
        if built != sorted(FEDERAL_FILES):
            wrong.append(f"the build reads {built}")
        return not wrong, "; ".join(wrong)[:150]

    return [_guarded("registry: each federal law has its xml_url on laws-lois.justice.gc.ca/eng/XML/ and the"
                     " xml_id its file names itself by", reads)]


def _check_build_identity_and_cleanup() -> list[bool]:
    out: list[bool] = []

    def swapped(tmp: Path):
        # The site answers alpha's address with beta's file: a wrong law, not a wrong date.
        code, lines, built, _ = _run_build(tmp, _good_network(**{ALPHA_XML: _beta()}))
        return _failed_cleanly(code, lines, built, "alpha: the file is not Alpha Act (invented): its"
                                                   " Identification names B.R.C., c. 2")

    out.append(_guarded("build (planted): another law's file under a key is refused by name, exit 1",
                        lambda: _in_tmp(swapped)))

    def twice(tmp: Path):
        alpha_file = tmp / "alpha-copy.xml"
        alpha_file.write_bytes(_alpha())
        argv = ["--saved", f"alpha={alpha_file}", "--page-date", "alpha=2026-04-30",
                "--saved", f"beta={alpha_file}", "--page-date", "beta=2026-04-30"]
        code, lines, built, _ = _run_build(tmp, {}, argv)
        return _failed_cleanly(code, lines, built, "beta: the file is not Beta Regulations (invented): its"
                                                   " Identification names A-1")

    out.append(_guarded("build --saved (planted): one law's file given for two keys is refused for the other",
                        lambda: _in_tmp(twice)))

    def nameless(tmp: Path):
        code, lines, built, _ = _run_build(tmp, _good_network(**{ALPHA_XML: _small_act(TWO_SECTIONS)}))
        return _failed_cleanly(code, lines, built, "alpha: the file is not Alpha Act (invented): its"
                                                   " Identification names no number")

    out.append(_guarded("build (planted): a file that names no number is refused", lambda: _in_tmp(nameless)))

    def entry_without(field_line: str, saying: str):
        def case(tmp: Path):
            text = BUILD_REGISTRY_YAML.replace(field_line, "")
            code, lines, built, asked = _run_build(tmp, _good_network(), registry_text=text)
            ok, detail = _failed_cleanly(code, lines, built, saying)
            return ok and BETA_XML not in asked and GITHUB + "eng/regulations/beta.xml" not in asked, detail
        return case

    out.append(_guarded("build (planted): an entry with no xml_url is refused before any read, not read from"
                        " GitHub", lambda: _in_tmp(entry_without(
                            "    xml_url: https://example.invalid/XML/beta.xml\n", "beta: no xml_url registered"))))
    out.append(_guarded("build (planted): an entry with no xml_id is refused before any read", lambda: _in_tmp(
        entry_without('    xml_id: "B.R.C., c. 2"\n', "beta: no xml_id registered"))))

    def stray_date(tmp: Path):
        # A "current to" line with no date, and a later date close by: never the date to cite.
        page = b"<html><body><p>Act current to the latest consolidation. Last amended on 2026-11-30.</p></body></html>"
        code, lines, built, _ = _run_build(tmp, _good_network(**{ALPHA_PAGE: page}))
        return _failed_cleanly(code, lines, built, "shows no 'Act current to' date")

    out.append(_guarded("build (planted): a 'current to' line with no date is refused, not read as a date"
                        " printed after it", lambda: _in_tmp(stray_date)))

    def two_dates(tmp: Path):
        page = (b"<html><body><p>Act current to 2026-04-30</p><p>Act current to 2026-09-01</p></body></html>")
        code, lines, built, _ = _run_build(tmp, _good_network(**{ALPHA_PAGE: page}))
        return _failed_cleanly(code, lines, built, "with 2 different dates (2026-04-30, 2026-09-01)")

    out.append(_guarded("build (planted): a page printing two different 'current to' dates is refused",
                        lambda: _in_tmp(two_dates)))

    def interrupted(tmp: Path):
        def patch(real):
            def stop(corpus, key, *args, **kwargs):
                if key == "beta":
                    raise KeyboardInterrupt
                return real(corpus, key, *args, **kwargs)
            return stop
        try:
            code, lines, built, _ = _run_build(tmp, _good_network(), patch=patch)
        except KeyboardInterrupt:
            return False, "Ctrl-C escaped build(): a traceback, and law.db.partial left behind"
        return _failed_cleanly(code, lines, built, "interrupted (Ctrl-C)")

    out.append(_guarded("build (planted): Ctrl-C mid-build is a named failure, set aside as .failed, exit 1",
                        lambda: _in_tmp(interrupted)))

    def failed_stuck(tmp: Path):
        # An old .failed that cannot be replaced (here a folder with a file in it).
        stuck = tmp / "built" / "law.db.failed"
        stuck.mkdir(parents=True)
        (stuck / "kept.txt").write_text("someone's", encoding="utf-8")
        code, lines, built, _ = _run_build(tmp, _good_network(**{ALPHA_PAGE: _page("Act as published")}))
        partial = built.with_name("law.db.partial")
        ok = (code == 1 and not built.exists() and not partial.exists()
              and any(line.startswith("FAILED") for line in lines)
              and any("could not be put at" in line and "removed" in line for line in lines)
              and (stuck / "kept.txt").exists())
        return ok, f"exit {code}, .partial left: {partial.exists()}; {lines[-1:]}"

    out.append(_guarded("build (planted): an old .failed that cannot be replaced: exit 1, reasons printed,"
                        " no .partial left to block the next build", lambda: _in_tmp(failed_stuck)))

    def rename_fails(tmp: Path):
        import build as build_module

        stuck = tmp / "built" / "law.db.failed"
        stuck.mkdir(parents=True)
        (stuck / "kept.txt").write_text("someone's", encoding="utf-8")
        class _NoRename:
            """build.py's view of os, with a rename that always fails; nothing else is touched."""

            def __getattr__(self, name):
                return getattr(real_os, name)

            @staticmethod
            def rename(*_args, **_kwargs):
                raise PermissionError(13, "Permission denied (planted)")

        real_os = build_module.os
        build_module.os = _NoRename()
        try:
            code, lines, built, _ = _run_build(tmp, _good_network())
        finally:
            build_module.os = real_os
        partial = built.with_name("law.db.partial")
        ok = (code == 1 and not built.exists() and not partial.exists()
              and any("could not be moved to" in line for line in lines))
        return ok, f"exit {code}, .partial left: {partial.exists()}; {lines[-1:]}"

    out.append(_guarded("build (planted): the finished store cannot be moved into place nor to .failed: exit 1,"
                        " no .partial left", lambda: _in_tmp(rename_fails)))
    return out


def _check_page_dates() -> list[bool]:
    import build as build_module

    out = []
    cases = [
        (_page("Act current to 2026-11-12"), "Act current to", "2026-11-12"),
        (_page("Regulations are current to\n  2026-11-12 "), "Regulations are current to", "2026-11-12"),
        (_page("Current as of September 02, 2026"), "Current as of", "2026-09-02"),
        (_page("Act current to 2026-13-45"), "Act current to", ""),
        (_page("Act last amended on 2026-06-18"), "Act current to", ""),
        (b"", "Act current to", ""),
        # No date of its own, then some other date nearby: not the page's date.
        (b"<p>Act current to the latest consolidation. Last amended on 2026-11-30.</p>", "Act current to", ""),
        (b"<p>Act current to 2026-04-30</p><p>Act current to 2026-09-01</p>", "Act current to", ""),
        (b"<p>Act current to 2026-04-30</p><p>Act current to 2026-04-30</p>", "Act current to", "2026-04-30"),
    ]
    wrong = [(c[1], c[2]) for c in cases if build_module.page_date_from_html(c[0], c[1])[0] != c[2]]
    out.append(_check("build: the page's date is read from its own line, and only a calendar date", not wrong,
                      str(wrong[:2])))
    return out


def _half_loaded_answers() -> list[dict]:
    """The look-up asked about a document stored with no section rows (for the reasons check)."""
    with tempfile.TemporaryDirectory() as raw_tmp:
        db, registry = _build_store(Path(raw_tmp))
        with CorpusContract(db, registry) as corpus:
            corpus.record_document(
                "ita", "https://example/ita", TEXT_V1,
                snapshot=Snapshot(currency_raw="2026-06-17", currency_iso="2026-06-17"), provenance=PROV,
            )
        code, answer, _ = _run_lookup_main(["--source", "ita", "--label", "85"], db, registry)
    answer["_exit"] = code
    return [answer]


def _check_lookup_dates_and_half_loaded() -> list[bool]:
    out = []

    def half_loaded():
        answer = _half_loaded_answers()[0]
        want = REASON_NO_PROVISIONS.format(name="Income Tax Act")
        return answer["_exit"] == 1 and answer["found"] is False and answer["reason"] == want, str(
            answer.get("reason"))

    out.append(_guarded("look-up (planted): a stored document with no section rows is refused with its own"
                        " reason, exit 1", half_loaded))

    def page_date_null():
        with tempfile.TemporaryDirectory() as raw_tmp:
            db, registry = _widget_store(Path(raw_tmp))
            code, answer, _ = _run_lookup_main(["--source", "widget", "--label", "1"], db, registry)
        ok = (code == 0 and "pageDate" in answer and answer["pageDate"] is None
              and answer["fileDate"] == answer["documentCurrency"] == "2026-03-31")
        return ok, f"pageDate {answer.get('pageDate', 'absent')!r}, fileDate {answer.get('fileDate', 'absent')!r}"

    out.append(_guarded("look-up: with no page read, pageDate is null (never the file's date); fileDate and"
                        " documentCurrency are the file's", page_date_null))

    def page_date_stored():
        with tempfile.TemporaryDirectory() as raw_tmp:
            db, registry = _build_store(Path(raw_tmp))
            with CorpusContract(db, registry) as corpus:
                # An XML document (C2: a document read from an HTML page has no file date of its own).
                receipt = corpus.record_document(
                    "ita", "https://example/ita", TEXT_V1,
                    snapshot=Snapshot(currency_raw="2026-06-17", currency_iso="2026-06-17", source_format="xml",
                                      page_date="2026-11-12"),
                    provenance=PROV,
                )
                corpus.record_provisions(receipt.row_id, [("85", "Rollover", 0, len(TEXT_V1), 0)], provenance=PROV)
                missing = lookup_module.lookup(corpus, load_registry(registry), "ita", "86")
            code, answer, _ = _run_lookup_main(["--source", "ita", "--label", "85"], db, registry)
        ok = (code == 0 and answer["pageDate"] == "2026-11-12" and answer["fileDate"] == "2026-06-17"
              and answer["documentCurrency"] == "2026-06-17" and missing.get("pageDate") == "2026-11-12")
        return ok, f"pageDate {answer.get('pageDate')!r}, fileDate {answer.get('fileDate')!r}"

    out.append(_guarded("look-up: the page's date and the file's are both carried, apart", page_date_stored))

    def new_store_v9():
        import new_store

        with tempfile.TemporaryDirectory() as raw_tmp:
            target = Path(raw_tmp) / "made.db"
            new_store.create(target)
            conn = sqlite3.connect(target)
            version = conn.execute("PRAGMA user_version").fetchone()[0]
            columns = [row[1] for row in conn.execute("PRAGMA table_info(document)")]
            conn.close()
        return version == 9 and "page_date" in columns, f"v{version}, page_date column: {'page_date' in columns}"

    out.append(_guarded("new_store: a new store is schema v9 with the page-date column", new_store_v9))
    return out


def _ingest_main(answers: dict, *, refuse_pieces: bool = False) -> tuple[int, str]:
    """ingest_xml.py's own main() on the invented widget, against a temporary store. (exit, output)."""
    import ingest_xml

    tmp = Path(tempfile.mkdtemp())
    try:
        db, registry = _build_store(tmp)

        class _Refusing(CorpusContract):
            def record_pieces(self, *_args, **_kwargs):
                raise RefusalError("(planted) the batch of pieces does not add up")

        contract_class = _Refusing if refuse_pieces else CorpusContract
        real_contract, real_registry, real_argv = ingest_xml.CorpusContract, ingest_xml.load_registry, sys.argv
        ingest_xml.CorpusContract = lambda *a, **k: contract_class(db, registry)
        ingest_xml.load_registry = lambda *a, **k: load_registry(registry)
        sys.argv = ["ingest_xml.py", "widget"]
        printed = io.StringIO()
        try:
            with _network(answers), contextlib.redirect_stdout(printed):
                code = ingest_xml.main()
        finally:
            ingest_xml.CorpusContract, ingest_xml.load_registry, sys.argv = real_contract, real_registry, real_argv
        return code, printed.getvalue().strip()
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def _check_ingest_exit_codes() -> list[bool]:
    widget_url = GITHUB + "eng/acts/W-1.xml"  # the selftest registry names only a GitHub path for it
    cases = [
        ("unreachable", {}, False, 1),
        ("a file that does not parse", {widget_url: b"<Statute><Body>"}, False, 1),
        ("0 sections", {widget_url: _small_act("")}, False, 1),
        ("a refused batch", {widget_url: WIDGET_XML.read_bytes()}, True, 1),
        ("a law stored", {widget_url: WIDGET_XML.read_bytes()}, False, 0),
    ]
    out = []
    for name, answers, refuse, want in cases:
        out.append(_guarded(
            f"ingest_xml.py: exit {want} for {name}",
            lambda answers=answers, refuse=refuse, want=want: (
                lambda result: (result[0] == want, f"exit {result[0]}: {result[1][-70:]}")
            )(_ingest_main(answers, refuse_pieces=refuse)),
        ))
    return out


def _check_same_fetch() -> list[bool]:
    """piece_check reads the file the way the build does: the site first, the GitHub copy after."""

    def site_first():
        import piece_check

        entry = {"xml_url": "https://example.invalid/XML/alpha.xml", "xml_path": "eng/acts/alpha.xml"}
        with _network({"https://example.invalid/XML/alpha.xml": b"<site/>"}) as asked:
            with contextlib.redirect_stdout(io.StringIO()):  # it names where it read from
                raw, why = piece_check._read_xml("alpha", entry, {})
        return raw == b"<site/>" and asked == ["https://example.invalid/XML/alpha.xml"], f"{raw!r} {why[:60]}"

    def no_claim():
        with tempfile.TemporaryDirectory() as raw_tmp:
            db, registry = _widget_store(Path(raw_tmp))
            with CorpusContract(db, registry) as corpus:
                prov = corpus.provenance_for("document", corpus.latest_document("widget")["id"])
        note = prov[0]["note"] or ""
        return "byte-identical" not in note and "not an official version" in note, note[:90]

    return [
        _guarded("piece_check: reads the file from the registry's xml_url first, as the build does", site_first),
        _guarded("ingest: provenance claims no byte-identical match it did not measure", no_claim),
    ]


def _check_workflow() -> list[bool]:
    """The workflow builds with build.py and still runs the checks after it."""
    path = Path(__file__).resolve().parents[3] / ".github" / "workflows" / "law-store.yml"

    def reads():
        text = path.read_text(encoding="utf-8")
        ok = ("contract/build.py --out" in text and "new_store.py" not in text and "ingest_xml.py" not in text
              and "cite_check.py" in text and "piece_check.py" in text)
        return ok, str(path.name)

    return [_guarded("workflow: builds the store with build.py, then runs cite_check and piece_check", reads)]


def _check_c1() -> list[bool]:
    out = _check_lookup_dates_and_half_loaded()
    out += _check_ingest_exit_codes()
    out += _check_same_fetch()
    try:
        out += _check_page_dates()
    except Exception as exc:  # before C1 there is no build module to read a page with
        out.append(_check("build: the page's date is read from its own line, and only a calendar date", False,
                          f"raised {type(exc).__name__}"))
    out += _check_build()
    out += _check_build_end_check()
    out += _check_build_identity_and_cleanup()
    out += _check_real_registry()
    out += _check_workflow()
    return out


# --- C2: Alberta's sections, and the notices ------------------------------------------------
#
# Like C1's, every check runs inside _guarded, and kings_printer and every new name is imported
# inside it: on the code before C2 each is a FAIL by its own name, never a crash that hides the rest.

KINGS_PRINTER_HTML = Path(__file__).resolve().parent.parent / "testdata" / "invented-kings-printer.html"
PRAIRIE_TEXT = "https://example.invalid/prairie/text"
PRAIRIE_LANDING = "https://example.invalid/prairie/landing"
BROWSER = "a person can open the page in DotAmi's own browser instead"

# The invented page's provincial Act read the King's Printer way, and a notice on alpha.
BUILD_REGISTRY_C2 = BUILD_REGISTRY_YAML.replace(
    "    xml_id: A-1\n",
    "    xml_id: A-1\n"
    "    notice:\n"
    "      title: Alpha Act\n"
    '      date_phrase: ", current to {page_date}"\n'
    '      template: "{title}{date_phrase}. An invented notice. The official version is at {page_url}."\n',
) + """  prairie:
    key: prairie
    name: Gadget Corporations Act (invented)
    operator: Invented King's Printer
    kind: structure
    jurisdiction: CA-AB
    urls:
      - https://example.invalid/prairie/landing
    text_url: https://example.invalid/prairie/text
    currency_selector: "Current as of"
    text_layout: kings-printer
    page_date_from: text_url
    pieces_required: false
    notice:
      title: Gadget Corporations Act
      template: "© Invented King's Printer, {year}. An invented closing line."
      year: null
"""

# The words the maintainer picked (FORGE 2026-11-15 lawyer questions, file 06, "Hand-over to the
# law-store build"), copied here by hand, so the registry's templates are checked against them and
# not against themselves. The en dash and the copyright sign are the real characters.
FEDERAL_NOTICE_PICKED = (
    "{title}, current to {date}. This is a reproduction, not an official version. Reproduced under the"
    " Reproduction of Federal Law Order (SI/97-5). The official version is at {url}. This reproduction is"
    " a copy of a work published by the Department of Justice Canada and has not been produced in"
    " affiliation with, or with the endorsement of, the Department of Justice Canada. Contains information"
    " licensed under the Open Government Licence – Canada."
)
ALBERTA_NOTICE_PICKED = (
    "© Alberta King's Printer, [year]. The official Statutes and Regulations should be consulted for"
    " all purposes of interpreting and applying the law."
)
FEDERAL_TITLES = {"ita": "Income Tax Act", "cbca": "Canada Business Corporations Act", "itr": "Income Tax Regulations"}
OGL_LINK = "https://open.canada.ca/en/open-government-licence-canada"


def _fixture() -> bytes:
    return KINGS_PRINTER_HTML.read_bytes()


def _c2_network(**changes) -> dict:
    """The two invented federal laws, and the invented provincial page, all reachable."""
    answers = _good_network(**{PRAIRIE_TEXT: _fixture()})
    answers.update(changes)
    return answers


def _refused_with(raw: bytes, saying: str) -> tuple[bool, str]:
    """kings_printer.read_page(raw) refuses, and its reason holds `saying`."""
    import kings_printer

    try:
        page = kings_printer.read_page(raw)
    except kings_printer.PageRefused as exc:
        return saying in str(exc), str(exc)[:110]
    return False, f"accepted: {len(page.provisions)} sections {[row[0] for row in page.provisions][:14]}"


def _planted(old: str, new: str) -> bytes:
    """The invented page with one thing changed. The change must be there to make."""
    text = _fixture().decode("utf-8")
    assert old in text, f"the fixture no longer holds {old[:50]!r}"
    return text.replace(old, new, 1).encode("utf-8")


def _rows(page) -> dict:
    return {row[0]: row for row in page.provisions}


def _check_kings_printer_parser() -> list[bool]:
    out: list[bool] = []

    def parses():
        import kings_printer

        page = kings_printer.read_page(_fixture())
        labels = [row[0] for row in page.provisions]
        want = ["1", "1.1", "2", "3", "4", "4.1", "5 to 12", "13", "14", "15 to 15.4", "15.5", "16"]
        ok = (labels == want and page.toc_labels == ["1", "1.1", "2", "3", "4", "4.1", "13", "14", "16"]
              and page.not_in_toc == ["5 to 12", "15 to 15.4", "15.5"]
              and page.date_text == "Current as of March 04, 2026")
        return ok, f"{labels}; not in contents {page.not_in_toc}"

    out.append(_guarded("King's Printer: sections found by class, numbers from their SectionNumber spans,"
                        " ranges as printed, the two-in-one contents entry read", parses))

    def words():
        import kings_printer

        page = kings_printer.read_page(_fixture())
        text, rows = page.text, _rows(page)
        first = text[rows["1"][2]:rows["1"][3]]
        last = text[rows["16"][2]:rows["16"][3]]
        four = text[rows["4"][2]:rows["4"][3]]
        ok = (
            text.startswith("GADGET CORPORATIONS ACT\nChapter G‑7\nTHE INVENTED ASSEMBLY")
            and "Table of Contents" not in text and "Invented Government" not in text and "©" not in text
            and " " not in text and " ," not in text and " ;" not in text
            and "a Sprocket Act, sprocket;" in first  # italic title, nbsp inside it, comma kept against it
            and first.startswith("1 In this Act,\n(a) “gadget” means")
            and "\n(k.1) “maker”" in first and "\nor\n" in first and "\n(B) polishes it." in first
            and first.endswith("RSA 2000 cG‑7 s1;2005 c8 s2; 2021 c18 s2")
            and last.endswith("(b) respecting spare gadgets.\n1996 c32 s1") and text.endswith("1996 c32 s1")
            and four.endswith("1981 cG‑15 s4") and "Transitional" not in four
        )
        return ok, f"s.16 ends {last[-30:]!r}; s.4 ends {four[-25:]!r}"

    out.append(_guarded("King's Printer: stored words as printed, one paragraph a line; no contents, no footer,"
                        " no Part title or next heading inside a section", words))

    def headings_and_repeals():
        import kings_printer

        rows = _rows(kings_printer.read_page(_fixture()))
        heads = {label: rows[label][1] for label in ("1", "4", "4.1", "5 to 12", "13", "15.5", "16")}
        repealed = {label for label, row in rows.items() if row[7]}
        ok = (heads == {"1": "Definitions", "4": "Spare gadgets in a box", "4.1": "Gadget notice", "5 to 12": "",
                        "13": "Copies of gadget records", "15.5": "", "16": "Regulations"}
              and repealed == {"5 to 12", "15 to 15.4", "15.5"}
              and all(row[5] is None and row[6] is None for row in rows.values()))
        return ok, f"headings {heads}; repealed {sorted(repealed)}"

    out.append(_guarded("King's Printer: '13(1) Repealed' then a live (2) is not repealed, '(3), (4) Repealed'"
                        " is not, a range is; headings from the Sidenote just before", headings_and_repeals))

    cases = [
        ("a section its table of contents lists, missing from the page (its heading, words and history"
         " line taken out)",
         _planted("<p class=Sidenote><span style='color:black'>Spare gadgets</span></p>\n\n"
                  "<p class=Section><span class=SectionNumber><span style='color:black'>3</span></span><span\n"
                  "style='color:black'>&nbsp;&nbsp;&nbsp;A maker may keep spare gadgets in a box.</span></p>\n\n"
                  "<p class=Citation><span style='color:black'>1981 cG&#8209;15 s3</span></p>\n", ""),
         "lists were not found: ['3']"),
        ("a section whose class was changed, so it is read into the section before it",
         _planted("<p class=Section><span class=SectionNumber><span style='color:black'>3</span>",
                  "<p class=Subsection><span class=SectionNumber><span style='color:black'>3</span>"),
         "a Subsection paragraph comes before any section"),
        ("a history line starting with a year, marked as a section",
         _planted("<p class=Citation><span style='color:black'>2005 c8 s3</span></p>",
                  "<p class=Section><span class=SectionNumber><span style='color:black'>2005</span></span>"
                  "<span> c8 s3</span></p>"),
         "do not rise: '2' comes after '2005'"),
        ("section numbers out of order",
         _planted("<span style='color:black'>13</span></span><b>", "<span style='color:black'>14.5</span></span><b>"),
         "do not rise: '14' comes after '14.5'"),
        ("a section number that is not a number or a range of numbers",
         _planted("<p class=Section><span class=SectionNumbernew><span style='color:black'>5</span>",
                  "<p class=Section><span class=SectionNumbernew><span style='color:black'>x5</span>"),
         "not a number or a range of numbers: 'x5 to 12'"),
        ("a paragraph class the parser does not know",
         _planted("<p class=andoror>", "<p class=Mystery>"), "class this parser does not know: 'Mystery'"),
        ("a Section paragraph with no number span",
         _planted("<p class=Section><span class=SectionNumber><span style='color:black'>16</span></span>",
                  "<p class=Section><span style='color:black'>16</span>"), "has no section number"),
        ("a page with no Act text (a challenge page answered with 200)",
         b"<html><body><p>Checking your browser before you go on.</p></body></html>", "no Act text"),
        # A copy cut at a paragraph boundary inside the last section: 16 is still found, so the
        # contents cannot tell; only the missing end of the Act's block and the footer can.
        ("a page cut short at a paragraph boundary inside its last section",
         _fixture()[: _fixture().rindex(b"<p class=Clause style='page-break-after:avoid'>")],
         "the page is not whole (the Act's block never closes)"),
        ("a page whose Act block closes but whose footer is gone",
         _fixture()[: _fixture().index(b'<div id="footer">')], "no page footer follows the Act"),
        ("a repealed section the contents does not list, its </p> missing (it would vanish)",
         _planted("2021 c18 s51.</span></p>", "2021 c18 s51.</span>"),
         "1 paragraph(s) of the Act have no closing </p>"),
        ("a live subsection with its </p> missing (its words would be dropped from section 2)",
         _planted("may still be read.</span></p>", "may still be read.</span>"),
         "have no closing </p>, so their words would be lost: ['(2) A tag described"),
        # Loosely decoded, the whole page in cp1252 happens to break the contents check; one quoted word
        # in cp1252 does not, and would store U+FFFD in section 1's words. Both must be refused as bytes.
        ("one quoted word in windows-1252 bytes (not UTF-8) inside section 1",
         _fixture().replace("“gadget”".encode("utf-8"), "“gadget”".encode("cp1252"), 1),
         "the page's bytes are not UTF-8"),
        ("the page's bytes in windows-1252 (its curly quotes are not UTF-8)",
         _fixture().decode("utf-8").encode("cp1252"),  # its hyphens are &#8209; entities, so all encode
         "the page's bytes are not UTF-8"),
    ]
    for name, raw, saying in cases:
        out.append(_guarded(f"King's Printer (planted): {name}, refused by name",
                            lambda raw=raw, saying=saying: _refused_with(raw, saying)))
    return out


def _check_alberta_build() -> list[bool]:
    out: list[bool] = []
    c2_lines: list[str] = []

    def happy(tmp: Path):
        del HEADERS_SENT[:]
        code, lines, built, asked = _run_build(tmp, _c2_network(), registry_text=BUILD_REGISTRY_C2)
        c2_lines.extend(lines)
        reg = load_registry(tmp / "build-registry.yaml")
        with CorpusContract(built, tmp / "build-registry.yaml") as corpus:
            doc = corpus.latest_document("prairie")

            def ask(label: str, sub: str | None = None) -> dict:
                return lookup_module.lookup(corpus, reg, "prairie", label, sub)

            thirteen, rng, gap, inside = ask("13"), ask("5 to 12"), ask("8"), ask("13", "(2)")
            alpha = lookup_module.lookup(corpus, reg, "alpha", "1")
            # The quote gate: words copied from the page match the stored words, comma and all.
            quoted = corpus.record_quote(doc["id"], "1", "a Sprocket Act, sprocket;", provenance=PROV)
        prairie = next((line for line in lines if line.startswith("prairie:")), "")
        ok = (
            code == 0 and built.exists()
            and asked.count(PRAIRIE_TEXT) == 1 and PRAIRIE_LANDING not in asked
            and "page date 2026-03-04 (read from the page, in the same read as the Act's words)" in prairie
            and "12 sections" in prairie and "no pieces (not cut for this source)" in prairie
            and any("found that it does not list: 5 to 12, 15 to 15.4, 15.5" in line for line in lines)
            and doc["source_format"] == "html" and doc["page_date"] == doc["currency_iso"] == "2026-03-04"
            and thirteen["found"] is True and thirteen["repealed"] is False and thirteen["fileDate"] is None
            and thirteen["pageDate"] == thirteen["documentCurrency"] == "2026-03-04"
            and thirteen["text"].startswith("13(1) Repealed") and thirteen["heading"] == "Copies of gadget records"
            and rng["found"] is True and rng["repealed"] is True and rng["heading"] is None
            and gap["found"] is False and gap["reason"] == "no provision labelled '8' in Gadget Corporations Act"
            " (invented)"
            and inside["found"] is False and inside["reason"].startswith("The stored copy of Gadget Corporations")
            and quoted.created
            and alpha["fileDate"] == "2026-03-31"
        )
        return ok, f"exit {code}; read {asked.count(PRAIRIE_TEXT)}x; {prairie[:100]}"

    out.append(_guarded("build: the provincial page read once, date and words from the same bytes, sections"
                        " stored with no pieces asked for; fileDate null, a range kept, a gap refused",
                        lambda: _in_tmp(happy)))

    def notices(tmp: Path):
        code, _lines, built, _ = _run_build(tmp, _c2_network(), registry_text=BUILD_REGISTRY_C2)
        reg = load_registry(tmp / "build-registry.yaml")
        with CorpusContract(built, tmp / "build-registry.yaml") as corpus:
            prairie = lookup_module.lookup(corpus, reg, "prairie", "16")
            place = lookup_module.lookup(corpus, reg, "alpha", "1", "(2)")
            refused = [lookup_module.lookup(corpus, reg, "alpha", "77"),
                       lookup_module.lookup(corpus, reg, "alpha", "1", "(9)"),
                       lookup_module.lookup(corpus, reg, "prairie", "8")]
        ok = (
            code == 0
            and prairie["notice"]["text"] == "© Invented King's Printer, [year]. An invented closing line."
            and prairie["noticeComplete"] is False and prairie["notice"]["pageUrl"] == PRAIRIE_LANDING
            and place["found"] is True
            and place["notice"]["text"] == "Alpha Act, current to 2026-04-30. An invented notice. The official"
            " version is at https://example.invalid/alpha/."
            and place["noticeComplete"] is True and place["notice"]["pageDate"] == "2026-04-30"
            and all("notice" not in a and "noticeComplete" not in a for a in refused)
        )
        return ok, f"{prairie.get('notice')}; complete {prairie.get('noticeComplete')}"

    out.append(_guarded("look-up: answers with words carry the filled notice and noticeComplete (false while the"
                        " year is a blank); refusals carry none", lambda: _in_tmp(notices)))

    fails = [
        ("403", urllib.error.HTTPError(PRAIRIE_TEXT, 403, "Forbidden", {}, None),
         "the site refused the read (HTTP 403)"),
        ("429", urllib.error.HTTPError(PRAIRIE_TEXT, 429, "Too Many Requests", {}, None), "(HTTP 429, too many"),
        ("a challenge page answered with 200", b"<html><body><p>Just a moment...</p></body></html>", "no Act text"),
        ("a read cut short (IncompleteRead)", http.client.IncompleteRead(b"<html>"), "cut short while it was read"),
        ("an unreachable site", urllib.error.URLError("down"), "the site could not be reached"),
    ]
    for name, answer, saying in fails:
        def case(tmp: Path, answer=answer, saying=saying):
            code, lines, built, asked = _run_build(tmp, _c2_network(**{PRAIRIE_TEXT: answer}),
                                                   registry_text=BUILD_REGISTRY_C2)
            c2_lines.extend(lines)
            ok, detail = _failed_cleanly(code, lines, built, saying)
            named = [line for line in lines if saying in line]
            apart = any(line.startswith("alpha: page date 2026-04-30") and "2 sections" in line for line in lines)
            summary = any("failed: prairie; stored and checked: alpha, beta" in line for line in lines)
            once = asked.count(PRAIRIE_TEXT) == 1
            return (ok and bool(named) and BROWSER in named[0] and apart and summary and once,
                    f"{detail}; read {asked.count(PRAIRIE_TEXT)}x; federal apart {apart}")

        out.append(_guarded(f"build (planted): Alberta-like page, {name}: named, the browser sentence, read once,"
                            " exit 1, the federal laws reported apart", lambda case=case: _in_tmp(case)))

    def federal_cut_short(tmp: Path):
        answers = _c2_network(**{ALPHA_XML: http.client.IncompleteRead(b"<Statute"),
                                 GITHUB + "eng/acts/alpha.xml": _alpha()})
        code, lines, built, _ = _run_build(tmp, answers, registry_text=BUILD_REGISTRY_C2)
        alpha = next((line for line in lines if line.startswith("alpha:")), "")
        return code == 0 and "GitHub copy" in alpha, f"exit {code}; {(alpha or lines[-1])[:100]}"

    out.append(_guarded("build (planted): a federal file cut short on the site falls back to its GitHub copy,"
                        " not a crash of the whole build", lambda: _in_tmp(federal_cut_short)))

    def skipped(tmp: Path):
        code, lines, built, asked = _run_build(tmp, _c2_network(), ["--skip", "prairie"],
                                               registry_text=BUILD_REGISTRY_C2)
        c2_lines.extend(lines)
        reg = load_registry(tmp / "build-registry.yaml")
        with CorpusContract(built, tmp / "build-registry.yaml") as corpus:
            answer = lookup_module.lookup(corpus, reg, "prairie", "1")
        ok = (code == 0 and PRAIRIE_TEXT not in asked and any(line.startswith("SKIPPED prairie (by --skip)")
                                                               for line in lines)
              and answer == {"found": False, "reason": "no dated document ingested for 'prairie'"}
              and "left out by --skip: prairie" in lines[-1])
        return ok, f"exit {code}; {lines[-1][-60:]}"

    out.append(_guarded("build --skip: the page is never read, SKIPPED is said, exit 0, and the look-up says no"
                        " document", lambda: _in_tmp(skipped)))

    def skip_typo(tmp: Path):
        code, lines, built, asked = _run_build(tmp, _c2_network(), ["--skip", "prairy"],
                                               registry_text=BUILD_REGISTRY_C2)
        return code == 2 and not asked and not built.exists(), f"exit {code}, reads {len(asked)}; {lines[:1]}"

    out.append(_guarded("build --skip with a key that is not registered: exit 2, nothing read",
                        lambda: _in_tmp(skip_typo)))

    def saved(tmp: Path):
        page = tmp / "prairie-copy.html"
        page.write_bytes(_fixture())
        code, lines, _, asked = _run_build(tmp, _good_network(), ["--saved", f"prairie={page}"],
                                           registry_text=BUILD_REGISTRY_C2)
        second = tmp / "second"
        second.mkdir()
        same, _, _, _ = _run_build(second, _good_network(),
                                   ["--saved", f"prairie={page}", "--page-date", "prairie=2026-03-04"],
                                   registry_text=BUILD_REGISTRY_C2)
        prairie = next((line for line in lines if line.startswith("prairie:")), "")
        ok = code == 0 and same == 0 and PRAIRIE_TEXT not in asked and "read from the saved page itself" in prairie
        return ok, f"exit {code}/{same}; {prairie[:90]}"

    out.append(_guarded("build --saved: a saved provincial page is read, not the site; its own date is kept",
                        lambda: _in_tmp(saved)))

    def saved_wrong_date(tmp: Path):
        page = tmp / "prairie-copy.html"
        page.write_bytes(_fixture())
        code, lines, built, _ = _run_build(tmp, _good_network(),
                                           ["--saved", f"prairie={page}", "--page-date", "prairie=2026-05-01"],
                                           registry_text=BUILD_REGISTRY_C2)
        return _failed_cleanly(code, lines, built, "--page-date gave 2026-05-01, but the saved page itself says"
                                                   " Current as of March 04, 2026 (2026-03-04)")

    out.append(_guarded("build --saved (planted): a typed page date that is not the saved page's own is refused",
                        lambda: _in_tmp(saved_wrong_date)))

    def no_rows(tmp: Path):
        import build as build_module

        def planted(corpus, key, entry, page, origin, page_date, printed):
            corpus.record_document(key, origin.url, page.text, snapshot=Snapshot(
                currency_raw=printed, currency_iso=page_date, source_format="html", page_date=page_date),
                provenance=PROV)
            return True, f"{key}: (planted) stored with no section rows"

        real = build_module.store_text_source
        build_module.store_text_source = planted
        try:
            code, lines, built, _ = _run_build(tmp, _c2_network(), registry_text=BUILD_REGISTRY_C2)
        finally:
            build_module.store_text_source = real
        return _failed_cleanly(code, lines, built, "prairie: its document has no section rows")

    out.append(_guarded("build (planted): a provincial store with no section rows, reported stored, is found by the"
                        " end check, exit 1", lambda: _in_tmp(no_rows)))

    def unknown_layout(tmp: Path):
        text = BUILD_REGISTRY_C2.replace("text_layout: kings-printer", "text_layout: kings-printr")
        code, lines, built, asked = _run_build(tmp, _c2_network(), registry_text=text)
        ok, detail = _failed_cleanly(code, lines, built, "text_layout 'kings-printr' is not one this build has")
        return ok and PRAIRIE_TEXT not in asked, detail

    out.append(_guarded("build (planted): a misspelt text_layout fails the source before any read, never 'not built'",
                        lambda: _in_tmp(unknown_layout)))

    def no_times():
        timed = [line for line in c2_lines if _TIME_OF_DAY.search(line)]
        return bool(c2_lines) and not timed, f"{len(c2_lines)} lines; timed: {timed[:1]}"

    out.append(_guarded("build (C2): nothing it prints holds a time of day or recorded_at (NO TIMES)", no_times))
    return out


def _header_is_clean(value: str) -> bool:
    """No contact address and no link in a request header."""
    return not any(mark in value for mark in ("@", "http", "+"))


def _check_headers() -> list[bool]:
    def sent():
        import fetch_document
        import ingest_xml

        values = [value for _name, value in HEADERS_SENT]
        agents = [ingest_xml.USER_AGENT, fetch_document.USER_AGENT]
        dirty = [v for v in values + agents if not _header_is_clean(v)]
        planted = _header_is_clean("dotami-law-store/0.1 (legal corpus; +https://example.invalid)")
        return bool(values) and not dirty and not planted, f"{len(values)} header values; dirty: {dirty[:1]}"

    return [_guarded("network: no request header holds '@', 'http' or '+' (no contact address), and the check"
                     " catches a planted one", sent)]


def _fill(registry: dict, key: str, page_date: str | None) -> tuple[dict | None, bool]:
    return lookup_module.notice_for(registry[key], {"page_date": page_date})


def _notices_match(registry: dict) -> tuple[bool, str]:
    wrong = []
    for key, title in FEDERAL_TITLES.items():
        notice, complete = _fill(registry, key, "2026-11-12")
        want = FEDERAL_NOTICE_PICKED.format(title=title, date="2026-11-12", url=registry[key]["urls"][0])
        if not notice or notice["text"] != want or not complete or notice.get("licenceUrl") != OGL_LINK:
            wrong.append(key)
    notice, complete = _fill(registry, "abca", "2026-09-02")
    if not notice or notice["text"] != ALBERTA_NOTICE_PICKED or complete:
        wrong.append("abca")
    return not wrong, f"not word for word: {wrong}"


def _check_notices_and_real_registry() -> list[bool]:
    from corpus_contract import REGISTRY_PATH

    out: list[bool] = []
    out.append(_guarded("registry: each notice, filled, is the picked words exactly (en dash, copyright sign);"
                        " Alberta's is marked not complete", lambda: _notices_match(load_registry(REGISTRY_PATH))))

    def planted_dash():
        with tempfile.TemporaryDirectory() as raw_tmp:
            copy = Path(raw_tmp) / "registry.yaml"
            copy.write_text(REGISTRY_PATH.read_text(encoding="utf-8").replace("Licence – Canada.",
                                                                              "Licence - Canada."), encoding="utf-8")
            ok, detail = _notices_match(load_registry(copy))
        return not ok, detail

    out.append(_guarded("registry (planted): a notice with a hyphen for its en dash is caught", planted_dash))

    def gaps():
        registry = load_registry(REGISTRY_PATH)
        no_date, complete = _fill(registry, "ita", None)
        dated_year = dict(registry["abca"], notice=dict(registry["abca"]["notice"], year=2026))
        with_year, year_complete = lookup_module.notice_for(dated_year, {"page_date": "2026-09-02"})
        ok = (no_date["text"].startswith("Income Tax Act. This is a reproduction") and "None" not in no_date["text"]
              and complete is False and no_date["pageDate"] is None
              and with_year["text"].startswith("© Alberta King's Printer, 2026.") and year_complete is True)
        return ok, f"{no_date['text'][:45]!r}, complete {complete}; with a year {year_complete}"

    out.append(_guarded("notice: no page date leaves the date phrase out and is not complete; a year, once"
                        " registered, completes Alberta's", gaps))

    def real_alberta():
        import build as build_module

        registry = load_registry(REGISTRY_PATH)
        entry = registry["abca"]
        ok = (sorted(build_module.buildable_sources(registry)) == ["abca", "cbca", "ita", "itr"]
              and build_module.is_text_source(entry) and not build_module.check_text_entry("abca", entry)
              and entry.get("pieces_required") is False and entry["notice"].get("year") is None)
        return ok, str(sorted(build_module.buildable_sources(registry)))

    out.append(_guarded("registry: the build reads the three federal laws and Alberta's page (kings-printer,"
                        " date from text_url, no pieces required)", real_alberta))

    def html_file_date():
        with tempfile.TemporaryDirectory() as raw_tmp:
            db, registry = _build_store(Path(raw_tmp))
            with CorpusContract(db, registry) as corpus:
                receipt = corpus.record_document(
                    "undateable", "https://example.invalid/act", "1 Invented words.",
                    snapshot=Snapshot(currency_raw="March 04, 2026", currency_iso="2026-03-04",
                                      page_date="2026-03-04"),
                    provenance=PROV,
                )
                corpus.record_provisions(receipt.row_id, [("1", "", 0, 17, 0)], provenance=PROV)
                answer = lookup_module.lookup(corpus, load_registry(registry), "undateable", "1")
        ok = answer["fileDate"] is None and answer["pageDate"] == answer["documentCurrency"] == "2026-03-04"
        return ok, f"fileDate {answer.get('fileDate')!r}, pageDate {answer.get('pageDate')!r}"

    out.append(_guarded("look-up: a document read from an HTML page has fileDate null (one page, one date)",
                        html_file_date))
    return out


def _check_workflow_c2() -> list[bool]:
    path = Path(__file__).resolve().parents[3] / ".github" / "workflows" / "law-store.yml"

    def reads():
        text = path.read_text(encoding="utf-8")
        pr_build = "build.py --out tools/law-store/law.db --skip abca" in text
        alberta = re.search(r"if: github\.event_name == 'push'\s+continue-on-error: true\s+run: python "
                            r"tools/law-store/contract/build\.py --out \S+ --skip ita --skip itr --skip cbca", text)
        return pr_build and bool(alberta), f"pull-request build skips abca: {pr_build}; Alberta step: {bool(alberta)}"

    return [_guarded("workflow: the checks' build skips Alberta; Alberta is its own step, on pushes only, that"
                     " cannot stop the checks", reads)]


def _check_output_survives_any_console() -> list[bool]:
    """run() prints the page's own characters (U+2011, curly quotes). On Windows, output piped or
    redirected is cp1252, which cannot print them, so run() must not fail on them."""
    errors = getattr(sys.stdout, "errors", None) or "strict"
    return [_check("selftest's output: a character the console cannot print is escaped, never a crash",
                   errors != "strict", f"stdout errors={errors!r}")]


def _check_c2() -> list[bool]:
    out = _check_output_survives_any_console()
    out += _check_kings_printer_parser()
    out += _check_alberta_build()
    out += _check_headers()
    out += _check_notices_and_real_registry()
    out += _check_workflow_c2()
    return out


# --- C3: the lock, the weekly freshness check, and the one issue -----------------------------
#
# Like C1's and C2's, every check runs inside _guarded and imports freshness, issue and lock inside it:
# on the code before C3 each is a FAIL by its own name, never a crash that hides the rest. The network
# is a stand-in (_web) that answers GET and HEAD with headers and streams its bodies, so a check can see
# how much of a page was read; the GitHub command is a stand-in too (testdata/fake_gh.py), put first on
# PATH, and a check refuses to run issue.py at all unless `gh` resolves to it.

# A Last-Modified with a time of day in it: it must never come back in anything printed or locked.
LM_ALPHA = "Tue, 05 May 2026 06:41:09 GMT"
LM_BETA = "Wed, 06 May 2026 07:12:30 GMT"
ETAG_ALPHA, ETAG_BETA = '"alpha-1"', '"beta-1"'


@dataclasses.dataclass
class _Answer:
    body: bytes = b""
    headers: dict = dataclasses.field(default_factory=dict)


class _StreamResponse:
    """A response read in parts, as a real one is: read(n) gives the next n bytes, and `served` counts them."""

    def __init__(self, answer: _Answer, method: str) -> None:
        import email.message

        self._body = b"" if method == "HEAD" else answer.body
        self.headers = email.message.Message()
        for name, value in answer.headers.items():
            self.headers[name] = value
        self.served = 0

    def read(self, n: int = -1) -> bytes:
        rest = self._body[self.served:]
        chunk = rest if n is None or n < 0 else rest[:n]
        self.served += len(chunk)
        return chunk

    def close(self) -> None:
        pass

    def __enter__(self) -> "_StreamResponse":
        return self

    def __exit__(self, *_exc: object) -> bool:
        return False


@contextlib.contextmanager
def _web(answers: dict):
    """Stands in for the network for C3. ``answers`` maps an address, or (METHOD, address), to an _Answer,
    bytes, or an exception. Any other address is unreachable. Yields (asked, responses): every
    (method, address) asked in order, and each response by address, to count the bytes served."""
    real = urllib.request.urlopen
    asked: list[tuple[str, str]] = []
    responses: dict[str, list[_StreamResponse]] = {}

    def fake(request, timeout=None):  # noqa: ARG001 -- same shape as urlopen
        url = getattr(request, "full_url", request)
        method = request.get_method() if hasattr(request, "get_method") else "GET"
        asked.append((method, url))
        HEADERS_SENT.extend(getattr(request, "header_items", lambda: [])())
        answer = answers.get((method, url), answers.get(url, urllib.error.URLError("no network in the selftest")))
        if isinstance(answer, list):
            answer = answer.pop(0) if len(answer) > 1 else answer[0]
        if isinstance(answer, Exception):
            raise answer
        if isinstance(answer, bytes):
            answer = _Answer(answer, {"Content-Length": str(len(answer))})
        response = _StreamResponse(answer, method)
        responses.setdefault(url, []).append(response)
        return response

    urllib.request.urlopen = fake
    try:
        yield asked, responses
    finally:
        urllib.request.urlopen = real


def _http_error(url: str, code: int) -> urllib.error.HTTPError:
    return urllib.error.HTTPError(url, code, "invented", {}, None)


def _xml_answer(raw: bytes, etag: str | None, last_modified: str | None) -> _Answer:
    headers = {"Content-Length": str(len(raw))}
    if etag:
        headers["ETag"] = etag
    if last_modified:
        headers["Last-Modified"] = last_modified
    return _Answer(raw, headers)


def _c3_network(changes: dict | None = None) -> dict:
    """The C2 sources, the two XML files with an ETag and Last-Modified, the provincial page with none
    (as the King's Printer sends none, 2026-12-07)."""
    answers = _c2_network()
    answers[ALPHA_XML] = _xml_answer(_alpha(), ETAG_ALPHA, LM_ALPHA)
    answers[BETA_XML] = _xml_answer(_beta(), ETAG_BETA, LM_BETA)
    answers[PRAIRIE_TEXT] = _Answer(_fixture(), {})  # chunked, no validators
    answers.update(changes or {})
    return answers


def _lock_build(tmp: Path, answers: dict, extra: list[str] | None = None):
    """build.py --write-lock against invented sources: (exit, lines, lock path, store path)."""
    import build as build_module

    registry = tmp / "build-registry.yaml"
    registry.write_text(BUILD_REGISTRY_C2, encoding="utf-8")
    out = tmp / "built" / "law.db"
    out.parent.mkdir(exist_ok=True)
    lock_path = tmp / "sources.lock.json"
    opts = build_module.parse_args(["--out", str(out), "--write-lock", str(lock_path), *(extra or [])])
    lines: list[str] = []
    with _web(answers):
        code = build_module.build(opts, registry_path=registry, say=lines.append)
    return code, lines, lock_path, out


def _fresh(tmp: Path, answers: dict, lock_path: Path):
    """freshness.main against invented sources: (exit, lines, json result, asked, responses)."""
    import freshness

    registry = tmp / "build-registry.yaml"
    registry.write_text(BUILD_REGISTRY_C2, encoding="utf-8")
    out_json = tmp / "freshness.json"
    if out_json.exists():
        out_json.unlink()
    lines: list[str] = []
    with _web(answers) as (asked, responses):
        code = freshness.main(["--lock", str(lock_path), "--registry", str(registry), "--json", str(out_json)],
                              say=lines.append)
    result = json.loads(out_json.read_text(encoding="utf-8")) if out_json.exists() else {}
    return code, lines, result, asked, responses


def _states(result: dict) -> dict:
    return {s["key"]: s["state"] for s in result.get("sources", [])}


def _with_lock(tmp: Path, change) -> Path:
    """A lock built from the good network, then changed by change(data) and written to a second file."""
    code, lines, lock_path, _out = _lock_build(tmp, _c3_network())
    if code != 0:
        raise AssertionError(f"the lock build failed: {lines[-3:]}")
    data = json.loads(lock_path.read_text(encoding="utf-8"))
    change(data)
    planted = tmp / "planted.lock.json"
    planted.write_text(json.dumps(data), encoding="utf-8")
    return planted


def _fresh_against(tmp: Path, answers: dict, change=lambda data: None):
    return _fresh(tmp, answers, _with_lock(tmp, change))


def _check_lock_build() -> list[bool]:
    import hashlib

    out: list[bool] = []

    def writes(tmp: Path):
        import lock

        code, lines, lock_path, built = _lock_build(tmp, _c3_network())
        text = lock_path.read_text(encoding="utf-8") if lock_path.exists() else ""
        data = lock.load(lock_path) if text else {}
        alpha, prairie = data.get("alpha", {}), data.get("prairie", {})
        ok = (
            code == 0 and built.exists() and sorted(data) == ["alpha", "beta", "prairie"]
            and alpha["file"]["sha256"] == hashlib.sha256(_alpha()).hexdigest()
            and alpha["file"]["length"] == len(_alpha()) and alpha["file"]["address"] == ALPHA_XML
            and alpha["file"]["etag"] == ETAG_ALPHA
            and alpha["file"]["last_modified"] == "sha256:" + hashlib.sha256(LM_ALPHA.encode()).hexdigest()
            and alpha["page"] == {"address": ALPHA_PAGE, "date": "2026-04-30"}
            and prairie["file"]["sha256"] == hashlib.sha256(_fixture()).hexdigest()
            and prairie["file"]["etag"] is None and prairie["file"]["last_modified"] is None
            and prairie["page"] == {"address": PRAIRIE_TEXT, "date": "2026-03-04"}
            and "06:41" not in text and not _TIME_OF_DAY.search(text)
            and any(line.startswith("LOCK written to") for line in lines)
        )
        return ok, f"exit {code}; keys {sorted(data)}; {lines[-1][:90] if lines else ''}"

    out.append(_guarded("build --write-lock: per source the page date and the file's address, ETag, Last-Modified"
                        " (a fingerprint, no time of day), length and sha256 of the bytes read",
                        lambda: _in_tmp(writes)))

    def refused_options():
        import build as build_module

        refused = []
        for extra in (["--saved", "alpha=x.xml"], ["--skip", "prairie"]):
            try:
                build_module.parse_args(["--out", "x.db", "--write-lock", "l.json", *extra])
            except build_module._BadCommandLine:  # noqa: SLF001
                refused.append(extra[0])
        # Alone it is read: before C3 the option itself is refused, so the two refusals above prove nothing.
        alone = build_module.parse_args(["--out", "x.db", "--write-lock", "l.json"])
        ok = refused == ["--saved", "--skip"] and str(getattr(alone, "write_lock", "")) == "l.json"
        return ok, f"refused: {refused}; alone: {getattr(alone, 'write_lock', None)}"

    out.append(_guarded("build --write-lock: refused with --saved or --skip (exit 2), so a lock always holds every"
                        " source as read from its site", refused_options))

    def github_copy(tmp: Path):
        import ingest_xml

        answers = _c3_network({ALPHA_XML: urllib.error.URLError("the site is down"),
                                 ingest_xml.RAW_BASE + "eng/acts/alpha.xml": _alpha()})
        code, lines, lock_path, built = _lock_build(tmp, answers)
        ok = (code == 1 and not lock_path.exists() and not built.exists()
              and any("--write-lock" in line and "not from" in line for line in lines))
        named = [line for line in lines if "--write-lock" in line]
        return ok, f"exit {code}; lock written: {lock_path.exists()}; {named[:1]}"

    out.append(_guarded("build --write-lock (planted): a file read from the GitHub copy fails the build, and no lock"
                        " is written", lambda: _in_tmp(github_copy)))
    return out


def _check_freshness_states() -> list[bool]:
    out: list[bool] = []
    printed: list[str] = []

    def same(tmp: Path):
        code, lines, lock_path, _ = _lock_build(tmp, _c3_network())
        code, lines, result, asked, responses = _fresh(tmp, _c3_network(), lock_path)
        printed.extend(lines)
        ok = (
            code == 0 and _states(result) == {"alpha": "SAME", "beta": "SAME", "prairie": "SAME"}
            and ("HEAD", ALPHA_XML) in asked and ("GET", ALPHA_XML) not in asked  # validators, not the bytes
            and ("GET", PRAIRIE_TEXT) in asked and ("GET", PRAIRIE_LANDING) not in asked
            and result.get("red") is False and lines[-1].startswith("FRESH")
        )
        return ok, f"exit {code}; {_states(result)}; {lines[-1] if lines else ''}"

    out.append(_guarded("freshness: SAME for every source against a lock just written; the XML files are not"
                        " downloaded when their validators match; Alberta's page read from text_url",
                        lambda: _in_tmp(same)))

    def same_by_hash(tmp: Path):
        bare = _c3_network({("HEAD", ALPHA_XML): _Answer(b"", {})})
        code, lines, result, asked, _ = _fresh_against(tmp, bare)
        alpha = next(s for s in result["sources"] if s["key"] == "alpha")
        ok = (code == 0 and alpha["state"] == "SAME" and alpha["file"] == "same (sha256)"
              and ("GET", ALPHA_XML) in asked)
        return ok, f"exit {code}; {alpha['state']} {alpha['file']}: {alpha['why'][:80]}"

    out.append(_guarded("freshness: validators missing on the site, so the file is read whole and its sha256"
                        " compared (SAME)", lambda: _in_tmp(same_by_hash)))

    def head_refused(tmp: Path):
        refuses = _c3_network({("HEAD", BETA_XML): _http_error(BETA_XML, 405)})
        code, lines, result, asked, _ = _fresh_against(tmp, refuses)
        return (code == 0 and _states(result)["beta"] == "SAME" and ("GET", BETA_XML) in asked,
                f"exit {code}; {_states(result)}")

    out.append(_guarded("freshness: a site that refuses HEAD (405) is read with GET and hashed",
                        lambda: _in_tmp(head_refused)))

    def page_date_only(tmp: Path):
        moved = _c3_network({ALPHA_PAGE: _page("Act current to 2026-05-15")})
        code, lines, result, _, _ = _fresh_against(tmp, moved)
        alpha = next((line for line in lines if line.startswith("alpha:")), "")
        ok = (code == 0 and _states(result)["alpha"] == "PAGE-DATE-ONLY" and result["red"] is False
              and "lock 2026-04-30, now 2026-05-15" in alpha and "not red" in alpha)
        return ok, f"exit {code}; {alpha[:110]}"

    out.append(_guarded("freshness: PAGE-DATE-ONLY when only the page's date moved (exit 0, both dates said)",
                        lambda: _in_tmp(page_date_only)))

    def moved_same_dates(tmp: Path):
        # The same page date and the same file date, other bytes: the case a date-only check misses.
        other = _alpha(sections=TWO_SECTIONS.replace("</Text>", " amended.</Text>", 1))
        changed = _c3_network({ALPHA_XML: _xml_answer(other, '"alpha-2"', LM_ALPHA)})
        code, lines, result, _, _ = _fresh_against(tmp, changed)
        alpha = next((line for line in lines if line.startswith("alpha:")), "")
        ok = (other != _alpha() and code == 1 and _states(result)["alpha"] == "MOVED" and result["red"] is True
              and "page date in the lock 2026-04-30, now 2026-04-30" in alpha and "sha256" in alpha)
        return ok, f"exit {code}; {alpha[:120]}"

    out.append(_guarded("freshness: MOVED (exit 1) for the same dates with different bytes, both page dates given",
                        lambda: _in_tmp(moved_same_dates)))

    def wrong_hash(tmp: Path):
        def plant(data):
            data["sources"]["prairie"]["file"]["sha256"] = "0" * 64

        code, lines, result, _, _ = _fresh_against(tmp, _c3_network(), plant)
        return code == 1 and _states(result)["prairie"] == "MOVED", f"exit {code}; {_states(result)}"

    out.append(_guarded("freshness (planted): a lock with a wrong hash for Alberta's page is MOVED (no validators to"
                        " vouch, so the page is hashed)", lambda: _in_tmp(wrong_hash)))

    def unreachable(tmp: Path):
        down = _c3_network({
            ALPHA_PAGE: _http_error(ALPHA_PAGE, 503),
            ("HEAD", BETA_XML): urllib.error.URLError("no route"),
            PRAIRIE_TEXT: _http_error(PRAIRIE_TEXT, 403),
        })
        code, lines, result, _, _ = _fresh_against(tmp, down)
        prairie = next((line for line in lines if line.startswith("prairie:")), "")
        ok = (code == 1 and set(_states(result).values()) == {"UNREACHABLE"} and "HTTP 403" in prairie)
        return ok, f"exit {code}; {_states(result)}; {prairie[:90]}"

    out.append(_guarded("freshness: UNREACHABLE (exit 1) for a page that fails, a file whose HEAD fails, and a 403",
                        lambda: _in_tmp(unreachable)))

    def no_date(tmp: Path):
        blank = _c3_network({ALPHA_PAGE: b"<html><body><p>Act current to the latest consolidation.</p></body></html>"})
        code, lines, result, _, _ = _fresh_against(tmp, blank)
        return code == 1 and _states(result)["alpha"] == "UNREACHABLE", f"exit {code}; {_states(result)}"

    out.append(_guarded("freshness (planted): a page with no date is red (UNREACHABLE), never SAME",
                        lambda: _in_tmp(no_date)))

    def not_in_lock(tmp: Path):
        def drop(data):
            del data["sources"]["beta"]
            data["sources"]["alpha"]["file"]["address"] = "https://example.invalid/old/alpha.xml"

        code, lines, result, asked, _ = _fresh_against(tmp, _c3_network(), drop)
        ok = (code == 1 and _states(result) == {"alpha": "NOT-IN-LOCK", "beta": "NOT-IN-LOCK", "prairie": "SAME"}
              and not [a for a in asked if a[1] in (BETA_PAGE, BETA_XML, ALPHA_PAGE, ALPHA_XML)])
        return ok, f"exit {code}; {_states(result)}"

    out.append(_guarded("freshness: NOT-IN-LOCK (exit 1) for a source missing from the lock or locked at another"
                        " address, with no read of it", lambda: _in_tmp(not_in_lock)))

    def lock_missing(tmp: Path):
        code, lines, result, asked, _ = _fresh(tmp, _c3_network(), tmp / "no-such.lock.json")
        broken = tmp / "broken.lock.json"
        broken.write_text("{ not json", encoding="utf-8")
        code2, _lines2, result2, asked2, _ = _fresh(tmp, _c3_network(), broken)
        ok = (code == 1 and code2 == 1 and not asked and not asked2
              and set(_states(result).values()) == {"LOCK-MISSING"}
              and set(_states(result2).values()) == {"LOCK-MISSING"}
              and result["lockProblem"])
        return ok, f"exit {code}/{code2}; asked {len(asked)}/{len(asked2)}; {_states(result)}"

    out.append(_guarded("freshness: LOCK-MISSING (exit 1) for no lock and for a broken one, with nothing read from"
                        " the network", lambda: _in_tmp(lock_missing)))

    def start_only(tmp: Path):
        # The site sends an ETag for the page this time, and the lock holds it: the page is read only to its date.
        tagged = _Answer(_fixture(), {"ETag": '"prairie-1"'})

        def tag(data):
            data["sources"]["prairie"]["file"]["etag"] = '"prairie-1"'

        code, lines, result, _, responses = _fresh_against(tmp, _c3_network({PRAIRIE_TEXT: tagged}), tag)
        served = responses[PRAIRIE_TEXT][-1].served
        ok = code == 0 and _states(result)["prairie"] == "SAME" and served < len(_fixture()) // 2
        return ok, f"exit {code}; served {served:,} of {len(_fixture()):,} bytes"

    out.append(_guarded("freshness: Alberta's page is read only to its date block when the validators vouch for"
                        " the rest", lambda: _in_tmp(start_only)))

    def no_times():
        joined = "\n".join(printed)
        return bool(printed) and not _TIME_OF_DAY.search(joined) and "GMT" not in joined, f"{len(printed)} lines"

    out.append(_guarded("freshness: nothing it prints holds a time of day; Last-Modified is never shown (NO TIMES)",
                        no_times))
    return out


def _dirty_header_values(values: list[str]) -> list[str]:
    return [value for value in values if not _header_is_clean(value)]


def _check_freshness_headers() -> list[bool]:
    def clean(tmp: Path):
        import ingest_xml

        del HEADERS_SENT[:]
        _fresh_against(tmp, _c3_network({("HEAD", ALPHA_XML): _Answer(b"", {})}))
        values = [value for _name, value in HEADERS_SENT]
        # Planted: the same run with a contact address in the reader's name must be caught.
        real = ingest_xml.USER_AGENT
        ingest_xml.USER_AGENT = "dotami-law-store/0.1 (maintainer@example.invalid)"
        try:
            del HEADERS_SENT[:]
            _fresh(tmp, _c3_network(), tmp / "planted.lock.json")
            planted = [value for _name, value in HEADERS_SENT]
        finally:
            ingest_xml.USER_AGENT = real
        ok = bool(values) and not _dirty_header_values(values) and bool(_dirty_header_values(planted))
        return ok, f"{len(values)} header values, dirty {_dirty_header_values(values)[:1]}; planted caught:" \
                   f" {bool(_dirty_header_values(planted))}"

    return [_guarded("freshness: no request header holds an email address or a link, and a planted one is caught",
                     lambda: _in_tmp(clean))]


def _check_committed_lock() -> list[bool]:
    def committed():
        import build as build_module
        import lock
        from corpus_contract import REGISTRY_PATH

        registry = load_registry(REGISTRY_PATH)
        data = lock.load(lock.LOCK_PATH)
        keys = build_module.buildable_sources(registry)
        wrong = [k for k in keys if k not in data
                 or data[k]["file"]["address"] != build_module.official_address(registry[k])
                 or not ingest_xml_is_date(data[k]["page"]["date"]) or len(data[k]["file"]["sha256"]) != 64]
        text = lock.LOCK_PATH.read_text(encoding="utf-8")
        ok = sorted(data) == sorted(keys) and not wrong and not _TIME_OF_DAY.search(text) and "GMT" not in text
        return ok, f"locked {sorted(data)}; wrong {wrong}"

    return [_guarded("the committed lock: every source the build reads, at the address the check reads, with a"
                     " page date and a sha256, and no time of day", committed)]


def ingest_xml_is_date(value) -> bool:
    from ingest_xml import is_iso_date

    return isinstance(value, str) and is_iso_date(value)


def _check_workflow_c3() -> list[bool]:
    import yaml

    path = Path(__file__).resolve().parents[3] / ".github" / "workflows" / "law-store.yml"

    def jobs():
        text = path.read_text(encoding="utf-8")
        flow = yaml.safe_load(text)
        on = flow.get("on", flow.get(True, {}))  # YAML 1.1 reads a bare `on` as true
        jobs_ = flow["jobs"]
        weekly, checks, refresh = jobs_.get("weekly", {}), jobs_.get("checks", {}), jobs_.get("refresh-lock", {})
        steps = " ".join(str(step.get("run", "")) for step in weekly.get("steps", []))
        abca = [s for s in weekly.get("steps", []) if "--skip ita --skip itr --skip cbca" in str(s.get("run", ""))]
        groups = {name: (job.get("concurrency") or {}).get("group") for name, job in jobs_.items()}
        problems = []
        if not on.get("schedule") or "workflow_dispatch" not in on:
            problems.append("no schedule or no workflow_dispatch")
        if flow.get("permissions") != {"contents": "read"}:
            problems.append(f"workflow permissions {flow.get('permissions')}")
        if weekly.get("permissions") != {"contents": "read", "issues": "write"}:
            problems.append(f"weekly permissions {weekly.get('permissions')}")
        if checks.get("permissions", {"contents": "read"}) != {"contents": "read"}:
            problems.append(f"checks permissions {checks.get('permissions')}")
        if refresh.get("permissions") != {"contents": "write", "pull-requests": "write"}:
            problems.append(f"refresh-lock permissions {refresh.get('permissions')}")
        others_write_issues = [n for n, j in jobs_.items()
                               if n != "weekly" and "issues" in (j.get("permissions") or {})]
        if others_write_issues:
            problems.append(f"issues: write also on {others_write_issues}")
        if "schedule" not in str(weekly.get("if")) or "schedule" in str(checks.get("if")):
            problems.append("the weekly job's or the checks' condition")
        if "workflow_dispatch" not in str(refresh.get("if")) or "schedule" in str(refresh.get("if")):
            problems.append("refresh-lock is not dispatch-only")
        if len(set(groups.values())) != len(groups) or None in groups.values():
            problems.append(f"concurrency groups {groups}")
        for needed in ("build.py", "cite_check.py", "piece_check.py", "freshness.py", "issue.py"):
            if needed not in steps:
                problems.append(f"weekly does not run {needed}")
        if not abca or not abca[0].get("continue-on-error"):
            problems.append("Alberta's build is not its own step that cannot stop the rest")
        if "--write-lock" not in " ".join(str(s.get("run", "")) for s in refresh.get("steps", [])):
            problems.append("refresh-lock does not write the lock")
        if "60 days" not in text:
            problems.append("no note that GitHub turns a schedule off after 60 days")
        return not problems, "; ".join(problems) or "jobs as designed"

    return [_guarded("workflow (C3): a weekly schedule and a manual run; the weekly job alone writes issues, at job"
                     " level, in its own group; refresh-lock is dispatch-only and opens a pull request", jobs)]


def _check_workflow_guards() -> list[bool]:
    """Three faults a substring check let through: each read from the parsed jobs, step by step."""
    import yaml

    path = Path(__file__).resolve().parents[3] / ".github" / "workflows" / "law-store.yml"

    def flow_jobs() -> dict:
        return yaml.safe_load(path.read_text(encoding="utf-8"))["jobs"]

    def events_in(condition) -> set[str]:
        # Every event the job's `if` names, whether as `event_name == 'x'` or anywhere else in its words.
        text = str(condition or "")
        named = set(re.findall(r"event_name\s*==\s*'([a-z_]+)'", text))
        return named | {e for e in ("pull_request", "pull_request_target", "push", "issue_comment") if e in text}

    def writers_only_on_their_events():
        jobs = flow_jobs()
        weekly = events_in(jobs.get("weekly", {}).get("if"))
        refresh = events_in(jobs.get("refresh-lock", {}).get("if"))
        ok = weekly == {"schedule", "workflow_dispatch"} and refresh == {"workflow_dispatch"}
        return ok, f"weekly runs on {sorted(weekly)}; refresh-lock on {sorted(refresh)}"

    def builds_skip_alberta():
        jobs = flow_jobs()
        problems = []
        for name in ("checks", "weekly"):
            for step in jobs.get(name, {}).get("steps", []):
                run_text = " ".join(str(step.get("run", "")).split())
                if "build.py" not in run_text:
                    continue
                alberta_only = "--skip ita --skip itr --skip cbca" in run_text
                # A build that is not Alberta's own must skip Alberta, and Alberta's own may never stop the job.
                if not alberta_only and "--skip abca" not in run_text:
                    problems.append(f"{name}: '{step.get('name')}' reads Alberta's page")
                if alberta_only and not step.get("continue-on-error"):
                    problems.append(f"{name}: '{step.get('name')}' can stop the job")
                if name == "checks" and alberta_only and "pull_request" in str(step.get("if", "pull_request")):
                    problems.append("checks: Alberta's build runs on a pull request")
        builds = [s for s in jobs.get("checks", {}).get("steps", []) if "build.py" in str(s.get("run", ""))]
        if not builds:
            problems.append("checks: no build at all")
        return not problems, "; ".join(problems) or f"{len(builds)} builds in checks, each as designed"

    def refresh_pushes_its_branch_only():
        steps = flow_jobs().get("refresh-lock", {}).get("steps", [])
        text = "\n".join(str(s.get("run", "")) for s in steps)
        pushes = [line.strip() for line in text.splitlines() if "git push" in line]
        problems = []
        if pushes != ['git push origin "$branch"']:
            problems.append(f"pushes {pushes}")
        if not re.search(r'^\s*branch="law-store/refresh-lock-\$RUN_ID"\s*$', text, re.MULTILINE):
            problems.append("the branch is not law-store/refresh-lock-<run>")
        if not re.search(r'gh pr create\b.*--head "\$branch"', text):
            problems.append("no pull request from that branch")
        if re.search(r"gh pr merge|--force|\bmain\b|\bmaster\b", text):
            problems.append("it names main/master, forces, or merges")
        return not problems, "; ".join(problems) or "one push, of its own branch, then a pull request"

    return [
        _guarded("workflow: the weekly job runs only on the schedule or by hand, refresh-lock only by hand"
                 " (never on a pull request or a push)", writers_only_on_their_events),
        _guarded("workflow: every build in the checks and weekly jobs skips Alberta except Alberta's own step,"
                 " which cannot stop the job and never runs on a pull request", builds_skip_alberta),
        _guarded("workflow: refresh-lock pushes only its own law-store/refresh-lock branch and opens a pull"
                 " request; it never pushes to main, forces or merges", refresh_pushes_its_branch_only),
    ]


# --- the issue step, with a stand-in gh ---------------------------------------------------------

FAKE_GH =Path(__file__).resolve().parent.parent / "testdata" / "fake_gh.py"


@contextlib.contextmanager
def _fake_gh(tmp: Path):
    """A `gh` first on PATH that runs testdata/fake_gh.py, its repository kept in tmp/gh-state.json."""
    import os
    import shutil as shutil_module

    folder = tmp / "fake-bin"
    folder.mkdir()
    state = tmp / "gh-state.json"
    if os.name == "nt":
        (folder / "gh.cmd").write_text(f'@"{sys.executable}" "{FAKE_GH}" %*\r\n', encoding="utf-8")
    else:
        script = folder / "gh"
        script.write_text(f'#!/bin/sh\nexec "{sys.executable}" "{FAKE_GH}" "$@"\n', encoding="utf-8")
        script.chmod(0o755)
    saved = {k: os.environ.get(k) for k in ("PATH", "FAKE_GH_STATE", "FAKE_GH_FAIL")}
    os.environ["PATH"] = str(folder) + os.pathsep + os.environ.get("PATH", "")
    os.environ["FAKE_GH_STATE"] = str(state)
    os.environ.pop("FAKE_GH_FAIL", None)
    try:
        found = shutil_module.which("gh")
        # Never run issue.py against a real gh: only when `gh` is the stand-in in this folder.
        if not found or Path(found).resolve().parent != folder.resolve():
            raise AssertionError(f"`gh` resolves to {found}, not the stand-in: issue.py is not run")
        yield state
    finally:
        for key, value in saved.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value


def _gh_state(state: Path) -> dict:
    if not state.exists():
        return {"calls": [], "issues": [], "labels": []}
    return json.loads(state.read_text(encoding="utf-8"))


def _freshness_json(tmp: Path, states: dict, name: str = "fresh.json") -> Path:
    """A freshness result as freshness.py writes it, for the given {key: state}."""
    red = ("MOVED", "UNREACHABLE", "NOT-IN-LOCK", "LOCK-MISSING")
    sources = [{"key": k, "name": f"{k} Act", "state": s, "lockPageDate": "2026-11-12",
                "pageDate": "2026-12-03" if s in ("MOVED", "PAGE-DATE-ONLY") else "2026-11-12",
                "file": None, "why": f"invented why for {k}", "red": s in red} for k, s in states.items()]
    path = tmp / name
    path.write_text(json.dumps({"tool": "freshness.py", "red": any(x["red"] for x in sources), "lockProblem": None,
                                "sources": sources, "extraInLock": []}), encoding="utf-8")
    return path


def _issue(argv: list[str]) -> tuple[int, list[str]]:
    import issue

    lines: list[str] = []
    code = issue.main(argv, say=lines.append)
    return code, lines


def _writes(calls: list[list[str]]) -> list[str]:
    """The calls that change something, as their first two words."""
    return [" ".join(c[:2]) for c in calls if " ".join(c[:2]) in
            ("label create", "issue create", "issue comment", "issue close")]


def _check_issue_step() -> list[bool]:
    out: list[bool] = []

    def lifecycle(tmp: Path):
        with _fake_gh(tmp) as state:
            moved = _freshness_json(tmp, {"ita": "MOVED", "cbca": "SAME", "abca": "SAME"}, "moved.json")
            first = _issue(["--freshness", str(moved), "--run-url", "https://example.invalid/run/1"])
            second = _issue(["--freshness", str(moved), "--run-url", "https://example.invalid/run/2"])
            after_two = _gh_state(state)
            # A person comments; then the state changes (Alberta's read fails too).
            after_two["issues"][0]["comments"].append("I am looking at it.")
            state.write_text(json.dumps(after_two), encoding="utf-8")
            third = _issue(["--freshness", str(moved)])
            changed = _freshness_json(tmp, {"ita": "MOVED", "cbca": "SAME", "abca": "UNREACHABLE"}, "changed.json")
            fourth = _issue(["--freshness", str(changed), "--failed", "Build of Alberta's Act (failure)"])
            fifth = _issue(["--freshness", str(changed), "--failed", "Build of Alberta's Act (failure)"])
            after_red = _gh_state(state)
            well = _freshness_json(tmp, {"ita": "SAME", "cbca": "PAGE-DATE-ONLY", "abca": "SAME"}, "well.json")
            sixth = _issue(["--freshness", str(well)])
            seventh = _issue(["--freshness", str(well)])
            final = _gh_state(state)
        issues = final["issues"]
        writes_two = _writes(after_two["calls"])
        writes_red = _writes(after_red["calls"])
        writes_all = _writes(final["calls"])
        comment = issues[0]["comments"][-2] if len(issues[0]["comments"]) >= 2 else ""
        ok = (
            all(code == 0 for code, _ in (first, second, third, fourth, fifth, sixth, seventh))
            and len(issues) == 1 and writes_two == ["label create", "issue create"]
            and writes_red == ["label create", "issue create", "issue comment"]
            and writes_all == ["label create", "issue create", "issue comment", "issue comment", "issue close"]
            and issues[0]["state"] == "closed" and issues[0]["labels"] == ["law-store"]
            and "- Build of Alberta's Act (failure)" in comment and "`abca`" in comment
        )
        return ok, f"issues {len(issues)}; writes {writes_all}"

    out.append(_guarded("issue: red twice opens one issue (label made once); a person's comment and the same state"
                        " add nothing; a change gives one comment; all well closes it, and again does nothing",
                        lambda: _in_tmp(lifecycle)))

    def quiet_when_well(tmp: Path):
        with _fake_gh(tmp) as state:
            well = _freshness_json(tmp, {"ita": "SAME", "abca": "PAGE-DATE-ONLY"})
            code, lines = _issue(["--freshness", str(well)])
            calls = _gh_state(state)["calls"]
        return code == 0 and not _writes(calls) and len(calls) == 1, f"exit {code}; calls {calls}"

    out.append(_guarded("issue: all well and no open issue: nothing written, no label made",
                        lambda: _in_tmp(quiet_when_well)))

    def failed_check_alone(tmp: Path):
        with _fake_gh(tmp) as state:
            (tmp / "gh-state.json").write_text(json.dumps({"labels": ["law-store"], "issues": [], "calls": []}))
            well = _freshness_json(tmp, {"ita": "SAME", "abca": "SAME"})
            code, _ = _issue(["--freshness", str(well), "--failed", "Piece check (failure)"])
            final = _gh_state(state)
        body = final["issues"][0]["body"] if final["issues"] else ""
        ok = (code == 0 and _writes(final["calls"]) == ["issue create"] and "- Piece check (failure)" in body
              and not _TIME_OF_DAY.search(body))
        return ok, f"exit {code}; writes {_writes(final['calls'])}"

    out.append(_guarded("issue: a failed check alone is red and named on its own line; an existing label is not made"
                        " again; the text holds no time of day", lambda: _in_tmp(failed_check_alone)))

    def no_result(tmp: Path):
        with _fake_gh(tmp) as state:
            code, _ = _issue(["--freshness", str(tmp / "missing.json")])
            final = _gh_state(state)
        body = final["issues"][0]["body"] if final["issues"] else ""
        return code == 0 and "Freshness check: the freshness check left no result" in body, body[:80]

    out.append(_guarded("issue: a freshness result that is missing is itself a failed check, red",
                        lambda: _in_tmp(no_result)))

    def dry(tmp: Path):
        with _fake_gh(tmp) as state:
            moved = _freshness_json(tmp, {"ita": "MOVED"})
            code, lines = _issue(["--freshness", str(moved), "--dry-run"])
            calls = _gh_state(state)["calls"]
        text = "\n".join(lines)
        ok = code == 0 and not calls and "DRY RUN" in text and "law-store-state:" in text and "`ita`" in text
        return ok, f"exit {code}; gh calls {len(calls)}"

    out.append(_guarded("issue --dry-run: no gh call at all, and the text it would write is printed",
                        lambda: _in_tmp(dry)))

    def gh_fails(tmp: Path):
        import os

        with _fake_gh(tmp):
            os.environ["FAKE_GH_FAIL"] = "issue create"
            moved = _freshness_json(tmp, {"ita": "MOVED"})
            code, lines = _issue(["--freshness", str(moved)])
        return code == 1 and any(line.startswith("FAILED") for line in lines), f"exit {code}; {lines[-1:]}"

    out.append(_guarded("issue: a gh call that fails is exit 1, named", lambda: _in_tmp(gh_fails)))

    def state_line():
        import issue

        state = issue.state_of({"sources": [{"key": "ita", "state": "MOVED", "lockPageDate": "2026-11-12",
                                             "pageDate": "2026-12-03"}]}, ["Piece check (failure)"])
        text = "Some words.\n" + issue.state_line(state) + "\nMore words."
        return issue.last_state(["", text, "a person's comment"]) == state, issue.state_line(state)

    out.append(_guarded("issue: the state line is machine-readable and read back as written", state_line))
    return out


def _check_cut_short() -> list[bool]:
    """A server that declares a Content-Length and closes early: http.client's read(n) hands back the short
    bytes with no error, so the length must be compared, or a cut-off file is called MOVED (or locked)."""
    import hashlib
    import http.client

    import ingest_xml

    out: list[bool] = []
    whole = _alpha()

    def short_answer(raw: bytes, keep: int) -> _Answer:
        return _Answer(raw[:keep], {"Content-Length": str(len(raw))})

    def federal(tmp: Path):
        cut = _c3_network({("HEAD", ALPHA_XML): _Answer(b"", {}), ("GET", ALPHA_XML): short_answer(whole, 200)})
        code, lines, result, _, _ = _fresh_against(tmp, cut)
        alpha = next(s for s in result["sources"] if s["key"] == "alpha")
        ok = code == 1 and alpha["state"] == "UNREACHABLE" and "cut short" in alpha["why"]
        return ok, f"exit {code}; {alpha['state']}: {alpha['why'][:90]}"

    out.append(_guarded("freshness: a federal file cut short before its declared length is UNREACHABLE, not MOVED",
                        lambda: _in_tmp(federal)))

    def provincial(tmp: Path):
        page = _fixture()
        cut = _c3_network({PRAIRIE_TEXT: short_answer(page, len(page) * 3 // 4)})
        code, lines, result, _, _ = _fresh_against(tmp, cut)
        prairie = next(s for s in result["sources"] if s["key"] == "prairie")
        ok = code == 1 and prairie["state"] == "UNREACHABLE" and "cut short" in prairie["why"]
        return ok, f"exit {code}; {prairie['state']}: {prairie['why'][:90]}"

    out.append(_guarded("freshness: Alberta's page cut short before its declared length is UNREACHABLE, not MOVED",
                        lambda: _in_tmp(provincial)))

    def build_never_locks_it(tmp: Path):
        with _web({ALPHA_XML: short_answer(whole, 200)}):
            try:
                ingest_xml.http_get(ALPHA_XML)
                raised = "nothing"
            except http.client.IncompleteRead:
                raised = "IncompleteRead"
        code, lines, lock_path, _ = _lock_build(tmp, _c3_network({ALPHA_XML: short_answer(whole, 200)}))
        locked = json.loads(lock_path.read_text(encoding="utf-8")) if lock_path.exists() else {"sources": {}}
        short_sha = hashlib.sha256(whole[:200]).hexdigest()
        alpha_sha = locked["sources"].get("alpha", {}).get("file", {}).get("sha256")
        ok = raised == "IncompleteRead" and alpha_sha != short_sha
        return ok, f"http_get raised {raised}; build exit {code}; locked alpha sha {str(alpha_sha)[:12]}"

    out.append(_guarded("build: a download cut short raises IncompleteRead and is never written into the lock",
                        lambda: _in_tmp(build_never_locks_it)))
    return out


def _check_issue_reads_freshness_red() -> list[bool]:
    """issue.py must take freshness.py's own red, lockProblem and an empty sources list as red, and a state
    it does not know as red: never close the issue on a result that says nothing is well."""
    out: list[bool] = []
    lock_broken = {"tool": "freshness.py", "red": True, "summary": "RED -- no source checked (0 sources)",
                   "lockProblem": "there is no lock at sources.lock.json", "sources": [], "extraInLock": []}

    def write(tmp: Path, name: str, data: dict) -> Path:
        path = tmp / name
        path.write_text(json.dumps(data), encoding="utf-8")
        return path

    def open_one_kept_open(tmp: Path):
        with _fake_gh(tmp) as state:
            moved = _freshness_json(tmp, {"ita": "MOVED"}, "moved.json")
            first = _issue(["--freshness", str(moved)])
            empty = write(tmp, "empty.json", lock_broken)
            second = _issue(["--freshness", str(empty)])
            final = _gh_state(state)
        issues = final["issues"]
        writes = _writes(final["calls"])
        last = issues[0]["comments"][-1] if issues and issues[0]["comments"] else ""
        ok = (first[0] == 0 and second[0] == 0 and len(issues) == 1 and issues[0]["state"] == "open"
              and "issue close" not in writes and "No law was checked" in last)
        return ok, f"writes {writes}; state {issues[0]['state'] if issues else '-'}; {second[1][-1:]}"

    out.append(_guarded("issue: a freshness result that is red with no source (a broken lock) keeps the issue"
                        " open and says so; it never closes it as all well", lambda: _in_tmp(open_one_kept_open)))

    def opens_on_empty(tmp: Path):
        with _fake_gh(tmp) as state:
            empty = write(tmp, "empty.json", dict(lock_broken, lockProblem=None))
            code, lines = _issue(["--freshness", str(empty)])
            final = _gh_state(state)
        return (code == 0 and len(final["issues"]) == 1 and "issue create" in _writes(final["calls"]),
                f"exit {code}; {lines[-1:]}")

    out.append(_guarded("issue: no open issue and a red result with zero sources: the issue is opened",
                        lambda: _in_tmp(opens_on_empty)))

    def red_flags_alone(tmp: Path):
        results = {
            "red true": {"red": True, "lockProblem": None,
                         "sources": [{"key": "ita", "state": "SAME", "red": False}]},
            "lockProblem": {"red": False, "lockProblem": "the lock at x is not JSON",
                            "sources": [{"key": "ita", "state": "SAME", "red": False}]},
            "unknown state": {"red": False, "lockProblem": None,
                              "sources": [{"key": "ita", "state": "SOMETHING-NEW", "red": False}]},
            "no state": {"red": False, "lockProblem": None, "sources": [{"key": "ita", "red": False}]},
        }
        opened = {}
        for label, data in results.items():
            folder = tmp / label.replace(" ", "-")
            folder.mkdir()
            with _fake_gh(folder) as state:
                code, _ = _issue(["--freshness", str(write(folder, "fresh.json", dict(data, tool="freshness.py")))])
                opened[label] = (code, len(_gh_state(state)["issues"]))
        return all(v == (0, 1) for v in opened.values()), f"(exit, issues) {opened}"

    out.append(_guarded("issue: red by the result's own red, its lockProblem, or a state it does not know (or"
                        " none): each opens the issue", lambda: _in_tmp(red_flags_alone)))
    return out


def _check_lock_not_a_lock() -> list[bool]:
    """A lock that is not a lock in ways json.loads does not catch: LOCK-MISSING, the --json still written."""
    cases = {
        "an entry that is a string": lambda: json.dumps({"lock_version": 1, "sources": {"alpha": "x"}}).encode(),
        "an entry that is a list": lambda: json.dumps({"lock_version": 1, "sources": {"alpha": [1, 2]}}).encode(),
        "saved in cp1252": lambda: '{"about": "Québec", "lock_version": 1, "sources": {}}'.encode("cp1252"),
        "binary": lambda: bytes(range(256)) * 4,
        "nested past the recursion limit": lambda: b"[" * 200_000 + b"]" * 200_000,
    }

    def all_cases(tmp: Path):
        seen = {}
        for label, make in cases.items():
            lock_path = tmp / f"{label.replace(' ', '-')}.lock.json"
            lock_path.write_bytes(make())
            try:
                code, lines, result, asked, _ = _fresh(tmp, _c3_network(), lock_path)
            except Exception as exc:  # noqa: BLE001 -- a crash is what this check is for
                seen[label] = f"crash {type(exc).__name__}"
                continue
            states = set(_states(result).values())
            good = (code == 1 and states == {"LOCK-MISSING"} and not asked and result.get("lockProblem")
                    and lines and lines[0].startswith("LOCK-MISSING"))
            seen[label] = "ok" if good else f"exit {code}, states {states}, asked {len(asked)}"
        return all(v == "ok" for v in seen.values()), "; ".join(f"{k}: {v}" for k, v in seen.items())

    return [_guarded("freshness: a lock with an entry that is not an object, not UTF-8, binary, or nested too"
                     " deeply is LOCK-MISSING with its line and the --json written, never a crash",
                     lambda: _in_tmp(all_cases))]


def _check_c3() -> list[bool]:
    out = _check_lock_build()
    out += _check_freshness_states()
    out += _check_freshness_headers()
    out += _check_committed_lock()
    out += _check_workflow_c3()
    out += _check_issue_step()
    # The faults two checkers found in C3, each with its own check.
    out += _check_workflow_guards()
    out += _check_cut_short()
    out += _check_issue_reads_freshness_red()
    out += _check_lock_not_a_lock()
    return out


def run() -> int:
    # The checks print the invented page's characters (U+2011, curly quotes); a Windows console
    # or a redirected file in cp1252 cannot encode them. Escape them rather than crash, as build.main does.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(errors="backslashreplace")
    passed: list[bool] = []
    with tempfile.TemporaryDirectory() as raw_tmp:
        tmp = Path(raw_tmp)
        db, registry = _build_store(tmp)

        with CorpusContract(db, registry) as corpus:
            # --- happy path -------------------------------------------------------
            first = corpus.record_document(
                "ita",
                "https://example/ita",
                TEXT_V1,
                snapshot=Snapshot(currency_raw="2026-06-17", currency_iso="2026-06-17"),
                provenance=PROV,
            )
            passed.append(_check("document stored", first.created, f"id={first.row_id}"))

            again = corpus.record_document(
                "ita",
                "https://example/ita",
                TEXT_V1,
                snapshot=Snapshot(currency_raw="2026-06-17", currency_iso="2026-06-17"),
                provenance=PROV,
            )
            passed.append(
                _check(
                    "re-storing identical content is a no-op",
                    not again.created and again.row_id == first.row_id,
                )
            )

            quote = corpus.record_quote(
                first.row_id, "s.85(1)", "the following rules apply", provenance=PROV
            )
            passed.append(_check("quote bound to that version", quote.created))

            prov_rows = corpus.provenance_for("document", first.row_id)
            passed.append(
                _check(
                    "provenance recorded",
                    len(prov_rows) == 1 and prov_rows[0]["source_ref"] == "https://example/ita",
                )
            )

            # --- refusals ---------------------------------------------------------
            passed.append(
                _expect_refusal(
                    "unregistered source",
                    lambda: corpus.record_document("not-registered", "u", "x", provenance=PROV),
                )
            )
            passed.append(
                _expect_refusal(
                    "empty document",
                    lambda: corpus.record_document("ita", "u", "   ", provenance=PROV),
                )
            )
            passed.append(
                _expect_refusal(
                    "quote text not verbatim in the document",
                    lambda: corpus.record_quote(
                        first.row_id, "s.85(1)", "words never printed", provenance=PROV
                    ),
                )
            )
            passed.append(
                _expect_refusal(
                    "provenance with no recorded_by",
                    lambda: corpus.record_document(
                        "ita", "u", "some text", provenance=Provenance(source="x", recorded_by="")
                    ),
                )
            )
            passed.append(
                _expect_refusal(
                    "bad confidence value",
                    lambda: corpus.record_document(
                        "ita",
                        "u",
                        "other text",
                        provenance=Provenance(source="x", recorded_by="y", confidence="probably"),
                    ),
                )
            )
            passed.append(_expect_refusal("delete", corpus.delete))

            # An undateable document may be STORED (the failed attempt is worth recording)
            # but may never be quoted. This is the live Alberta case.
            undateable = corpus.record_document(
                "undateable",
                "https://example.invalid/act",
                "Some text with no date line.",
                provenance=Provenance(
                    source="undateable",
                    recorded_by="selftest",
                    confidence="guess",
                    note="UNVERIFIED: no currency line",
                ),
            )
            passed.append(_check("undateable document is stored", undateable.created))
            passed.append(
                _expect_refusal(
                    "quote against an undateable document",
                    lambda: corpus.record_quote(
                        undateable.row_id, "s.1", "Some text", provenance=PROV
                    ),
                )
            )

            # --- amendment: the whole reason this schema exists --------------------
            second = corpus.record_document(
                "ita",
                "https://example/ita",
                TEXT_V2,
                snapshot=Snapshot(currency_raw="2026-09-01", currency_iso="2026-09-01"),
                provenance=PROV,
            )
            passed.append(
                _check(
                    "amendment creates a NEW version, old one kept",
                    second.created and second.row_id != first.row_id,
                )
            )

            newer_quote = corpus.record_quote(
                second.row_id, "s.85(1)", "other rules now apply", provenance=PROV
            )
            # Asked again AFTER the amendment, and the store is searched for a quote row:
            # a guard that stopped refusing, or a refusal that still wrote a row, fails here.
            try:
                corpus.record_quote(undateable.row_id, "s.1", "Some text", provenance=PROV)
                refused_again = False
            except RefusalError:
                refused_again = True
            rows_on_undateable = corpus.conn.execute(
                "SELECT COUNT(*) FROM quote WHERE document_id=?", (undateable.row_id,)
            ).fetchone()[0]
            undateable_quote_blocked = refused_again and rows_on_undateable == 0

            statuses = {row["quote_id"]: row["status"] for row in corpus.quote_status()}
            passed.append(
                _check(
                    "old quote flips to SUPERSEDED",
                    statuses.get(quote.row_id) == "SUPERSEDED",
                    f"got {statuses.get(quote.row_id)}",
                )
            )
            passed.append(
                _check(
                    "new quote is CURRENT",
                    statuses.get(newer_quote.row_id) == "CURRENT",
                    f"got {statuses.get(newer_quote.row_id)}",
                )
            )
            passed.append(
                _check(
                    "undateable text was never quotable: refused again, and no quote row exists",
                    undateable_quote_blocked,
                    f"refused again: {refused_again}; quote rows: {rows_on_undateable}",
                )
            )

            passed.extend(_check_provision_anchoring(corpus, first.row_id))

            # --- point-in-time: the audit-defence payoff ---------------------------
            march = corpus.document_as_of("ita", "2026-07-01")
            passed.append(
                _check(
                    "point-in-time query returns the version in force then",
                    march is not None and march["id"] == first.row_id,
                )
            )
            latest = corpus.latest_document("ita")
            passed.append(
                _check(
                    "latest is the amended version",
                    latest is not None and latest["id"] == second.row_id,
                )
            )

            # --- feeding the answer gates -----------------------------------------
            gate_input = corpus.sources_for_gates()
            passed.append(
                _check(
                    "gate input carries only the newest of each source",
                    gate_input.get("ita") == TEXT_V2,
                )
            )
            passed.append(
                _check(
                    "undateable source is withheld from the gates", "undateable" not in gate_input
                )
            )

            # --- freshness history --------------------------------------------------
            corpus.record_check(
                "ita",
                "https://example/ita",
                "UNCHANGED",
                probe=ProbeFields(currency_raw="2026-06-17", currency_iso="2026-06-17"),
                detail="currency unchanged",
            )
            corpus.record_check("ita", "https://example/ita", "UNREACHABLE", detail="HTTP 503")
            checks = list(
                corpus.conn.execute(
                    "SELECT status FROM source_check WHERE source_key='ita' ORDER BY id"
                )
            )
            passed.append(
                _check(
                    "freshness history keeps every probe, not just the last",
                    [r["status"] for r in checks] == ["UNCHANGED", "UNREACHABLE"],
                )
            )

            # Runs LAST on purpose: it changes which document is 'latest' for ita,
            # so anything asserting on latest_document must already have run.
            passed.extend(_check_pipeline_preference(corpus, newer_quote.row_id))

            # --- integrity -----------------------------------------------------------
            problems = corpus.verify_integrity()
            passed.append(
                _check(
                    "integrity clean on a well-formed store",
                    not problems["hash_mismatch"] and not problems["missing_provenance"],
                )
            )

            corpus.conn.execute("UPDATE document SET text='tampered' WHERE id=?", (first.row_id,))
            tampered = corpus.verify_integrity()
            passed.append(
                _check(
                    "tampering with document text is detected", len(tampered["hash_mismatch"]) == 1
                )
            )
            corpus.conn.execute("UPDATE document SET text=? WHERE id=?", (TEXT_V1, first.row_id))

        # --- XML parser: schedules in their own label namespace (S2.5.2g) -------------
        passed.extend(_check_schedule_parsing())
        passed.extend(_check_repeal_flag())
        passed.extend(_check_nested_sections())
        passed.extend(_check_pieces())
        passed.extend(_check_edge_cases())
        passed.extend(_check_c1())
        passed.extend(_check_c2())
        passed.extend(_check_c3())

        # --- schema-version guard -------------------------------------------------
        conn = sqlite3.connect(db)
        conn.execute("PRAGMA user_version=99")
        conn.commit()
        conn.close()
        passed.append(
            _expect_refusal(
                "opening a store whose schema this contract does not speak",
                lambda: CorpusContract(db, registry).open(),
            )
        )

    failures = passed.count(False)
    print(f"\n{'ALL PASS' if not failures else str(failures) + ' FAILURES'} ({len(passed)} checks)")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(run())
