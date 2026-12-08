r"""Has the law moved since the lock? The weekly check (ticket C3).

    python tools/law-store/contract/freshness.py
    python tools/law-store/contract/freshness.py --lock tools/law-store/sources.lock.json --json out.json

For every source the build reads (``build.buildable_sources``: the three federal laws and Alberta's Act)
it compares the site now with ``tools/law-store/sources.lock.json``, the lock the last accepted build
wrote (``build.py --write-lock``, see ``lock.py``):

  * **the page's date.** A federal law's own page (``urls[0]``) is read for its "current to" line, the
    same way the build reads it. Alberta's date is in its ``text_url`` page itself, so that page is read
    from its start only as far as the ``currentToDate`` block;
  * **the file.** Validators first: a HEAD of the federal XML (Alberta: the headers of the same GET).
    When its ETag or Last-Modified (and its length, when sent) match the lock's, the file is the same
    and is not downloaded. When they differ or are missing (the King's Printer sends none; a site that
    refuses HEAD sends none), the whole file is read and its sha256 compared with the lock's.

The state of each source:

  ``SAME``            page date and file as in the lock.
  ``PAGE-DATE-ONLY``  the page's date moved, the file did not. Reported, not red: on 2026-12-06 every
                      federal page read "current to 2026-11-12" while their files had not changed for
                      months; the date is site-wide (skeptic on ticket C, point 1).
  ``MOVED``           the file's bytes changed. Both page dates are given, the lock's and now.
  ``UNREACHABLE``     the page or the file could not be read, or the page shows no date.
  ``NOT-IN-LOCK``     the lock has no entry for it, or its entry names another address than the one
                      the check reads (the registry moved): write the lock again.
  ``LOCK-MISSING``    there is no lock, or it is not one. Nothing is read from the network.

Exit codes: 0 when every source is SAME or PAGE-DATE-ONLY; 1 when any is MOVED, UNREACHABLE,
NOT-IN-LOCK or LOCK-MISSING; 2 a command line it cannot read. ``--json PATH`` also writes the result as
JSON for the workflow's issue step (``issue.py``); ``--json -`` writes it to the output instead of the
lines. Nothing printed or written carries a time of day: dates only, and Last-Modified is never shown.
No request header carries a contact address (``ingest_xml.USER_AGENT``; the selftest checks).
"""

from __future__ import annotations

import http.client
import json
import re
import sys
import urllib.error
from dataclasses import asdict, dataclass
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import build as build_module  # noqa: E402
import ingest_xml  # noqa: E402
import kings_printer  # noqa: E402
import lock as lock_file  # noqa: E402
from corpus_contract import REGISTRY_PATH, RefusalError, load_registry  # noqa: E402

USAGE = "usage: freshness.py [--lock PATH] [--registry PATH] [--json PATH|-]"
RED_STATES = ("MOVED", "UNREACHABLE", "NOT-IN-LOCK", "LOCK-MISSING")
STATES = ("SAME", "PAGE-DATE-ONLY") + RED_STATES
CHUNK = 4_096
# How far into Alberta's page the date block may be (it is near 6 KB on the real page, 2026-12-07).
DATE_BLOCK_LIMIT = 1_000_000
_DATE_BLOCK = re.compile(rb"class\s*=\s*[\"']?currentToDate[\"']?[^>]*>.*?</div\s*>", re.IGNORECASE | re.DOTALL)
_NETWORK_ERRORS = (urllib.error.URLError, OSError, ValueError, http.client.HTTPException)


class _BadCommandLine(Exception):
    """The command line is not one the check reads (exit 2)."""


@dataclass
class Finding:
    key: str
    name: str
    state: str
    lockPageDate: str | None = None  # noqa: N815 -- the JSON's own names
    pageDate: str | None = None  # noqa: N815
    file: str | None = None  # "same (validators)", "same (sha256)", "changed", or None when not read
    why: str = ""

    @property
    def red(self) -> bool:
        return self.state in RED_STATES

    def line(self) -> str:
        return f"{self.key}: {self.state} -- {self.why}"

    def to_json(self) -> dict:
        return dict(asdict(self), red=self.red)


def _why(url: str, exc: BaseException) -> str:
    """One network failure in words, by kind, as the build names them."""
    if isinstance(exc, urllib.error.HTTPError):
        if exc.code == 403:
            return f"{url}: the site refused the read (HTTP 403)"
        if exc.code == 429:
            return f"{url}: the site asked for fewer reads (HTTP 429, too many requests)"
        return f"{url}: the site answered HTTP {exc.code}"
    if isinstance(exc, http.client.IncompleteRead):
        return f"{url}: the answer was cut short while it was read"
    return f"{url}: could not be read ({type(exc).__name__} -- {getattr(exc, 'reason', exc)})"


def _compare(finding: Finding, locked: dict, page_date: str, file_same: bool, how: str) -> Finding:
    """The state from the two facts: did the file change, did the page's date move."""
    finding.pageDate = page_date
    finding.lockPageDate = locked["page"].get("date")
    if not file_same:
        finding.state, finding.file = "MOVED", "changed"
        finding.why = (
            f"the file changed ({how}); page date in the lock {finding.lockPageDate or '-'}, now {page_date}"
        )
    elif page_date != finding.lockPageDate:
        finding.state = "PAGE-DATE-ONLY"
        finding.why = (
            f"the page's date moved (lock {finding.lockPageDate or '-'}, now {page_date}) and the file is the same"
            f" ({how}): reported, not red"
        )
    else:
        finding.state = "SAME"
        finding.why = f"page date {page_date}, as in the lock; the file is the same ({how})"
    return finding


def _hash_file(url: str, locked_file: dict, why_read: str) -> tuple[bool, str]:
    """Read the whole file and compare its sha256 with the lock's: (same, how). Raises on a network failure."""
    raw = ingest_xml.http_get(url)
    now = lock_file.sha256(raw)
    if now == locked_file.get("sha256"):
        return True, f"{why_read}, so it was read whole: its sha256 matches the lock's"
    return False, (
        f"{why_read}; read whole, its sha256 is {now[:12]}..., the lock's {str(locked_file.get('sha256'))[:12]}..."
    )


def check_xml_source(key: str, entry: dict, locked: dict) -> Finding:
    """A federal law: its page's date (GET), then its XML's validators (HEAD), then its bytes if needed."""
    finding = Finding(key, entry.get("name", key), "UNREACHABLE", lockPageDate=locked["page"].get("date"))
    page_date, why = build_module.read_page_date(key, entry, ingest_xml.http_get)
    if not page_date:
        finding.why = why
        return finding
    finding.pageDate = page_date
    url = entry["xml_url"]
    try:
        with ingest_xml.http_open(url, method="HEAD") as response:
            now = ingest_xml.response_validators(response)
    except urllib.error.HTTPError as exc:
        if exc.code not in (405, 501):  # a site that does not answer HEAD is read with GET instead
            finding.why = f"the file's validators: {_why(url, exc)}"
            return finding
        now = {}
    except _NETWORK_ERRORS as exc:
        finding.why = f"the file's validators: {_why(url, exc)}"
        return finding
    match, how = lock_file.validators_match(locked["file"], now)
    if match:
        finding.file = "same (validators)"
        return _compare(finding, locked, page_date, True, how)
    try:
        same, how = _hash_file(url, locked["file"], how)
    except _NETWORK_ERRORS as exc:
        finding.why = f"the file: {_why(url, exc)}"
        return finding
    finding.file = "same (sha256)" if same else None
    result = _compare(finding, locked, page_date, same, how)
    return result


def check_page_source(key: str, entry: dict, locked: dict) -> Finding:
    """Alberta's Act: one GET of its text_url, read only to its date block unless the validators fail."""
    finding = Finding(key, entry.get("name", key), "UNREACHABLE", lockPageDate=locked["page"].get("date"))
    url = entry["text_url"]
    selector = entry.get("currency_selector") or ""
    try:
        with ingest_xml.http_open(url) as response:
            now = ingest_xml.response_validators(response)
            head = b""
            block = None
            while block is None and len(head) < DATE_BLOCK_LIMIT:
                chunk = response.read(CHUNK)
                if not chunk:
                    break
                head += chunk
                block = _DATE_BLOCK.search(head)
            if block is None:
                finding.why = f"{url}: the page has no currentToDate block (no date to compare)"
                return finding
            try:
                date_text = kings_printer.read_date_text(head[: block.end()])
            except kings_printer.PageRefused as exc:
                finding.why = f"{url}: {exc}"
                return finding
            found = build_module.dates_in_text(date_text, selector)
            dates = build_module._distinct(found)  # noqa: SLF001 -- the build's own reading of a date line
            if len(dates) != 1 or not found[0][0]:
                finding.why = f"{url}: the page's currentToDate block shows no single '{selector}' date"
                return finding
            page_date = found[0][0]
            match, how = lock_file.validators_match(locked["file"], now)
            if match:
                # The rest of the page is never read: the site vouches that its bytes are the lock's.
                finding.file = "same (validators)"
                return _compare(finding, locked, page_date, True, how)
            rest = response.read(ingest_xml.MAX_BYTES + 1 - len(head))
            raw = head + rest
            if len(raw) > ingest_xml.MAX_BYTES:
                finding.why = f"{url}: more than {ingest_xml.MAX_BYTES:,} bytes"
                return finding
            # A page cut off before its declared length is unreachable this week, not a changed page.
            ingest_xml.check_whole(raw, now)
    except _NETWORK_ERRORS as exc:
        finding.why = _why(url, exc)
        return finding
    digest = lock_file.sha256(raw)
    same = digest == locked["file"].get("sha256")
    finding.file = "same (sha256)" if same else None
    detail = (
        f"{how}, so the page was read whole: its sha256 matches the lock's" if same
        else f"{how}; read whole, its sha256 is {digest[:12]}..., the lock's {locked['file']['sha256'][:12]}..."
    )
    return _compare(finding, locked, page_date, same, detail)


def check_all(registry: dict[str, dict], lock_path: Path) -> tuple[list[Finding], str, list[str]]:
    """(one finding per source, the lock's problem or "", keys in the lock that are no longer built)."""
    keys = build_module.buildable_sources(registry)
    try:
        locked = lock_file.load(lock_path)
    except lock_file.LockError as exc:
        # Nothing to compare with: nothing is read from the network.
        return [Finding(k, registry[k].get("name", k), "LOCK-MISSING", why=str(exc)) for k in keys], str(exc), []
    findings = []
    for key in keys:
        entry = registry[key]
        name = entry.get("name", key)
        if key not in locked:
            findings.append(
                Finding(key, name, "NOT-IN-LOCK", why="the lock has no entry for it: write the lock again")
            )
            continue
        want = build_module.official_address(entry)
        if locked[key]["file"].get("address") != want:
            findings.append(Finding(
                key, name, "NOT-IN-LOCK", lockPageDate=locked[key]["page"].get("date"),
                why=f"the lock's file address is {locked[key]['file'].get('address')}, but the check reads {want}:"
                    " write the lock again",
            ))
            continue
        checker = check_page_source if build_module.is_text_source(entry) else check_xml_source
        try:
            findings.append(checker(key, entry, locked[key]))
        except Exception as exc:  # noqa: BLE001 -- one source's crash is that source's line, red
            findings.append(Finding(key, name, "UNREACHABLE", lockPageDate=locked[key]["page"].get("date"),
                                    why=f"the check stopped: {type(exc).__name__} -- {exc}"))
    extra = sorted(set(locked) - set(keys))
    return findings, "", extra


def summary(findings: list[Finding]) -> str:
    counts = {state: sum(1 for f in findings if f.state == state) for state in STATES}
    said = ", ".join(f"{n} {state}" for state, n in counts.items() if n)
    if any(f.red for f in findings) or not findings:
        return f"RED -- {said or 'no source checked'} ({len(findings)} sources)"
    return f"FRESH -- {said} ({len(findings)} sources)"


def parse_args(argv: list[str]) -> tuple[Path, Path, str | None]:
    lock_path, registry_path, json_to = lock_file.LOCK_PATH, REGISTRY_PATH, None
    args = list(argv)
    while args:
        arg = args.pop(0)
        name, eq, value = arg.partition("=")
        if name not in ("--lock", "--registry", "--json"):
            raise _BadCommandLine(f"not an option the check reads: {arg!r}")
        if not eq:
            if not args:
                raise _BadCommandLine(f"{name} needs a value")
            value = args.pop(0)
        if name == "--lock":
            lock_path = Path(value)
        elif name == "--registry":
            registry_path = Path(value)
        else:
            json_to = value
    return lock_path, registry_path, json_to


def main(argv: list[str], say=print) -> int:
    try:
        lock_path, registry_path, json_to = parse_args(argv)
    except _BadCommandLine as exc:
        print(f"{exc}\n{USAGE}", file=sys.stderr)
        return 2
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(errors="backslashreplace")
    try:
        registry = load_registry(registry_path)
    except RefusalError as exc:
        say(f"REFUSED -- {exc}")
        return 1
    findings, lock_problem, extra = check_all(registry, lock_path)
    lines = [f.line() for f in findings]
    if lock_problem:
        lines.insert(0, f"LOCK-MISSING -- {lock_problem}; nothing was read from the network")
    lines += [f"{key}: in the lock but no longer built (not checked, not red)" for key in extra]
    lines.append(summary(findings))
    red = any(f.red for f in findings) or bool(lock_problem) or not findings
    result = {
        "tool": "freshness.py",
        "lock": str(lock_path),
        "red": red,
        "summary": lines[-1],
        "lockProblem": lock_problem or None,
        "sources": [f.to_json() for f in findings],
        "extraInLock": extra,
    }
    if json_to == "-":
        say(json.dumps(result, indent=2, ensure_ascii=False))
    else:
        for line in lines:
            say(line)
        if json_to:
            Path(json_to).write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return 1 if red else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
