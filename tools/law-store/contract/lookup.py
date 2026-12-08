r"""Read one provision, through the contract, as JSON -- DotAmi's "show me the words" (S2.5.4i).

    python tools/law-store/contract/lookup.py --source itr --label "Sch. II Class 50"
    python tools/law-store/contract/lookup.py --source ita --label 20 --sub "(1)(a)"

Why this exists: every write-off entry in DotAmi cites a section of the Act; the citation was
a link to a 7 MB page. This prints the provision's own text, its currency date and where it
came from, so the app can show the words on the screen. It reads through ``CorpusContract``
-- never its own SQL -- so the same refusals apply: an unregistered source, an undated
document, a label that is not there all come back as ``{"found": false, "reason": ...}``,
never as a guess.

``--sub`` names a PLACE inside the section: ``(12)``, ``(12)(a)(ii)``, ``(1)"term"``. Each
place the Act has is a row of its own (``piece``), and the answer is that row's words and
those of everything under it. A place that is not a row is REFUSED: the answer is
``found: false`` with ``sectionFound: true``, the section's own header, and the reason. It is
never answered with a neighbouring paragraph's words. When the caller left out a formula
letter and exactly one place matches, ``didYouMean`` names it; the look-up never answers
with it.

Without ``--sub`` the section's whole text is answered from its row, on any document (a
source served from its older HTML copy has no pieces and still answers).

An answer that carries words also carries ``notice`` (the registry's notice for the source,
filled with its title, the page's date and the page's address) and ``noticeComplete`` (false
while a part of it is still a blank, such as Alberta's year). A refusal carries neither.

Every ``reason`` is one of the sentences below, so the words on the panel are fixed, say only
where the store has nothing, and hold no verdict on the law and no time.
"""

from __future__ import annotations

import argparse
import json
import re
import sqlite3
import sys
from pathlib import Path
from typing import Any

import yaml

from corpus_contract import (
    DB_PATH,
    REGISTRY_PATH,
    CorpusContract,
    RefusalError,
    load_registry,
)

SNIPPET_MAX = 4000

# The sentences a look-up can return (the selftest holds its own written-out copy of them).
REASON_NO_PLACE = "Section {label} of {name} has no place {path}."
REASON_NO_SECTION = "no provision labelled '{label}' in {name}"
REASON_NO_PIECES = (
    "The stored copy of {name} is not cut into pieces, so a place inside a section"
    " cannot be looked up."
)
REASON_NOT_HELD = "Places inside {label} of {name} are not held."
REASON_REBUILD = "Build the store with these tools to use it."
REASON_NO_SOURCE = "source '{source}' is not in the legal-basis registry"
REASON_NO_DOCUMENT = "no dated document ingested for '{source}'"
# A document stored with no section rows: half loaded (stored by a tool that does not cut it
# into sections, or before its sections were written). Nothing in it can be found, so it is
# refused whole rather than answered with "no provision labelled ..." for every label.
REASON_NO_PROVISIONS = "The stored copy of {name} has no sections, so nothing in it can be looked up."
# The store file or the registry is there but cannot be read: garbage, cut short, a folder,
# a table missing, YAML that does not parse. Fixed words, never the library's own message.
REASON_DAMAGED = "The store or its registry could not be read. Build the store with these tools again."
# The command line itself was not one the look-up reads (a missing --label, an unknown option).
REASON_BAD_ARGUMENTS = "The look-up takes --source, --label and an optional --sub, each with one value."

# The options that take a value. A value that starts with "-" ("--sub -x") would be read by
# argparse as another option, so each is glued to its value ("--sub=-x") before parsing.
VALUE_OPTIONS = ("--source", "--label", "--sub")

# A formula letter in a place is square-bracketed: (2)[A](c.3). A caller reading the Act's
# printed page does not see it, so it is the one thing a hint may add.
FORMULA_LETTER = re.compile(r"\[[^\]]*\]")


def did_you_mean(paths: list[str], sub: str) -> str | None:
    """The one place that is ``sub`` once its formula letters are put back, or None.

    Only a formula letter is added, never a guess at what the caller meant, and only when
    exactly one place fits: with two the look-up says nothing.
    """
    matches = {path for path in paths if path != sub and FORMULA_LETTER.sub("", path) == sub}
    return matches.pop() if len(matches) == 1 else None


def _dates(document) -> dict[str, Any]:
    """The document's two dates (migration 0009), kept apart.

    ``pageDate`` is the "current to" date the source's own page printed when the store was
    built (build.py): the date to cite. ``fileDate`` is the date inside the file, which can be
    months older. ``documentCurrency`` keeps its old meaning (the file's date), so a caller
    that reads it is unchanged. ``pageDate`` is null when no page was read, never filled in from
    the file's date.

    A document read from an HTML page (``sourceFormat: "html"``, Alberta's Act) has no file of
    its own: its one date is the page's, read from the same bytes as its words. ``fileDate`` is
    then null, so the answer never shows two equal dates as if a file had agreed with its page;
    ``documentCurrency`` is that page's date.
    """
    return {
        "documentCurrency": document["currency_iso"],
        "pageDate": document["page_date"],
        "fileDate": document["currency_iso"] if document["source_format"] == "xml" else None,
    }


def notice_for(entry: dict, document) -> tuple[dict[str, Any] | None, bool]:
    """The notice that travels with words from this source, filled, and whether it is complete.

    The registry's ``notice`` holds the words picked for each source, with ``{title}``,
    ``{date_phrase}``, ``{page_url}`` and ``{year}`` where they go. ``{date_phrase}`` (", current
    to <date>") is filled from the document's page date, and left out when the store holds none:
    never "current to None", never the file's date. ``{year}`` is the registry's ``year``; while that
    is null (Alberta: the King's Printer has not said which year) the notice keeps a visible
    "[year]". Either gap makes it not complete. No notice registered: (None, False).

    ``pageUrl`` is the registry's ``urls[0]``, the citable page, for every source. For Alberta that
    is the King's Printer's landing address, while the date and the words were read from its
    ``text_url`` (the landing address draws the same Act with JavaScript).
    """
    spec = entry.get("notice")
    if not isinstance(spec, dict) or not isinstance(spec.get("template"), str):
        return None, False
    template = " ".join(spec["template"].split())
    title = spec.get("title") or ""
    page_date = document["page_date"]
    page_url = (entry.get("urls") or [None])[0]
    complete = bool(title) and bool(page_url)
    date_phrase = ""
    if "{date_phrase}" in template:
        if page_date and spec.get("date_phrase"):
            date_phrase = str(spec["date_phrase"]).format(page_date=page_date)
        else:
            complete = False
    year = spec.get("year")
    if "{year}" in template and year is None:
        complete = False
    text = template.format(
        title=title, date_phrase=date_phrase, page_url=page_url or "", year="[year]" if year is None else year
    )
    filled = {
        "text": text,
        "title": title,
        "pageDate": page_date,
        "pageUrl": page_url,
        "licenceUrl": spec.get("licence_url"),
    }
    return filled, complete


def _header(source: str, entry: dict, document, provision) -> dict[str, Any]:
    """What every answer about a section carries, found or refused."""
    return {
        "source": source,
        "sourceName": entry.get("name"),
        "citation": entry.get("citation"),
        "officialUrl": (entry.get("urls") or [None])[0],
        "textUrl": entry.get("text_url"),
        "documentId": document["id"],
        **_dates(document),
        "sourceFormat": document["source_format"],
        "label": provision["label"],
        "heading": provision["heading"],
        "inforceStart": provision["inforce_start"],
        "lastAmended": provision["last_amended"],
        "repealed": bool(provision["repealed"]),
    }


def _refused_place(header: dict, sub: str, reason: str) -> dict[str, Any]:
    """The section exists, the place does not: no words at all, so nothing can be mistaken."""
    return {
        "found": False,
        "reason": reason,
        "sectionFound": True,
        **header,
        "focus": {"sub": sub, "found": False},
    }


def lookup(
    contract: CorpusContract,
    registry: dict[str, dict],
    source: str,
    label: str,
    sub: str | None = None,
) -> dict[str, Any]:
    """The whole answer as one dict. Never raises for a miss; raises only on a broken store.

    The contract (already open) and the registry are arguments so a test can point the
    look-up at a temporary store.
    """
    entry = registry.get(source)
    if entry is None:
        return {"found": False, "reason": REASON_NO_SOURCE.format(source=source)}
    name = entry.get("name", source)

    document = contract.latest_document(source)
    if document is None:
        return {"found": False, "reason": REASON_NO_DOCUMENT.format(source=source)}
    if not contract.has_provisions(document["id"]):
        return {"found": False, "reason": REASON_NO_PROVISIONS.format(name=name), **_dates(document)}
    provision = contract.find_provision(document["id"], label)
    if provision is None:
        return {
            "found": False,
            "reason": REASON_NO_SECTION.format(label=label, name=name),
            **_dates(document),
        }
    header = _header(source, entry, document, provision)

    sub = (sub or "").strip() or None
    focus: dict[str, Any] | None = None
    read_through = "CorpusContract: latest_document -> find_provision -> provision_text"
    if sub:
        if not contract.has_pieces(document["id"]):
            return _refused_place(header, sub, REASON_NO_PIECES.format(name=name))
        paths = contract.list_piece_paths(document["id"], label)
        if not paths:
            return _refused_place(header, sub, REASON_NOT_HELD.format(label=label, name=name))
        piece = contract.find_piece(document["id"], label, sub)
        if piece is None:
            refused = _refused_place(
                header, sub, REASON_NO_PLACE.format(label=label, name=name, path=sub)
            )
            hint = did_you_mean(paths, sub)
            if hint:
                refused["didYouMean"] = hint
            return refused
        whole = contract.piece_text(piece)
        focus = {
            "sub": sub,
            "found": True,
            "path": piece["path"],
            "heading": piece["heading"],
            "snippet": whole[:SNIPPET_MAX],
            "truncated": len(whole) > SNIPPET_MAX,
        }
        read_through = "CorpusContract: ... -> find_provision -> find_piece -> piece_text"

    text = contract.provision_text(provision)
    provenance = [
        {
            "source": row["source"],
            "sourceRef": row["source_ref"],
            "recordedBy": row["recorded_by"],
            "recordedAt": row["recorded_at"],
            "confidence": row["confidence"],
        }
        for row in contract.provenance_for("provision", provision["id"])
    ]
    # The notice goes with the words, so only an answer that carries words has one.
    notice, notice_complete = notice_for(entry, document)
    return {
        "found": True,
        **header,
        "text": text,
        "textLength": len(text),
        "focus": focus,
        "notice": notice,
        "noticeComplete": notice_complete,
        "provenance": provenance,
        "readThrough": read_through,
    }


class _BadArguments(Exception):
    """argparse wanted to print a usage error and exit 2; the look-up answers in JSON instead."""


class _Parser(argparse.ArgumentParser):
    def error(self, message: str) -> None:  # type: ignore[override]
        raise _BadArguments(message)


class _Unreadable(Exception):
    """The registry parsed, but not into the shape every reader of it expects."""


def _glue_values(argv: list[str]) -> list[str]:
    """``--sub -x`` becomes ``--sub=-x``: the word after a value option IS its value."""
    out: list[str] = []
    i = 0
    while i < len(argv):
        if argv[i] in VALUE_OPTIONS and i + 1 < len(argv):
            out.append(f"{argv[i]}={argv[i + 1]}")
            i += 2
        else:
            out.append(argv[i])
            i += 1
    return out


def _read_registry(path: Path) -> dict[str, dict]:
    """The registry, refused as unreadable unless it is a mapping of mappings."""
    try:
        registry = load_registry(path)
    except (AttributeError, TypeError) as exc:  # YAML that parsed into a list or a bare word
        raise _Unreadable(path) from exc
    if not isinstance(registry, dict) or not all(
        isinstance(entry, dict) and isinstance(entry.get("urls") or [], list)
        for entry in registry.values()
    ):
        raise _Unreadable(path)
    return registry


def main(argv: list[str], *, db_path: Path = DB_PATH, registry_path: Path = REGISTRY_PATH) -> int:
    """Print the answer as one line of JSON. Exit 0 when found, 1 for every refusal.

    Every way it can fail ends the same way: bad arguments, a store that cannot be read, a
    registry that does not parse. A caller reads one line of JSON, never a traceback or a
    usage message. The two paths are only for a test: the command line always reads the store
    beside this file.
    """
    parser = _Parser(description=__doc__.splitlines()[0])
    parser.add_argument("--source", required=True, help="registry key: ita, itr, cbca, abca")
    parser.add_argument(
        "--label", required=True, help='provision label, e.g. "20" or "Sch. II Class 50"'
    )
    parser.add_argument(
        "--sub", default=None, help='a place inside the section, e.g. "(1)(a)" or "(2)[A](c.3)"'
    )
    try:
        args = parser.parse_args(_glue_values(list(argv)))
        registry = _read_registry(registry_path)
        with CorpusContract(db_path, registry_path) as contract:
            result = lookup(contract, registry, args.source, args.label, args.sub)
    except _BadArguments:
        result = {"found": False, "reason": REASON_BAD_ARGUMENTS}
    except RefusalError as exc:
        # The contract's own refusal (a store of the old shape, none at all), and the one thing
        # to do about it.
        result = {"found": False, "reason": f"{str(exc).rstrip('.')}. {REASON_REBUILD}"}
    except (sqlite3.Error, yaml.YAMLError, OSError, UnicodeDecodeError, _Unreadable):
        # A damaged file: the library's message names pages and offsets, not what to do.
        result = {"found": False, "reason": REASON_DAMAGED}
    json.dump(result, sys.stdout, ensure_ascii=True)  # ASCII-safe: Windows consoles are cp1252
    sys.stdout.write("\n")
    return 0 if result.get("found") else 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
