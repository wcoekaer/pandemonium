"""The night shift: missions that start while you are away, at a time, when a command fails, or when a command prints something new.

Every result is a mission: made in a copy of the code, checked, reviewed, and merged only when you click. So the worst a night can do
is to spend budget, and that has limits of its own: the hours, a number of missions, and what must be left of the account.
"""

import asyncio
import copy
import datetime
import hashlib
import re
import secrets
import time

from .hub import Away, Trouble
from .parts import Part, between, keep, load

EMPTY = {"on": False, "from": "22:00", "to": "06:00", "most": 5, "floor": 25, "rules": [], "runs": [], "seen": {}, "thanked": 0}
WHEN, CLOCK = ("time", "fails", "new"), re.compile(r"^([01]\d|2[0-3]):[0-5]\d\Z")
ENDED = ("delivered", "stopped")
LATE = 120                          # minutes after which a missed time is not made up for anymore


def minutes(clock):
    return int(clock[:2]) * 60 + int(clock[3:])


def whole(v, low, high, what):
    if not isinstance(v, int) or isinstance(v, bool) or not low <= v <= high:
        raise Trouble("%s must be a number from %d to %d." % (what, low, high))
    return v


class Night(Part):
    EVERY = 5

    def __init__(self, hub, path, missions, clock=time.time):
        self.hub, self.path, self.missions, self.clock = hub, path, missions, clock
        self.set = dict(copy.deepcopy(EMPTY), **load(path, {}))
        self.checked, self.jobs, self.held = {}, {}, {}     # rule -> when its command ran last; what is going on; why its time could not be kept
        self.single = asyncio.Lock()            # one start after the other, so that each sees how many there are

    # ---- the hours ----

    def night(self):
        """The date on which the shift began that we are in, or "" outside of its hours."""
        t = time.localtime(self.clock())
        now = time.strftime("%H:%M", t)
        if not self.inside(now):
            return ""
        today = datetime.date(*t[:3])
        return (today if self.set["from"] < self.set["to"] or now >= self.set["from"] else today - datetime.timedelta(days=1)).isoformat()

    def into(self, clock):
        """How many minutes after the beginning of the shift that is."""
        return (minutes(clock) - minutes(self.set["from"])) % 1440

    def inside(self, clock):
        return between(clock, self.set["from"], self.set["to"])

    # ---- what you decide ----

    def change(self, d):
        old = {r["id"]: r for r in self.set["rules"]}
        new = {"on": d.get("on") is True, "most": whole(d.get("most"), 1, 20, "The most missions in a night"), "floor": whole(d.get("floor"), 0, 90, "What must be left")}
        for k in ("from", "to"):
            if not CLOCK.match(str(d.get(k))):
                raise Trouble("The hours need two times such as 22:00 and 06:00.")
            new[k] = d[k]
        if new["from"] == new["to"]:
            raise Trouble("The shift needs a beginning and an end.")
        before, self.set = self.set, dict(self.set, **new)
        try:
            self.set["rules"] = [self.rule(r, old) for r in d.get("rules") or []]
            if len(self.set["rules"]) > 30:
                raise Trouble("30 rules are the most.")
        except Trouble:
            self.set = before
            raise
        same = {r["id"] for r in self.set["rules"] if all(r[k] == old.get(r["id"], {}).get(k) for k in ("when", "machine", "folder", "command"))}
        self.set["seen"] = {k: v for k, v in self.set["seen"].items() if k in same}
        self.checked = {k: v for k, v in self.checked.items() if k in same}
        self.save()
        return {}

    def rule(self, r, old):
        name = " ".join(str(r.get("name") or "").split())[:60]
        if not name or not str(r.get("text") or "").strip():
            raise Trouble("Every rule needs a name, and what the agent should do.")
        if r.get("when") not in WHEN:
            raise Trouble("Say when %s begins." % name)
        if r.get("machine") != old.get(r.get("id"), {}).get("machine"):        # one that is not configured anymore must not keep you from changing the rest
            self.hub.link(r.get("machine"))
        out = {"id": r["id"] if r.get("id") in old else secrets.token_hex(4), "name": name, "on": r.get("on") is not False, "when": r["when"], "text": str(r["text"]).strip()[:8000], "machine": r["machine"],
               "folder": str(r.get("folder") or "").strip(), "check": str(r.get("check") or "").strip()[:500], "tool": "codex" if r.get("tool") == "codex" else "claude", "rules": "auto" if r.get("rules") == "auto" else "edits",
               "kind": "plan" if r.get("kind") == "plan" else "one", "at": "", "command": "", "every": 0}
        if not out["folder"]:
            raise Trouble("Say in which folder %s works." % name)
        if r["when"] == "time":
            if not CLOCK.match(str(r.get("at"))) or not self.inside(r["at"]):
                raise Trouble("%s needs a time within the hours of the shift." % name)
            out["at"] = r["at"]
        else:
            out["command"], out["every"] = str(r.get("command") or "").strip()[:1000], whole(r.get("every"), 5, 720, "The minutes between two looks")
            if not out["command"]:
                raise Trouble("%s needs the command to look with." % name)
        return out

    def save(self):
        keep(self.path, self.set)
        self.hub.changed()

    def get(self):
        return {k: self.set[k] for k in ("on", "from", "to", "most", "floor", "rules")}

    def one(self, ident):
        for r in self.set["rules"]:
            if r["id"] == ident:
                return r
        raise Trouble("There is no such rule.")

    async def probe(self, d):
        """Runs the command of a rule once, to see what it says."""
        if not str(d.get("command") or "").strip() or not str(d.get("folder") or "").strip():
            raise Trouble("There is no command, or no folder.")
        got = await self.hub.link(d.get("machine")).ask("code_probe", 330, **{"with": [d["folder"], d["command"]]})
        return {"ok": got["ok"], "output": got["output"][-3000:], "late": got["late"]}

    async def now(self, ident):
        """You start a rule yourself, at any time."""
        r = self.one(ident)
        self.hub.link(r["machine"])
        return {"mission": await self.begin(r, "you started it", self.latest(r) if r["command"] else "", "")}

    def latest(self, r):
        return (self.set["seen"].get(r["id"]) or {}).get("output", "")

    def thanks(self):
        self.set["thanked"] = int(self.clock())
        self.save()
        return {}

    # ---- what happens at night ----

    def tonight(self, night):
        return [x for x in self.set["runs"] if x["night"] == night and x["mission"]]

    def busy(self, r):
        """Whether an earlier mission of this rule still runs, or waits for you."""
        return any(x["rule"] == r["id"] and self.open(x) for x in self.set["runs"])

    def open(self, x):
        return bool(x["mission"]) and self.missions.all.get(x["mission"], {"state": "stopped"})["state"] not in ENDED

    def left(self, r):
        """How much of the account is left there, in percent, or None when nobody knows."""
        now = time.time()
        for a in self.hub.link(r["machine"]).state.get("accounts") or []:
            if a["tool"] == r["tool"] and not a.get("profile"):
                used = [w["used"] for w in a.get("windows") or [] if not w.get("resets") or w["resets"] > now]
                return round(100 - max(used)) if used else None
        return None

    def still(self, r, night):
        """Whether the shift and the rule are as they were: a look takes minutes, and you may have changed your mind."""
        return self.set["on"] and self.night() == night and r in self.set["rules"]

    async def step(self):
        night = self.set["on"] and self.night()
        if not night:
            return
        for r in self.set["rules"]:
            if not r["on"] or r["id"] in self.jobs:
                continue
            x, seen = self.hub.links.get(r["machine"]), self.set["seen"].setdefault(r["id"], {})
            hold = "its machine was not connected" if not x or not x.up else "its last mission was not finished" if self.busy(r) else ""
            if r["when"] == "time":
                late = self.into(time.strftime("%H:%M", time.localtime(self.clock()))) - self.into(r["at"])
                if late < 0 or seen.get("night") == night:
                    continue
                if late > LATE:
                    if self.held.get(r["id"], ("",))[0] == night:
                        self.note(r, night, self.held.pop(r["id"])[1])
                elif hold:
                    self.held[r["id"]] = (night, hold)
                else:
                    self.go(r, self.on_time(r, night))
            elif not hold and self.clock() - self.checked.get(r["id"], 0) >= r["every"] * 60:
                self.checked[r["id"]] = self.clock()
                self.go(r, self.look(r, night))

    def go(self, r, work):
        job = self.jobs[r["id"]] = asyncio.ensure_future(work)
        job.add_done_callback(lambda _: self.jobs.pop(r["id"], None))

    async def on_time(self, r, night):
        try:
            await self.fire(r, night, "it is %s" % r["at"])
        except Away:
            self.held[r["id"]] = (night, "its machine was not connected")       # it tries again
            return
        if self.still(r, night):
            self.set["seen"].setdefault(r["id"], {})["night"] = night
            self.save()

    async def look(self, r, night):
        try:
            got = await self.hub.link(r["machine"]).ask("code_probe", 330, **{"with": [r["folder"], r["command"]]})
            if self.still(r, night):
                await self.judge(r, night, got)
        except Away:
            self.checked.pop(r["id"], None)                     # again as soon as it is back
        except Trouble as e:
            self.note(r, night, "its command could not run: %s" % e)

    async def judge(self, r, night, got):
        """What the output of a command means."""
        seen = self.set["seen"].setdefault(r["id"], {})
        seen["output"] = got["output"][-6000:]
        if r["when"] == "fails":
            if not got["ok"]:
                await self.fire(r, night, "its command failed", got["output"])
            return
        if not got["ok"]:
            return self.note(r, night, "its command failed")
        if got.get("cut"):
            return self.note(r, night, "its command prints too much to see what is new")
        lines = [x.strip() for x in got["output"].splitlines() if x.strip()]
        marks, known = [hashlib.sha256(x.encode()).hexdigest()[:16] for x in lines], seen.get("lines")
        fresh = [x for x, k in zip(lines, marks) if known is not None and k not in known]
        if fresh and not await self.fire(r, night, "its command printed something new", "\n".join(fresh)):
            return                                                      # not begun: it is still new the next time
        if r in self.set["rules"]:
            seen["lines"] = (marks + [k for k in known or [] if k not in marks])[:4000]
            self.save()

    async def fire(self, r, night, why, output=""):
        """Starts the mission of a rule, unless a limit says no. Returns its number."""
        async with self.single:
            if not self.still(r, night):
                return None
            if len(self.tonight(night)) >= self.set["most"]:
                return self.note(r, night, "enough missions were started already")
            left = self.left(r)
            if left is not None and left < self.set["floor"]:
                return self.note(r, night, "only %d%% of the %s account is left" % (left, r["tool"].capitalize()))
            try:
                return await self.begin(r, why, output, night)
            except Away:
                raise
            except Trouble as e:
                return self.note(r, night, str(e))

    async def begin(self, r, why, output, night):
        """`night` is empty when you start it yourself: it does not count for the night, and is not news in the morning."""
        goal = r["text"] + ("\n\nWhat started this is the command `%s`." % r["command"] if output else "")
        got = await self.missions.new({"goal": goal, "given": output[-6000:], "title": r["name"], "kind": r["kind"], "tools": [r["tool"]] if r["kind"] == "one" else [r["tool"], "codex" if r["tool"] == "claude" else "claude"],
                                       "places": [{"machine": r["machine"], "folder": r["folder"], "check": r["check"]}], "rules": r["rules"]})
        self.keep_run(r, night, why, got["mission"])
        self.hub.log.put(by="night", who="The night shift", do="start", mission=got["mission"], title=r["name"], note=why)
        return got["mission"]

    def keep_run(self, r, night, why, mission=""):
        runs = self.set["runs"]
        self.set["runs"] = [x for i, x in enumerate(runs) if i >= len(runs) - 99 or self.open(x)] + [{"rule": r["id"], "name": r["name"], "night": night, "at": int(self.clock()), "why": why, "mission": mission}]
        self.save()

    def note(self, r, night, why):
        """Something did not begin: said once a night for the same reason."""
        if not any(x["rule"] == r["id"] and x["night"] == night and x["why"] == why for x in self.set["runs"]):
            self.keep_run(r, night, why)
            self.hub.log.put(by="night", who="The night shift", do="skipped", title=r["name"], machine=r["machine"], note=why)

    # ---- the morning ----

    def report(self):
        """The last night, until you have seen it: [{name, why, mission, state}]"""
        last = max([x["night"] for x in self.set["runs"]] or [""])
        return [dict({k: x[k] for k in ("name", "why", "mission", "at")}, state=self.missions.all.get(x["mission"], {}).get("state", "gone") if x["mission"] else "none") for x in self.set["runs"] if last and x["night"] == last and x["at"] > self.set["thanked"]]

    def state(self):
        return {"night": {"on": self.set["on"], "from": self.set["from"], "to": self.set["to"], "now": bool(self.set["on"] and self.night()), "report": self.report()}}

    def say(self):
        got = self.report()
        begun, done = [x for x in got if x["mission"]], [x for x in got if x["state"] == "done"]
        if not begun or self.night():
            return []
        return ["The night shift started %s; %s ready for you." % ("one mission" if len(begun) == 1 else "%d missions" % len(begun), "it is" if len(begun) == len(done) == 1 else "%s" % ("none is" if not done else "one is" if len(done) == 1 else "%d are" % len(done)))]
