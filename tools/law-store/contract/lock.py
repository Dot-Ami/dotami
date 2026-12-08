r"""The lock file: what the last accepted build read, per source (ticket C3).

``tools/law-store/sources.lock.json`` is committed. It is written only by ``build.py --write-lock PATH``,
from the bytes that very build read, and read by ``freshness.py`` each week to say whether the law moved.

Per source it holds:

  * ``page``: the address whose "current to" / "Current as of" line was read, and that date;
  * ``file``: the address of the file the build read (a federal law's XML on the Department's own site,
    Alberta's HTML page), its ``etag``, its ``last_modified``, its ``length`` in bytes and its ``sha256``.

``last_modified`` is kept as a fingerprint (``sha256:`` and the hash of the header's exact words), not as
the header itself: the header carries a time of day, and nothing in this project shows one to a person
(NO TIMES). Compared exactly, the fingerprint tells a changed header from an unchanged one just as well.
A header the site did not send is ``null``: the King's Printer sends neither ETag nor Last-Modified, so
for Alberta the check always reads the page and compares its sha256.

Standard library only; no network here.
"""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path

LOCK_PATH = Path(__file__).resolve().parent.parent / "sources.lock.json"
LOCK_VERSION = 1
ABOUT = (
    "Written by build.py --write-lock from the bytes that build read; read by freshness.py. Do not edit by hand:"
    " refresh it with the Law store workflow's refresh-lock run, which opens a pull request."
)


class LockError(Exception):
    """The lock cannot be read as a lock. The message names why."""


def fingerprint(value: str | None) -> str | None:
    """A header's exact words as ``sha256:<hex>``, or None when the site sent none."""
    if not value:
        return None
    return "sha256:" + hashlib.sha256(value.encode("utf-8")).hexdigest()


def sha256(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def file_entry(address: str, raw: bytes, validators: dict | None) -> dict:
    """The lock's ``file`` part for bytes read from ``address`` with these response validators."""
    validators = validators or {}
    return {
        "address": address,
        "etag": validators.get("etag") or None,
        "last_modified": fingerprint(validators.get("last_modified")),
        "length": len(raw),
        "sha256": sha256(raw),
    }


def validators_match(locked: dict, now: dict) -> tuple[bool, str]:
    """(True, how) when the site's validators now vouch for the locked file's bytes; else (False, why).

    ``now`` is a response's validators (``ingest_xml.response_validators``), with Last-Modified as sent.
    A match needs at least one strong sign present on both sides (the ETag, or Last-Modified) and every
    sign present on both sides equal, the length included. Anything missing means the bytes must be read
    and hashed: missing is never taken for "same".
    """
    signs = []
    if locked.get("etag") and now.get("etag"):
        if locked["etag"] != now["etag"]:
            return False, "its ETag differs from the lock's"
        signs.append("ETag")
    now_lm = fingerprint(now.get("last_modified"))
    if locked.get("last_modified") and now_lm:
        if locked["last_modified"] != now_lm:
            return False, "its Last-Modified differs from the lock's"
        signs.append("Last-Modified")
    if now.get("content_length") is not None and locked.get("length") is not None:
        if int(now["content_length"]) != int(locked["length"]):
            return False, "its length differs from the lock's"
    if not signs:
        return False, "the site sent no ETag or Last-Modified to compare with the lock"
    return True, f"its {' and '.join(signs)} match the lock's"


def load(path: Path) -> dict[str, dict]:
    """The lock's sources by key. Raises LockError when the file is missing or is not a lock."""
    try:
        text = Path(path).read_text(encoding="utf-8")
    except FileNotFoundError:
        raise LockError(f"there is no lock at {path}") from None
    except OSError as exc:
        raise LockError(f"the lock at {path} could not be read ({exc.strerror or exc})") from None
    except UnicodeDecodeError:
        # Saved in another encoding (cp1252), or not text at all: not a lock this tool wrote.
        raise LockError(f"the lock at {path} is not UTF-8 text") from None
    try:
        data = json.loads(text)
    except json.JSONDecodeError as exc:
        raise LockError(f"the lock at {path} is not JSON ({exc.msg}, line {exc.lineno})") from None
    except RecursionError:
        raise LockError(f"the lock at {path} is nested too deeply to be a lock") from None
    if not isinstance(data, dict) or data.get("lock_version") != LOCK_VERSION:
        raise LockError(f"the lock at {path} is not a version {LOCK_VERSION} lock")
    sources = data.get("sources")
    if not isinstance(sources, dict):
        raise LockError(f"the lock at {path} has no sources")
    for key, entry in sources.items():
        # An entry that is a string, a list or null is as broken as one with a part missing.
        entry = entry if isinstance(entry, dict) else {}
        page, file = entry.get("page"), entry.get("file")
        whole = isinstance(page, dict) and isinstance(file, dict) and file.get("sha256") and file.get("address")
        if not whole:
            raise LockError(
                f"the lock's entry for {key} is not whole (it needs page, and file with address and sha256)"
            )
    return sources


def dumps(sources: dict[str, dict]) -> str:
    """The lock's text: keys sorted, one stable shape, so a refresh's diff shows only what moved."""
    data = {"about": ABOUT, "lock_version": LOCK_VERSION, "sources": {k: sources[k] for k in sorted(sources)}}
    return json.dumps(data, indent=2, ensure_ascii=False, sort_keys=False) + "\n"


def write(path: Path, sources: dict[str, dict]) -> None:
    """Write the lock whole or not at all: a temporary file beside it, then one replace."""
    path = Path(path)
    temporary = path.with_name(path.name + ".partial")
    temporary.write_text(dumps(sources), encoding="utf-8", newline="\n")
    os.replace(temporary, path)
