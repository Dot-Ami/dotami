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

Every ``reason`` is one of the sentences below, so the words on the panel are fixed, say only
where the store has nothing, and hold no verdict on the law and no time.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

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


def _header(source: str, entry: dict, document, provision) -> dict[str, Any]:
    """What every answer about a section carries, found or refused."""
    return {
        "source": source,
        "sourceName": entry.get("name"),
        "citation": entry.get("citation"),
        "officialUrl": (entry.get("urls") or [None])[0],
        "textUrl": entry.get("text_url"),
        "documentId": document["id"],
        "documentCurrency": document["currency_iso"],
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
    provision = contract.find_provision(document["id"], label)
    if provision is None:
        return {
            "found": False,
            "reason": REASON_NO_SECTION.format(label=label, name=name),
            "documentCurrency": document["currency_iso"],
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
    return {
        "found": True,
        **header,
        "text": text,
        "textLength": len(text),
        "focus": focus,
        "provenance": provenance,
        "readThrough": read_through,
    }


def main(argv: list[str], *, db_path: Path = DB_PATH, registry_path: Path = REGISTRY_PATH) -> int:
    """Print the answer as one line of JSON. Exit 0 when found, 1 for every refusal.

    The two paths are only for a test: the command line always reads the store beside this file.
    """
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--source", required=True, help="registry key: ita, itr, cbca, abca")
    parser.add_argument(
        "--label", required=True, help='provision label, e.g. "20" or "Sch. II Class 50"'
    )
    parser.add_argument(
        "--sub", default=None, help='a place inside the section, e.g. "(1)(a)" or "(2)[A](c.3)"'
    )
    args = parser.parse_args(argv)
    try:
        registry = load_registry(registry_path)
        with CorpusContract(db_path, registry_path) as contract:
            result = lookup(contract, registry, args.source, args.label, args.sub)
    except RefusalError as exc:
        # The contract's own refusal (a store of the old shape, none at all), and the one thing
        # to do about it.
        result = {"found": False, "reason": f"{str(exc).rstrip('.')}. {REASON_REBUILD}"}
    json.dump(result, sys.stdout, ensure_ascii=True)  # ASCII-safe: Windows consoles are cp1252
    sys.stdout.write("\n")
    return 0 if result.get("found") else 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
