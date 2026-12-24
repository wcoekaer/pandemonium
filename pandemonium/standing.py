"""Yes to this kind, for an hour: you allow one kind of command to one session, and that session need not ask again.

What a kind covers is in kinds.py. On top of that, here:
- it counts for one session, in the folder it was in, for at most an hour, and it is gone when Pandemonium starts again;
- only a plain "Yes", for this one time, to a command of which every letter is known;
- at most as many answers in an hour as below, and each one is written down;
- you make it from a page, from a question that waits at that moment. Neither a script nor an agent can.
"""

import asyncio
import time

from .harmless import No
from .hub import Trouble
from .kinds import covers, kind, says
from .parts import Part

LONG, MOST = 3600, 100              # seconds it lasts; answers in that time


def open_(s):
    """The question of a session, when it is a command that can be answered now."""
    q = s.get("ask") or {}
    return q if s.get("state") == "asks" and q.get("id") and q.get("ready") and s.get("write") and q.get("what") == "command" and q.get("command") and not q.get("cut") and not q.get("odd") else None


def yes(q):
    return next((i for i, o in enumerate(q["options"]) if o.get("label") == "Yes"), None)


class Standing(Part):
    EVERY = .7

    def __init__(self, hub, clock=time.time):
        self.hub, self.clock = hub, clock
        self.on, self.offers, self.jobs = {}, {}, set()             # session -> what counts there; session -> (its question, what could count)

    def offer(self, s):
        """What a yes to this kind would cover for the question that waits, or why there is no such thing. Worked out once for each question."""
        q, key = open_(s), s["machine"] + "/" + s["id"]
        if not q:
            self.offers.pop(key, None)
            return None
        old = self.offers.get(key)
        if not old or old[:3] != (q["id"], q["command"], (s["cwd"], q.get("into"))):
            try:
                k, why = kind(q["command"], s["cwd"], q.get("into")), ""
                if yes(q) is None:
                    k, why = None, "there is no plain yes"
            except No as e:
                k, why = None, str(e)
            self.offers[key] = old = (q["id"], q["command"], (s["cwd"], q.get("into")), k, why)
        return old

    def state(self):
        offers = {}
        for x in self.hub.links.values():
            for s in x.state.get("sessions") or []:
                got = self.offer(dict(s, machine=x.id))
                if got:
                    offers[x.id + "/" + s["id"]] = {"ask": got[0], "covers": says(got[3]) if got[3] else [], "why": got[4], "folder": s["folder"]}
        return {"standing": {"offers": offers, "on": [{"session": key, "covers": says(g["kind"]), "folder": g["folder"], "until": g["until"], "count": g["count"]} for key, g in self.on.items()]}}

    def begin(self, d):
        """Your click: this kind counts from now on, and the question that waits is the first one it answers."""
        s = self.hub.session(d.get("machine"), d.get("session"))
        got = self.offer(s) if s else None
        if not got or got[0] != d.get("ask"):
            raise Trouble("The question has changed. Nothing was allowed.")
        if not got[3]:
            raise Trouble("There is no yes to this kind, because %s." % got[4])
        self.on[s["machine"] + "/" + s["id"]] = {"kind": got[3], "cwd": s["cwd"], "folder": s["folder"], "until": self.clock() + LONG, "count": 0, "title": s["title"], "pid": s.get("pid"), "asked": None}
        self.hub.changed()
        return {}

    def end(self, key, why=""):
        g = self.on.pop(key, None)
        if g and why:
            machine, _, sid = key.partition("/")
            self.hub.log.put(do="standing_over", by="standing", who="Your yes to a kind", machine=machine, session=sid, title=g["title"], note="%s It gave %d answers." % (why, g["count"]))
        self.hub.changed()
        return {"gone": bool(g)}

    async def step(self):
        now = self.clock()
        for key, g in list(self.on.items()):
            machine, _, sid = key.partition("/")
            x = self.hub.links.get(machine)
            s = self.hub.session(machine, sid)
            if now >= g["until"]:
                self.end(key, "The hour is over.")
            elif x and x.up and x.state and not s:
                self.end(key, "The session was closed.")
            elif s and s.get("pid") != g["pid"]:
                self.end(key, "The session was closed and opened again.")
            elif s and s["cwd"] != g["cwd"]:
                self.end(key, "The session went to another folder.")
            elif g["count"] >= MOST:
                self.end(key, "It has said yes %d times." % MOST)
            elif s and x.up:
                q = open_(s)
                if s.get("state") != "asks":
                    g["asked"] = None
                if q and g["asked"] != q["id"] and covers(g["kind"], q["command"], s["cwd"], q.get("into"))[0] and yes(q) is not None:
                    g["asked"] = q["id"]
                    job = asyncio.ensure_future(self.answer(key, g, q))
                    self.jobs.add(job)
                    job.add_done_callback(self.jobs.discard)

    async def answer(self, key, g, q):
        machine, _, sid = key.partition("/")
        about = {"do": "answer", "by": "standing", "who": "Your yes to a kind", "machine": machine, "session": sid, "title": g["title"]}
        short = " ".join(q["command"].split())[:300]
        s = self.hub.session(machine, sid) or {}                    # once more, right before
        now = open_(s) if s else None
        if self.on.get(key) is not g or self.clock() >= g["until"] or not now or s.get("pid") != g["pid"] or now["id"] != q["id"] or now["command"] != q["command"] or not covers(g["kind"], now["command"], s["cwd"], now.get("into"))[0]:
            return
        g["count"] += 1
        try:
            await self.hub.link(machine).ask("answer", 30, session=sid, ask=q["id"], option=yes(now))
            self.hub.log.put(note="%s: Yes" % short, **about)
        except Trouble as e:
            self.hub.log.put(note=short, error=str(e)[:300], **about)
        self.hub.changed()
