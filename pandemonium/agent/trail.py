"""Reads from the end of a conversation whether an agent gets anywhere: does it go in circles, did it stop, did it leave something off?

Only what leaves little doubt counts, because a false alarm costs more than a circle that is noticed later:
- a circle is the same command with the same error three times (or five times with any error), or the same error from different commands four times,
  over some minutes, with no success of it and no message from you in between. Commands that only look or wait do not count;
- left off is a turn whose last sentence says that it goes on, or whose last tests failed without a word about it.
Whether that matters now is decided in the hub (patrol.py).
"""

import hashlib
import re

from . import text as T
from .ends import JUDGE

J = {"re": re}
exec(JUDGE, J)                              # RUN, bare and judged: the same eyes as for loose ends
SAME, ANY, SPREAD = 3, 5, 4                 # the same command with the same error; with any error; the same error from several commands
SPAN = 120                                  # seconds between the first and the last failure
PAST = 8                                    # so many other results later, it does something else by now
EVERY = 5                                   # seconds between two looks at a conversation that grows
SHOWN = re.compile(r"\s*(?:\d?>&\d|\d?>\s*/dev/null|\|\s*(?:tail|head|cat)\b[^|;&\n]*)\s*\Z")      # how the output is looked at makes no other command
LOOKS = re.compile(r"(?:(?:e|f|z)?grep|rg|ag|diff|cmp|test|\[\[?|pgrep|which|type|command|ls|lsof|false|expr|stat|git\s+(?:diff|grep|merge-base|show-ref|ls-files|check-ignore)|gh\s+(?:pr\s+checks|run\s+(?:view|watch|list))|ssh|scp|ping6?|nc|curl|wget|pg_isready|systemctl\s+(?:is-active|status)|docker\s+(?:ps|inspect)|kubectl\s+(?:get|wait|rollout\s+status))(?![\w-])")       # they fail to say no
WAITS = re.compile(r"(?:^|[|&;(\n]|\b(?:do|then|else|time)\s)\s*(?:sleep|until|while|watch|wait|retry|timeout)(?![\w./:-])")
TELLS = re.compile(r"(?i)error|fail|fatal|exception|panic|denied|refused|not found|no such|cannot|can't|unable|undefined|unexpected|invalid|missing|timed out|✗|✕")
VARIES = [(re.compile(p), "#") for p in (r"0x[0-9a-fA-F]+", r"\b[0-9a-f]{12,}\b", r"\d{4}-\d\d-\d\d[T ]?", r"\b\d{1,2}:\d\d(?::\d\d)?(?:[.,]\d+)?\b", r"\b\d+(?:\.\d+)?\s?(?:ms|s|sec|seconds?|min|minutes?)\b", r"(?i)\b(?:line|pid|port|column|col)[ :=]*\d+", r":\d+(?::\d+)?\b", r"/tmp/\S+|/var/folders/\S+")]
GOES = re.compile(r"(?:(?:ok(?:ay)?|good|great|right|now|next|then|first|so|and|perfect)[,:.!]?\s+)*(?:let me|i(?:'ll|’ll| will| am going to|'m going to|’m going to))\s+(?:(?:now|next|also|then|just|quickly|first)\s+)*"
                  r"(?:run|re-?run|check|fix|add|update|write|look|start|continue|go on|implement|test|try|build|move|read|change|create|wire|make|do|finish|verify|investigate|search|commit|clean|remove|replace|rename|refactor|see|find|open|apply|set up|install|debug|adjust|handle|use|work|proceed|take|inspect|examine|confirm|edit|rewrite|extend|convert|patch)\b", re.I)
HEAD = re.compile(r"(?:now|next|then)\b[^.!?]*:\Z", re.I)
OPEN = re.compile(r"(?i)\b(?:if|when|once|until|unless|whenever|wait|later|after|you|your|tomorrow|tonight|in (?:an?|a few|half an?|\d+) (?:seconds?|minutes?|hours?|days?)|at \d)\b|\?")
TOLD = re.compile(r"(?i)\bfail|\bred\b|\bbroken?\b|\berrors?\b|n['’]t pass|not (?:yet )?pass|\?\s*\Z")
LIMIT = re.compile(r"(?i)(?:usage|weekly|daily|hourly|session|5-hour|rate|spending|credit|opus|sonnet|fable)[ -]limit|hit your\b.{0,30}\blimit|out of (?:credits|usage)|quota")


def same(command):
    """A command without what only shows its output differently."""
    c = " ".join(command[:20000].split())
    for _ in range(4):
        head, tail = c[:-300], c[-300:]             # only its end is looked at
        c, before = head + SHOWN.sub("", tail), c
        if c == before:
            break
    return c


def wider(command, other):
    """Whether one run of tests covers another: the same program, and each of its words is the beginning of one there. `pytest tests` covers `pytest -x tests/test_a.py`."""
    if len(command) + len(other) > 4000:
        return False
    a, b = ([w for w in c.split() if not w.startswith("-")] for c in (command, other))
    return bool(a) and bool(b) and a[0] == b[0] and all(any(w == v or v.startswith(w.rstrip("/") + "/") or v.startswith(w + "::") for v in b) for w in a)


def only_looks(command):
    """Whether a failure of it is an answer, or it waits for something."""
    last = re.split(r"\|\||&&|[|;\n]", J["bare"](command).strip())[-1].strip()
    return bool(WAITS.search(command) or LOOKS.match(re.sub(r"^(?:\w+=\S*\s+|!\s+|command\s+)*", "", last)))


def gist(out):
    """What an error says, without what is new each time, and the line to show. ("", "") when it says nothing."""
    rows = [x.strip() for x in re.sub(r"\x1b\[[0-9;?]*[A-Za-z]", "", out).splitlines() if x.strip()]
    rows = rows[1:] if rows and re.match(r"(?:Error: )?Exit code \d+\Z", rows[0]) else rows
    some = [x for x in rows if TELLS.search(x)][-5:] or rows[-3:]
    if not some:
        return "", ""
    core = "\n".join(some)[-2000:]
    for shape, sign in VARIES:
        core = shape.sub(sign, core)
    return hashlib.sha256(core.encode("utf-8", "replace")).hexdigest()[:12], T.line(some[-1], 600)


def result(e):
    """How a command ended: (failed, worked, what it said). Neither when nobody can say."""
    command, out = str(e.get("detail") or ""), str(e.get("output") or "")
    m = re.match(r"(?:Error: )?Exit code (\d+)", out)
    code = int(m.group(1)) if m else 0 if e["state"] == "done" else None
    if J["RUN"].search(J["bare"](command)):
        how = J["judged"](out, code if code is not None or e.get("name") != "Command" else 1, J["bare"](command))[0]
        return how == "failed" or how == "unknown" and 0 < (code or 0) < 124, how == "passed", out          # a pipe that ends with an error has one
    if e["state"] == "done":
        return False, True, out
    known = m or e.get("name") == "Command"                 # without a code, you or the rules said no, or it was stopped
    return bool(known and not only_looks(command)), False, out


def goes_on(text):
    """Whether the last sentence says that it does something now."""
    rows = [x.strip() for x in text.strip().splitlines() if x.strip()]
    if not rows or rows[-1].startswith("```"):
        return False
    row = re.sub(r"[*_`]+", "", re.sub(r"^(?:[-•>]|\d+\.|#+)\s+", "", rows[-1])).strip()
    last = re.split(r"(?<=[.!?…])\s+", row)[-1]
    return not OPEN.search(row) and bool(GOES.match(last) or HEAD.match(last))


def walk(entries, error=""):
    """{loop, left, wrong, runs}, each only when there is something: a circle, a turn that was left off, what stopped it, since when its command runs."""
    runs, errors, tests, said, n, busy = {}, {}, None, None, 0, None
    for e in entries:
        kind, at = e.get("kind"), e.get("at") or 0
        if kind in ("you", "from"):
            runs, errors, tests, said, busy = {}, {}, None, None, None
        elif kind == "say":
            said = e if str(e.get("text") or "").strip() else said
        elif kind == "note" and e.get("text") == "Interrupted.":
            said = tests = None
        elif kind in ("tool", "helper", "asked", "to"):
            said = None
            if e.get("state") == "running":
                busy = at
            if kind != "tool" or e.get("name") not in ("Bash", "Command") or e.get("state") not in ("done", "failed"):
                continue
            n += 1
            command = same(str(e.get("detail") or ""))
            bad, good, out = result(e)
            if J["RUN"].search(J["bare"](command)):
                tests = n if bad else None                      # one that nobody can judge is no failure
            if good:
                test = bool(J["RUN"].search(J["bare"](command)))
                over = {c for c in set(runs) | {c for x in errors.values() for c in x["who"]} if c == command or test and wider(command, c)}
                runs = {c: r for c, r in runs.items() if c not in over}
                errors = {k: x for k, x in errors.items() if not over & x["who"]}
            if not bad:
                continue
            core, line = gist(out)
            if not core:
                continue
            title = T.line(command, 400)          # long: the hub looks for secrets before it cuts
            r = runs.setdefault(command, {"first": at, "count": 0, "by": {}})
            r["by"].setdefault(core, []).append(at)
            r.update(count=r["count"] + 1, last=at, n=n, title=title, say=line)
            x = errors.setdefault(core, {"first": at, "count": 0, "who": set()})
            x["who"].add(command)
            x.update(count=x["count"] + 1, last=at, n=n, title=title, say=line)
    out = {}
    found = [("command", k, x) for k, x in runs.items() if x["count"] >= ANY or max(len(t) for t in x["by"].values()) >= SAME] + [("error", k, x) for k, x in errors.items() if x["count"] >= SPREAD and len(x["who"]) > 1]
    found = [(what, k, x) for what, k, x in found if x["last"] - x["first"] >= SPAN and n - x["n"] <= PAST]
    if found:
        what, k, x = max(found, key=lambda f: (f[0] == "command", f[2]["last"]))
        out["loop"] = {"what": what, "title": x["title"], "count": x["count"], "since": x["first"], "last": x["last"], "say": x["say"], "mark": hashlib.sha256(("%s\n%s" % (what, k)).encode("utf-8", "replace")).hexdigest()[:12]}
    wrong = (said or {}).get("wrong")
    if wrong or error:
        text = error or said["text"]
        out["wrong"] = {"what": "limit" if LIMIT.search(text) else "error", "say": T.line(text, 600), "at": 0 if error else said.get("at") or 0}
    elif said:
        why = "said" if goes_on(said["text"]) else "tests" if tests and n - tests <= PAST and not TOLD.search(said["text"]) else ""
        if why:
            out["left"] = {"why": why, "at": said.get("at") or 0}
    if busy:
        out["runs"] = busy
    return out


class Trail:
    """What walk() found for each session. A conversation is looked at again only when it has grown, and not more often than needed."""

    def __init__(self):
        self.known = {}                     # session -> (how it stood, when that was looked at, what was found)

    def of(self, sid, entries, error, mark, now):
        """`entries` gives the end of the conversation, `mark` is (state, whatever changes when it grows)."""
        old = self.known.get(sid)
        if old and (old[0] == mark or old[0][0] == mark[0] and now - old[1] < EVERY):
            return old[2]
        self.known[sid] = (mark, now, walk(entries(), error))
        return self.known[sid][2]

    def keep(self, sids):
        for sid in [x for x in self.known if x not in sids]:
            del self.known[sid]
