r"""A stand-in for the ``gh`` command, for the selftest of ``contract/issue.py``. It never reaches GitHub.

The selftest puts a small ``gh`` (``gh.cmd`` on Windows) on PATH that runs this file. It keeps one
repository's labels and issues in the JSON file named by ``FAKE_GH_STATE`` and appends every call it
gets (its words, in order) to that file's ``calls``. It answers only the calls ``issue.py`` makes:

    gh label list --search NAME --limit N --json name
    gh label create NAME --description TEXT --color HEX
    gh issue list --label NAME --state open --limit N --json number,title
    gh issue view NUMBER --json body,comments
    gh issue create --title TEXT --label NAME --body-file FILE
    gh issue comment NUMBER --body-file FILE
    gh issue close NUMBER

Anything else exits 1, as does a call whose first two words equal ``FAKE_GH_FAIL`` ("issue create"),
so a test can make one call fail. Standard library only.
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path


def _option(args: list[str], name: str) -> str | None:
    return args[args.index(name) + 1] if name in args and args.index(name) + 1 < len(args) else None


def main(args: list[str]) -> int:
    path = Path(os.environ["FAKE_GH_STATE"])
    state = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    state.setdefault("labels", [])
    state.setdefault("issues", [])
    state.setdefault("calls", [])
    state["calls"].append(args)
    out = ""
    code = 0
    head = " ".join(args[:2])
    if head == os.environ.get("FAKE_GH_FAIL"):
        sys.stderr.write(f"fake gh: {head} fails on purpose\n")
        code = 1
    elif head == "label list":
        out = json.dumps([{"name": name} for name in state["labels"]])
    elif head == "label create":
        state["labels"].append(args[2])
    elif head == "issue list":
        label = _option(args, "--label")
        rows = [i for i in state["issues"] if i["state"] == "open" and label in i["labels"]]
        out = json.dumps([{"number": i["number"], "title": i["title"]} for i in rows])
    elif head == "issue view":
        issue = next(i for i in state["issues"] if str(i["number"]) == args[2])
        out = json.dumps({"body": issue["body"], "comments": [{"body": c} for c in issue["comments"]]})
    elif head == "issue create":
        label = _option(args, "--label")
        if label not in state["labels"]:  # as GitHub does: a label must exist to be put on an issue
            sys.stderr.write(f"fake gh: could not add label: '{label}' not found\n")
            code = 1
        else:
            number = 1 + max([i["number"] for i in state["issues"]] or [0])
            body = Path(_option(args, "--body-file")).read_text(encoding="utf-8")
            state["issues"].append({"number": number, "title": _option(args, "--title"), "labels": [label],
                                    "state": "open", "body": body, "comments": []})
            out = f"https://example.invalid/issues/{number}\n"
    elif head == "issue comment":
        issue = next(i for i in state["issues"] if str(i["number"]) == args[2])
        issue["comments"].append(Path(_option(args, "--body-file")).read_text(encoding="utf-8"))
    elif head == "issue close":
        issue = next(i for i in state["issues"] if str(i["number"]) == args[2])
        issue["state"] = "closed"
    else:
        sys.stderr.write(f"fake gh: no answer for {args!r}\n")
        code = 1
    path.write_text(json.dumps(state, indent=1), encoding="utf-8")
    sys.stdout.write(out)
    return code


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
