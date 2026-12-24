"""Where the work of your agents goes: how long they worked for each project, how long they waited for you, and how much of the budget that took.

The time is counted while it happens. The budget is an estimate: when an account has used some more, that is divided over the projects that
worked with this account since the last time, by how long they did.
"""

import time
from datetime import date, timedelta

from .hub import Trouble
from .parts import Part, keep, load

KEEP = 120                              # days
BUSY = ("working", "command")


def longest(account):
    """The window that counts for the budget: a week, when there is one."""
    order = {"hour": 0, "day": 1, "week": 2, "month": 3}
    return max(account.get("windows") or [], key=lambda w: max([v for k, v in order.items() if k in (w.get("label") or "").lower()] or [-1]), default=None)


class Effort(Part):
    EVERY = 10.0

    def __init__(self, hub, path, clock=time.time):
        self.hub, self.path, self.clock = hub, path, clock
        self.set = dict({"days": {}, "used": {}, "at": 0}, **load(path, {}))
        self.last, self.saved, self.share = None, 0, {}     # account -> project -> seconds since its figure moved
        if not self.set["days"]:
            self.remember()

    def day(self, at):
        return time.strftime("%Y-%m-%d", time.localtime(at))

    def add(self, at, project, tool, what, much):
        row = self.set["days"].setdefault(self.day(at), {}).setdefault(project or "Other", {})
        key = tool + " " + what
        row[key] = round(row.get(key, 0) + much, 2)

    def remember(self):
        """The first time: the time that can be read from the history of the last two weeks. It knows nothing about budgets."""
        open_, now = {}, self.clock()
        for n in self.hub.history.read(now - 14 * 86400, now, 500000):
            if n.get("k") not in ("s", "x"):
                continue
            old = open_.pop(n.get("s"), None)
            if old and old["st"] in BUSY + ("asks",):
                self.add(old["at"], old.get("p"), old.get("o") or "claude", "asks" if old["st"] == "asks" else "work", min(n["at"] - old["at"], 4 * 3600))
            if n["k"] == "s":
                open_[n["s"]] = n
        self.save()

    def save(self):
        first = (date.fromtimestamp(self.clock()) - timedelta(days=KEEP)).isoformat()
        self.set["days"] = {k: v for k, v in self.set["days"].items() if k >= first}
        self.saved = self.clock()
        keep(self.path, self.set)

    async def step(self):
        now, state = self.clock(), self.hub.state()
        past, self.last = now - self.last if self.last else 0, now
        if not 0 < past < 120:                              # the Mac slept, or this is the first look
            past = 0
        whose = {(m["id"], a["tool"], a.get("profile") or ""): a for m in state["machines"] for a in m["accounts"] if a.get("id")}
        for s in state["sessions"]:
            if s["state"] in BUSY + ("asks",) and past:
                self.add(now, s["project"], s["tool"], "asks" if s["state"] == "asks" else "work", past)
            a = whose.get((s["machine"], s["tool"], s.get("profile") or ""))
            if a and s["state"] in BUSY:
                mine = self.share.setdefault(a["tool"] + ":" + a["id"], {})
                mine[s["project"]] = mine.get(s["project"], 0) + past
        for a in {a["tool"] + ":" + a["id"]: a for a in sorted(whose.values(), key=lambda a: a.get("at") or 0)}.values():
            key, w = a["tool"] + ":" + a["id"], longest(a)
            if not w:
                continue
            old, self.set["used"][key] = self.set["used"].get(key), w["used"]
            more, mine = w["used"] - old if old is not None else 0, self.share.get(key) or {}
            if more > 0 and sum(mine.values()):
                for project, seconds in mine.items():
                    self.add(now, project, a["tool"], "budget", more * seconds / sum(mine.values()))
            if more:
                self.share[key] = {}
        if now - self.saved > 300:
            self.save()

    def get(self, days):
        if not isinstance(days, int) or isinstance(days, bool) or not 1 <= days <= KEEP:
            raise Trouble("That many days are not kept.")
        today, projects = date.fromtimestamp(self.clock()), {}
        span = [(today - timedelta(days=i)).isoformat() for i in reversed(range(days))]
        for i, d in enumerate(span):
            for project, row in (self.set["days"].get(d) or {}).items():
                p = projects.setdefault(project, {"name": project, "work": 0, "asks": 0, "days": [0] * days, "tools": {}})
                for key, much in row.items():
                    tool, _, what = key.partition(" ")
                    t = p["tools"].setdefault(tool, {"work": 0, "asks": 0, "budget": 0})
                    t[what] = t.get(what, 0) + much
                    if what in ("work", "asks"):
                        p[what] += much
                    if what == "work":
                        p["days"][i] += much
        known = min((d for d in self.set["days"]), default=None)
        return {"days": span, "since": known, "projects": sorted(projects.values(), key=lambda p: -p["work"])}
