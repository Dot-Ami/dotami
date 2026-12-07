r"""piece_check -- prove the stored pieces of the real federal laws, against the official files.

    python tools/law-store/contract/piece_check.py
    python tools/law-store/contract/piece_check.py --xml itr=saved/C.R.C.,_c._945.xml
    python tools/law-store/contract/piece_check.py --db built/law.db --xml ita=kept/ita.xml

The selftest proves the piece-cutting on an invented Act. This proves it on the three real
laws (``ita``, ``cbca``, ``itr``), which hold shapes the invented one cannot: three repeated
places, plain-text repeal notices, labels like ``3000 to 3002``. It needs a store already built
by ``build.py`` (``--db PATH``, else the store beside these tools), and the official XML to
compare against: read the way the build reads it (``ingest_xml.fetch_official``: the
Department's own site, else its GitHub copy), or from a saved file given with
``--xml KEY=FILE`` (``build.py --keep`` writes the very files it built from).

A source with no document, or a document with section rows and no pieces, is a FAILURE, never
a skip: a check that passes because there was nothing to check proves nothing. So is an XML
file that is not the one the stored text was made from.

What it checks, for each law:

  * counts, printed so a change is seen: section rows, rows cut into pieces, pieces;
  * the XML read now has exactly the text that was stored (else it is a different version);
  * COVERAGE: with every spacing character removed, a section's pieces' own words in order
    equal the section's words minus its labels, notes and headings. Blind to nesting, labels
    and headings, which is why the next check exists;
  * SECOND ORACLE, independent of the walk: every piece that carries the file's own id has the
    words, label and heading of the element with that id;
  * every path is unique in its section; every parent exists above its child, one level up;
  * THE TREE, from the paths alone: each path begins with its parent's path, and a place with
    more than one segment (a bracketed label, a square-bracket letter, a quoted term, a
    curly-brace marker) does not hang directly under its section's own piece;
  * every ``last_ordinal`` is the last ordinal under the piece (``piece_text`` trusts it);
  * no piece below a section's own carries an amendment date (the file marks it on sections);
  * ``{dup#n}`` places are counted and printed (a note, not a failure, when the count moves);
  * a section the file marks repealed has no piece below its own, and its words begin with
    the notice;
  * every section label has one of the shapes the files use (``85``, ``110.6``, ``1100A``,
    ``3000 to 3002``, ``7302 and 7303``, ``Sch. ...``).

Then NAMED CASES: a handful of places pinned to what the file said on the date printed beside
each. A named case goes red when that provision is amended. That is the signal to read the
provision again, not a fault in the tool: change the case only after reading it. "Repealed"
here is only what the official file marks; nothing here says what any provision means.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path
from xml.etree import ElementTree

sys.path.insert(0, str(Path(__file__).resolve().parent))

from corpus_contract import DB_PATH, CorpusContract, RefusalError, load_registry  # noqa: E402
from ingest_xml import fetch_official, parse_act  # noqa: E402  (the build's own read of a file)
from lookup import lookup  # noqa: E402
from pieces import (  # noqa: E402
    compact,
    coverage_words,
    elements_by_xml_id,
    misplaced,
    oracle_heading,
    oracle_label,
    oracle_words,
)

LAWS = ("ita", "cbca", "itr")

# The section labels the three files use, and the schedule rows (own namespace, "Sch. ...").
LABEL_SHAPE = re.compile(r"[0-9]+(\.[0-9]+)*[A-Z]*(( to | and )[0-9]+(\.[0-9]+)*[A-Z]*)?|Sch\. .+")
DUP_AT_END = re.compile(r"\{dup#[0-9]+\}$")
# {dup} places at the last reading (the selftest covers the invented Act's repeated paths); a note when it moves.
DUPS_LAST_READ = {"ita": 3, "cbca": 0, "itr": 0}

# Sections the repeal flag once got wrong (they hold live words that only mention a repeal).
NOT_REPEALED = {
    "ita": ["54", "60", "122.6", "127.55", "190.11", "190.13", "204"],
    "itr": [
        "1406",
        "2101",
        "2104",
        "4601",
        "6701",
        "8000",
        "8600",
        "Sch. II Class 10",
        "Sch. II Class 43.1",
        "Sch. II Class 43.2",
    ],
}
# Five places the Regulations print as plain text, "[Repealed, ...]", with no Repealed element.
PLAIN_TEXT_NOTICES = [
    ("102", "(1)(h)"),
    ("103", "(1)(c) to (n)"),
    ("106", "(1)(c) and (d)"),
    ("5203", '(1)"adjusted business income"(d)'),
    ("8515", "(3)(d) and (e)"),
]
# The three places the old look-up answered "found" for, with another paragraph's words.
INVENTED_PLACES = [("18", "(12)(d)"), ("18", "(12)(a)(iii)"), ("13", "(7)(g)(iv)")]


class Report:
    """Prints each check as it runs and counts the failures."""

    def __init__(self) -> None:
        self.checks = 0
        self.failures = 0

    def check(self, name: str, ok: bool, detail: str = "") -> bool:
        self.checks += 1
        self.failures += 0 if ok else 1
        print(f"{'  ok  ' if ok else 'FAIL  '}{name}{': ' + detail if detail else ''}")
        return ok

    def note(self, line: str) -> None:
        print(f"  --  {line}")


def _read_xml(key: str, entry: dict, saved: dict[str, Path]) -> tuple[bytes | None, str]:
    """The official XML: a saved file when one was given, else read the way the build reads it."""
    if key in saved:
        try:
            return saved[key].read_bytes(), ""
        except OSError as exc:
            return None, f"cannot read {saved[key]}: {exc}"
    fetched = fetch_official(key, entry)
    if fetched.raw is not None:
        print(f"  --  {key}: the file to compare with was read from {fetched.origin.url}")
    return fetched.raw, fetched.why


def _last_ordinals_hold(rows) -> list[str]:
    """Pieces whose stored last_ordinal is not the largest ordinal at or under them.

    Walks the rows from the last to the first, so a piece is reached after everything under
    it: its last ordinal is then its own or the largest one any child reported.
    """
    deepest: dict[int, int] = {}
    wrong = []
    for row in sorted(rows, key=lambda r: r["ordinal"], reverse=True):
        last = max(row["ordinal"], deepest.get(row["id"], row["ordinal"]))
        if row["last_ordinal"] != last:
            wrong.append(f"{row['ordinal']}")
        parent = row["parent_id"]
        if parent is not None:
            deepest[parent] = max(deepest.get(parent, 0), last)
    return wrong


def _check_counts_and_labels(report: Report, corpus, key: str, doc) -> dict | None:
    """Failures that stop everything else for this law: nothing there, or no pieces."""
    sections = corpus.conn.execute(
        "SELECT id, label, ordinal, repealed FROM provision WHERE document_id=? ORDER BY ordinal",
        (doc["id"],),
    ).fetchall()
    cut_ids = {
        row[0]
        for row in corpus.conn.execute(
            "SELECT DISTINCT provision_id FROM piece WHERE document_id=?", (doc["id"],)
        )
    }
    pieces = corpus.conn.execute("SELECT COUNT(*) FROM piece WHERE document_id=?", (doc["id"],))
    n_pieces = pieces.fetchone()[0]
    report.note(
        f"{key}: {len(sections)} section rows, {len(cut_ids)} cut into pieces, {n_pieces} pieces"
    )
    if not report.check(
        f"{key}: the document has section rows and pieces",
        bool(sections) and n_pieces > 0 and bool(cut_ids),
        f"{len(sections)} rows, {n_pieces} pieces",
    ):
        return None
    uncut = [r["label"] for r in sections if r["id"] not in cut_ids]
    # Only schedule rows other than the Schedule II classes are left without pieces.
    wrongly_uncut = [lab for lab in uncut if not lab.startswith("Sch. ") or "Class" in lab]
    report.note(f"{key}: {len(uncut)} rows have no pieces (schedule rows, not modelled)")
    report.check(
        f"{key}: every section of the body, and every Schedule II class, is cut",
        not wrongly_uncut,
        str(wrongly_uncut[:5]),
    )
    odd = [r["label"] for r in sections if not LABEL_SHAPE.fullmatch(r["label"])]
    report.check(f"{key}: every section label has a shape the files use", not odd, str(odd[:5]))
    return {"sections": sections, "cut_ids": cut_ids}


def _check_structure(report: Report, corpus, key: str, doc, info: dict) -> None:
    """Paths, parents, last ordinals, repeated places, repealed sections."""
    conn = corpus.conn
    rows = conn.execute(
        "SELECT id, provision_id, path, parent_id, ordinal, last_ordinal, level, own_text,"
        " repealed, last_amended FROM piece WHERE document_id=?",
        (doc["id"],),
    ).fetchall()
    seen: set[tuple[int, str]] = set()
    repeated = []
    for row in rows:
        place = (row["provision_id"], row["path"])
        if place in seen:
            repeated.append(place)
        seen.add(place)
    report.check(f"{key}: every path is unique inside its section", not repeated, str(repeated[:3]))

    by_id = {row["id"]: row for row in rows}
    bad_parent = [
        row["ordinal"]
        for row in rows
        if row["parent_id"] is not None
        and not (
            row["parent_id"] in by_id
            and by_id[row["parent_id"]]["ordinal"] < row["ordinal"]
            and by_id[row["parent_id"]]["level"] == row["level"] - 1
            and by_id[row["parent_id"]]["provision_id"] == row["provision_id"]
        )
    ]
    report.check(
        f"{key}: every parent exists above its child, one level up, in the same section",
        not bad_parent,
        str(bad_parent[:3]),
    )
    # THE TREE, read from the paths alone. A tree that hangs every piece straight under its
    # section keeps every check above (its parents exist, one level up, its last ordinals hold,
    # its words are all there), so this one asks the paths: each begins with its parent's,
    # and a place with several segments is not directly under its section.
    flat = [
        f"{row['ordinal']}: {why}"
        for row in rows
        for why in [
            misplaced(
                row["path"], None if row["parent_id"] is None else by_id[row["parent_id"]]["path"]
            )
        ]
        if why
    ]
    deep = sum(1 for row in rows if row["parent_id"] is not None and row["level"] > 1)
    report.note(f"{key}: {deep} pieces sit two or more levels below their section")
    report.check(
        f"{key}: every path begins with its parent's, and none with several segments hangs directly under its section",
        not flat,
        str(flat[:3]),
    )
    wrong_last = _last_ordinals_hold(rows)
    report.check(
        f"{key}: every last_ordinal is the last ordinal under its piece",
        not wrong_last,
        str(wrong_last[:3]),
    )

    # The file marks the amendment date on a section only, so no piece below one may have it:
    # a date copied down from the section would read as a second, unchecked fact.
    inherited = [row["ordinal"] for row in rows if row["last_amended"] and row["path"] != ""]
    report.check(
        f"{key}: no piece below a section's own carries an amendment date",
        not inherited,
        str(inherited[:3]),
    )

    dups = sum(1 for row in rows if DUP_AT_END.search(row["path"]))
    moved = "" if dups == DUPS_LAST_READ[key] else f" (last reading {DUPS_LAST_READ[key]}: moved)"
    report.note(f"{key}: {dups} places repeat inside their section and carry {{dup#n}}{moved}")

    # A section the file marks repealed is the notice and nothing else.
    below, not_notice = [], []
    counts: dict[int, int] = {}
    roots: dict[int, str] = {}
    for row in rows:
        counts[row["provision_id"]] = counts.get(row["provision_id"], 0) + 1
        if row["path"] == "":
            roots[row["provision_id"]] = row["own_text"]
    flagged = [s for s in info["sections"] if s["repealed"]]
    for section in flagged:
        if section["id"] not in info["cut_ids"]:
            continue
        if counts[section["id"]] != 1:
            below.append(section["label"])
        if not roots.get(section["id"], "").startswith("[Repealed"):
            not_notice.append(section["label"])
    report.note(f"{key}: {len(flagged)} sections are marked repealed by the file")
    report.check(
        f"{key}: a section marked repealed has no piece below its own",
        not below,
        str(below[:5]),
    )
    report.check(
        f"{key}: a section marked repealed has words that begin with the notice",
        not not_notice,
        str(not_notice[:5]),
    )


def _check_against_xml(report: Report, corpus, key: str, doc, info: dict, raw: bytes) -> None:
    """The two checks that read the official file, not the walk."""
    parsed = parse_act(raw)
    same = parsed.text == doc["text"]
    if not report.check(
        f"{key}: the XML read now is the XML the stored text was made from",
        same,
        "" if same else f"XML is current to {parsed.currency!r}, store to {doc['currency_iso']!r}",
    ):
        return
    row_of = {row["ordinal"]: row for row in info["sections"]}
    own: dict[int, list[str]] = {}
    rows = corpus.conn.execute(
        "SELECT provision_id, own_text, xml_id, label, heading FROM piece"
        " WHERE document_id=? ORDER BY ordinal",
        (doc["id"],),
    ).fetchall()
    for row in rows:
        own.setdefault(row["provision_id"], []).append(row["own_text"])
    held, short, cut = 0, [], 0
    for src in parsed.sections:
        section = row_of.get(src.ordinal)
        if section is None or section["id"] not in info["cut_ids"]:
            continue
        cut += 1
        if compact("".join(own[section["id"]])) == coverage_words(src.node):
            held += 1
        else:
            short.append(section["label"])
    report.check(
        f"{key}: coverage, own words in order equal each section's words ({held} of {cut})",
        cut == len(info["cut_ids"]) and held == cut and not short,
        f"{cut} sections read, {len(info['cut_ids'])} cut; failing {short[:5]}",
    )

    root = ElementTree.fromstring(raw)
    found, repeated = elements_by_xml_id(root)
    with_id = [row for row in rows if row["xml_id"]]
    differ = []
    for row in with_id:
        el = found.get(row["xml_id"])
        if (
            el is None
            or compact(row["own_text"]) != oracle_words(el)
            or compact(row["label"]) != oracle_label(el)
            or compact(row["heading"] or "") != oracle_heading(el)
        ):
            differ.append(row["xml_id"])
    report.note(f"{key}: {len(with_id)} of {len(rows)} pieces carry the file's own id")
    report.check(
        f"{key}: second oracle, words, label and heading equal the element with that id",
        bool(with_id) and not differ and not repeated,
        f"{len(differ)} differ {differ[:3]}; ids repeated in the file: {len(repeated)}",
    )


def _piece(corpus, doc, label: str, path: str):
    return corpus.find_piece(doc["id"], label, path)


def _named_cases(report: Report, corpus, registry: dict, docs: dict) -> None:
    """Places pinned to what the file said on the date shown beside each."""
    print()
    print("NAMED CASES (each is pinned to the text the file had on the date shown; when that")
    print("provision is amended the case goes red, which is the signal to read it again)")
    ita = docs.get("ita")
    if ita is None:
        report.check("ita: named cases need a document", False, "no ita document in the store")
    else:
        date = f"ita, current to {ita['currency_iso']}"
        piece = _piece(corpus, ita, "18", "(12)")
        text = corpus.piece_text(piece) if piece is not None else ""
        report.check(
            f"[{date}] 18(12): its own heading and its own last words",
            piece is not None
            and piece["heading"] == "Work space in home"
            and text.endswith("the work space in respect of the business."),
            f"heading {piece['heading']!r}, ends {text[-40:]!r}" if piece is not None else "none",
        )
        piece = _piece(corpus, ita, "13", "(7)(i)")
        text = corpus.piece_text(piece) if piece is not None else ""
        report.check(
            f"[{date}] 13(7)(i): its own first words, not another paragraph's",
            text.startswith("(i) if the cost to a taxpayer of"),
            f"starts {text[:40]!r}",
        )
        piece = _piece(corpus, ita, "13", "(7)(h)")
        size = len(corpus.piece_text(piece)) if piece is not None else -1
        report.check(
            f"[{date}] 13(7)(h): under 600 characters, not the 2,804 of the old cut",
            0 < size < 600,
            f"{size} characters",
        )
        for label, path in INVENTED_PLACES:
            answer = lookup(corpus, registry, "ita", label, path)
            report.check(
                f"[{date}] {label}{path}: refused by the look-up, not found",
                _piece(corpus, ita, label, path) is None
                and answer["found"] is False
                and answer.get("sectionFound") is True,
                str(answer.get("reason")),
            )
    for key in ("ita", "itr"):
        doc = docs.get(key)
        date = f"{key}, current to {doc['currency_iso'] if doc else '?'}"
        if doc is None:
            report.check(f"{key}: the 17 rows are not marked repealed", False, "no document")
            continue
        wrong = []
        for label in NOT_REPEALED[key]:
            row = corpus.find_provision(doc["id"], label)
            piece = _piece(corpus, doc, label, "")
            if row is None or row["repealed"] or piece is None or piece["repealed"]:
                wrong.append(label)
        report.check(
            f"[{date}] {len(NOT_REPEALED[key])} rows once wrongly marked repealed are not",
            not wrong,
            f"marked or missing: {wrong}",
        )
    itr = docs.get("itr")
    if itr is None:
        report.check("itr: the plain-text notices are marked repealed", False, "no document")
    else:
        date = f"itr, current to {itr['currency_iso']}"
        wrong = []
        for label, path in PLAIN_TEXT_NOTICES:
            piece = _piece(corpus, itr, label, path)
            if piece is None or not piece["repealed"] or not piece["own_text"].startswith("[Rep"):
                wrong.append(f"{label}{path}")
        report.check(
            f"[{date}] the five plain-text notices are marked repealed",
            not wrong,
            f"not marked or missing: {wrong}",
        )


def audit(saved: dict[str, Path], db_path: Path = DB_PATH) -> int:
    report = Report()
    registry = load_registry()
    docs: dict = {}
    with CorpusContract(db_path) as corpus:
        for key in LAWS:
            print()
            doc = corpus.latest_document(key) if key in registry else None
            if not report.check(
                f"{key}: the store holds a dated document",
                doc is not None,
                "none -- nothing can be said, and that is a failure, not a skip"
                if doc is None
                else f"current to {doc['currency_iso']}, {doc['source_format']}",
            ):
                continue
            docs[key] = doc
            info = _check_counts_and_labels(report, corpus, key, doc)
            if info is None:
                continue
            _check_structure(report, corpus, key, doc, info)
            raw, why = _read_xml(key, registry[key], saved)
            if raw is None:
                report.check(f"{key}: the official XML could be read to check against", False, why)
                continue
            _check_against_xml(report, corpus, key, doc, info, raw)
        _named_cases(report, corpus, registry, docs)
    print()
    print(f"piece_check: {report.checks} checks, {report.failures} failures")
    print("RESULT " + ("PASS" if not report.failures else "FAILED"))
    return 1 if report.failures else 0


def main(argv: list[str]) -> int:
    saved: dict[str, Path] = {}
    db_path = DB_PATH
    args = list(argv)
    while args:
        arg = args.pop(0)
        if arg == "--db" and args:
            db_path = Path(args.pop(0))
            continue
        if arg != "--xml" or not args or "=" not in args[0]:
            print("usage: piece_check.py [--db PATH] [--xml KEY=FILE ...]", file=sys.stderr)
            return 2
        key, _, name = args.pop(0).partition("=")
        saved[key] = Path(name)
    try:
        return audit(saved, db_path)
    except RefusalError as exc:
        print(f"FAIL  the store could not be opened: {exc}")
        print("RESULT FAILED")
        return 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
