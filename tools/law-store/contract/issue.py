r"""The weekly check's one issue: open it, comment on it when the state changes, close it when all is well.

    python tools/law-store/contract/issue.py --freshness freshness.json --failed "Piece check" --dry-run
    python tools/law-store/contract/issue.py --freshness freshness.json --run-url https://github.com/...

Run by the ``weekly`` job of ``.github/workflows/law-store.yml`` after ``freshness.py --json`` and the
checks (ticket C3). It talks to GitHub only through the ``gh`` command on PATH (the job gives it a token
with ``issues: write`` and nothing more), and it keeps to these rules:

  * **one issue**, found by its label ``law-store`` among the open issues. When several are open, the
    lowest number is the one, and the others are named in the output;
  * **red** (a source MOVED, UNREACHABLE, NOT-IN-LOCK or LOCK-MISSING, or in a state this step does not
    know; the freshness result missing, or red by its own ``red`` or ``lockProblem``, or naming no source
    at all; or a check named with ``--failed``): with no open issue, the label is created if it is missing and the
    issue is opened with a stable title; with one open, a comment is added only when the state differs
    from the state the issue last recorded;
  * **all well** (every source SAME or PAGE-DATE-ONLY, no check failed): an open issue is closed, with a
    comment saying so; with none open, nothing is done.

The state is recorded in every text this writes, as one machine-readable line in an HTML comment
(``<!-- law-store-state: {...} -->``): each source's state and both page dates, and the failed checks'
names. The run's address is not in it, so the same findings from another run are the same state. The
last such line in the issue (its body, then its comments in order) is the state compared with; a
person's comment holds none and is passed over.

Each failed check is its own line in the issue (a failed Alberta read among them, by name), and so is
each source that is not SAME. Nothing written carries a time of day: dates only (NO TIMES).

``--dry-run`` makes no ``gh`` call at all: it prints what it would do in each case and the text it would
write. Exit codes: 0 done; 1 a ``gh`` call failed (named) or ``gh`` is not on PATH; 2 a command line it
cannot read.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

LABEL = "law-store"
LABEL_COLOR = "B60205"
LABEL_DESCRIPTION = "The law store's weekly check: a law moved on its site, or a check failed"
TITLE = "Law store: the weekly check found a law that moved or a check that failed"
STATE_MARK = "law-store-state:"
STATE_LINE = re.compile(r"<!--\s*law-store-state:\s*(\{.*?\})\s*-->")
RED_STATES = ("MOVED", "UNREACHABLE", "NOT-IN-LOCK", "LOCK-MISSING")
WELL_STATES = ("SAME", "PAGE-DATE-ONLY")
USAGE = "usage: issue.py --freshness PATH [--failed NAME ...] [--run-url URL] [--dry-run]"

# What a person does about each state, said once in the issue for the states it holds.
TO_DO = {
    "MOVED": (
        "**MOVED**: the law's file changed on its site. Read what changed, then run the Law store workflow by hand"
        " (Actions, Law store, Run workflow, job `refresh-lock`); it builds the store again, writes the new lock"
        " and opens a pull request with it. Merging that pull request is the maintainer's click."
    ),
    "UNREACHABLE": (
        "**UNREACHABLE**: the page or the file could not be read this week. If it lasts, open the page in"
        " DotAmi's own browser; the check never tries to get past a block."
    ),
    "NOT-IN-LOCK": "**NOT-IN-LOCK**: the lock has no entry for this source, or an old address: refresh the lock.",
    "LOCK-MISSING": "**LOCK-MISSING**: `tools/law-store/sources.lock.json` is missing or broken: refresh the lock.",
}


class _BadCommandLine(Exception):
    """The command line is not one this step reads (exit 2)."""


class GhFailed(Exception):
    """A gh call failed. The message names the call and what gh said."""


# --- what the findings say ---------------------------------------------------------------------


def load_freshness(path: Path | None) -> tuple[dict | None, str]:
    """(the freshness result, "") or (None, why it is not there)."""
    if path is None:
        return None, "no freshness result was given"
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None, f"the freshness check left no result at {path}"
    except (OSError, ValueError) as exc:
        return None, f"the freshness result at {path} could not be read ({type(exc).__name__})"
    if not isinstance(data, dict) or not isinstance(data.get("sources"), list):
        return None, f"the freshness result at {path} is not one freshness.py writes"
    return data, ""


def freshness_red(freshness: dict | None) -> bool:
    """Red by the freshness result's own word, beyond its sources' states.

    freshness.py is red with a broken lock or with no source checked at all (a registry with nothing to
    build), and then its sources list can be empty: an empty list is never "every law as in the lock".
    A missing result is not counted here: main() names it as a failed check.
    """
    if freshness is None:
        return False
    return freshness.get("red") is not False or bool(freshness.get("lockProblem")) or not freshness.get("sources")


def state_of(freshness: dict | None, failed: list[str]) -> dict:
    """The state to record: each source's state and dates, the failed checks, sorted, and whether the
    freshness result called itself red."""
    sources = {}
    for number, source in enumerate((freshness or {}).get("sources", [])):
        if not isinstance(source, dict):
            source = {"state": None}
        key = str(source.get("key") or f"source {number + 1} (no key)")
        sources[key] = [source.get("state"), source.get("lockPageDate"), source.get("pageDate")]
    return {"sources": dict(sorted(sources.items())), "failed": sorted(set(failed)),
            "freshnessRed": freshness_red(freshness)}


def is_red(state: dict) -> bool:
    # Only SAME and PAGE-DATE-ONLY are well: a state this step does not know (or none) is red, never quiet.
    return (bool(state["failed"]) or bool(state.get("freshnessRed"))
            or any(v[0] not in WELL_STATES for v in state["sources"].values()))


def state_line(state: dict) -> str:
    return f"<!-- {STATE_MARK} {json.dumps(state, separators=(',', ':'), ensure_ascii=False)} -->"


def last_state(texts: list[str]) -> dict | None:
    """The last recorded state in these texts (the issue's body, then its comments), or None."""
    found = None
    for text in texts:
        for match in STATE_LINE.finditer(text or ""):
            try:
                found = json.loads(match.group(1))
            except ValueError:
                continue
    return found


def _source_line(source: dict) -> str:
    # freshness.py's own sentence already gives the page dates (the lock's and now) where they matter.
    if not isinstance(source, dict):
        return "- a source the freshness result does not describe (counted as red)"
    state = source.get("state")
    unknown = "" if state in WELL_STATES + RED_STATES else " (a state this step does not know: counted as red)"
    return (f"- `{source.get('key', '?')}` {source.get('name', '')}: **{state}**{unknown}:"
            f" {source.get('why', '')}")


def body_for(freshness: dict | None, failed: list[str], state: dict, run_url: str, closing: bool) -> str:
    """The text of the issue, or of a comment on it. Dates only."""
    lines = [state_line(state), ""]
    if closing:
        lines.append("The weekly check found every law as in the lock (SAME, or only the page's date moved) and"
                     " every check passed, so this issue is closed.")
    else:
        lines.append("The weekly check of the law store found something to look at.")
    lines += ["", "**Each law, compared with `tools/law-store/sources.lock.json`**"]
    sources = (freshness or {}).get("sources", [])
    if freshness is None:
        lines.append("- No freshness result: see the failed checks below.")
    elif freshness.get("lockProblem"):
        lines.append(f"- The lock: {freshness['lockProblem']}.")
    if freshness is not None and not sources:
        lines.append("- No law was checked at all: the freshness result names no source, and that is red.")
    elif freshness is not None and freshness.get("red") is not False and not any(
            isinstance(s, dict) and s.get("state") not in WELL_STATES for s in sources):
        lines.append(f"- The freshness check called itself red: {freshness.get('summary') or 'no summary given'}.")
    lines += [_source_line(s) for s in sources]
    if failed:
        lines += ["", "**Checks that failed** (each on its own line)"]
        lines += [f"- {name}" for name in sorted(set(failed))]
    held = [s.get("state") for s in sources if isinstance(s, dict)]
    if freshness is not None and freshness.get("lockProblem"):
        held.append("LOCK-MISSING")
    to_do = [TO_DO[s] for s in RED_STATES if s in held]
    if to_do and not closing:
        lines += ["", "**What to do**"] + [f"- {text}" for text in to_do]
    if run_url:
        lines += ["", f"The run: {run_url}"]
    return "\n".join(lines) + "\n"


# --- gh ----------------------------------------------------------------------------------------


class Gh:
    """Runs the ``gh`` on PATH. Every call's words are kept, for the output."""

    def __init__(self) -> None:
        self.program = shutil.which("gh")
        self.calls: list[list[str]] = []

    def run(self, *args: str) -> str:
        if not self.program:
            raise GhFailed("gh is not on PATH")
        self.calls.append(list(args))
        done = subprocess.run(
            [self.program, *args], capture_output=True, text=True, encoding="utf-8", errors="replace", check=False
        )
        if done.returncode != 0:
            raise GhFailed(f"gh {' '.join(args[:2])} failed (exit {done.returncode}): {done.stderr.strip()[:300]}")
        return done.stdout

    def json(self, *args: str):
        out = self.run(*args)
        try:
            return json.loads(out or "null")
        except ValueError:
            raise GhFailed(f"gh {' '.join(args[:2])} did not answer JSON") from None

    def with_body(self, args: list[str], body: str) -> str:
        """A call that takes a body, given as a file: no shell ever reads the text."""
        handle, name = tempfile.mkstemp(suffix=".md")
        try:
            with os.fdopen(handle, "w", encoding="utf-8", newline="\n") as out:
                out.write(body)
            return self.run(*args, "--body-file", name)
        finally:
            os.unlink(name)


def ensure_label(gh: Gh, say) -> None:
    names = {row.get("name") for row in gh.json("label", "list", "--search", LABEL, "--limit", "100", "--json", "name")
             or []}
    if LABEL not in names:
        gh.run("label", "create", LABEL, "--description", LABEL_DESCRIPTION, "--color", LABEL_COLOR)
        say(f"created the label {LABEL}")


def act(freshness: dict | None, failed: list[str], run_url: str, gh: Gh, say) -> None:
    """Find the issue, then open, comment, close or leave it, by the rules above."""
    state = state_of(freshness, failed)
    red = is_red(state)
    open_issues = gh.json("issue", "list", "--label", LABEL, "--state", "open", "--limit", "100",
                          "--json", "number,title") or []
    open_issues = sorted(open_issues, key=lambda row: row["number"])
    if len(open_issues) > 1:
        others = ", ".join(f"#{row['number']}" for row in open_issues[1:])
        say(f"more than one open issue has the label {LABEL}: using #{open_issues[0]['number']}; also open: {others}")
    if not open_issues:
        if not red:
            say("all well, and no open issue: nothing to do")
            return
        ensure_label(gh, say)
        out = gh.with_body(["issue", "create", "--title", TITLE, "--label", LABEL],
                           body_for(freshness, failed, state, run_url, closing=False))
        say(f"opened the issue: {out.strip()}")
        return
    number = str(open_issues[0]["number"])
    if not red:
        gh.with_body(["issue", "comment", number], body_for(freshness, failed, state, run_url, closing=True))
        gh.run("issue", "close", number)
        say(f"all well: commented on and closed #{number}")
        return
    view = gh.json("issue", "view", number, "--json", "body,comments") or {}
    texts = [view.get("body") or ""] + [c.get("body") or "" for c in view.get("comments") or []]
    if last_state(texts) == state:
        say(f"#{number} already records this state: no comment")
        return
    gh.with_body(["issue", "comment", number], body_for(freshness, failed, state, run_url, closing=False))
    say(f"the state changed: commented on #{number}")


def dry_run(freshness: dict | None, failed: list[str], run_url: str, say) -> None:
    state = state_of(freshness, failed)
    say("DRY RUN -- no gh call is made.")
    say(f"Would look for the open issue labelled {LABEL} (the lowest number, when several).")
    if is_red(state):
        say(f"Red. With none open: would create the label {LABEL} if missing, then open an issue titled")
        say(f"  {TITLE}")
        say("With one open: would comment only if its last recorded state differs from this one.")
        say("The text it would write:")
        say(body_for(freshness, failed, state, run_url, closing=False))
    else:
        say("All well. With none open: nothing. With one open: would comment and close it, with this text:")
        say(body_for(freshness, failed, state, run_url, closing=True))


def parse_args(argv: list[str]) -> tuple[Path | None, list[str], str, bool]:
    freshness, failed, run_url, dry = None, [], "", False
    args = list(argv)
    while args:
        arg = args.pop(0)
        if arg == "--dry-run":
            dry = True
            continue
        name, eq, value = arg.partition("=")
        if name not in ("--freshness", "--failed", "--run-url"):
            raise _BadCommandLine(f"not an option this step reads: {arg!r}")
        if not eq:
            if not args:
                raise _BadCommandLine(f"{name} needs a value")
            value = args.pop(0)
        if name == "--freshness":
            freshness = Path(value)
        elif name == "--failed":
            if value.strip():
                failed.append(value.strip())
        else:
            run_url = value
    if freshness is None:
        raise _BadCommandLine("--freshness PATH is required")
    return freshness, failed, run_url, dry


def default_run_url() -> str:
    """This run's page on GitHub, from the variables every Actions run sets; "" elsewhere."""
    server, repo, run = (os.environ.get(k, "") for k in ("GITHUB_SERVER_URL", "GITHUB_REPOSITORY", "GITHUB_RUN_ID"))
    return f"{server}/{repo}/actions/runs/{run}" if server and repo and run else ""


def main(argv: list[str], say=print) -> int:
    try:
        path, failed, run_url, dry = parse_args(argv)
    except _BadCommandLine as exc:
        print(f"{exc}\n{USAGE}", file=sys.stderr)
        return 2
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(errors="backslashreplace")
    freshness, missing = load_freshness(path)
    if missing:
        failed = failed + [f"Freshness check: {missing}"]
    run_url = run_url or default_run_url()
    if dry:
        dry_run(freshness, failed, run_url, say)
        return 0
    try:
        act(freshness, failed, run_url, Gh(), say)
    except GhFailed as exc:
        say(f"FAILED -- {exc}")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
