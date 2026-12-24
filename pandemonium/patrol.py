"""Patrol: walks the line once a minute, over all sessions on all machines, and reports what is stuck, with the evidence and since when.

No model looks at anything here. It would rather say nothing than raise a false alarm, so every finding needs some minutes and little doubt,
and "not a problem" hushes one until something about it really changes. Patrol changes nothing: a nudge is a button of yours. That it nudges by
itself is a setting which is off; then it does so once for a session, only when a turn was left off, and never when you have something to decide.
"""

import re
import time

from .agent.text import passed
from .hub import Trouble, project
from .hush import mask
from .parts import Part, keep, load

ASKED, SILENT, IDLE, STOPPED, NEAR = 600, 900, 1800, 120, 1200     # seconds until a question, silence, a turn left off, a stop count; how lately both changed a folder
OLD = 2 * 86400                 # what is longer ago is no news: Loose ends has it
FULL, STAYS = 90, 600           # percent of the context, and for how many seconds: most agents sum up the conversation themselves when it gets full
ENOUGH = 10                     # percent of a budget that make an account worth going to
GONE = 3600                     # seconds that a hushed finding may be away without being forgotten
SLACK = 120                     # a case that begins later than this after the last sight of a hushed one is another case. All kinds need longer than that to be found
KINDS = ("circles", "stopped", "silent", "left", "waits", "crowd", "full")          # the most telling first
SHOWN = ("key", "kind", "machine", "session", "title", "project", "since", "words", "proof", "button", "to", "resets", "other", "same")
WALK, DAY = 2, 10               # nudges by itself on one walk, and in a day
GO_ON = "You had not finished when you stopped. Go on where you left off. If you need a decision or cannot go on, say so in a sentence."
BY_CLICK, BY_ITSELF = "The user pressed a button to send it.", "The user has set that a session which stopped halfway gets this message once."


def purse(link, now):
    """The accounts of a machine that are signed in: how much of its budget each has left in percent, None when nobody knows, and when a used-up one gets more."""
    out = []
    for a in link.state.get("accounts") or []:
        if a.get("id"):
            open_ = [w for w in a.get("windows") or [] if not w.get("resets") or w["resets"] > now]
            full = [w["resets"] for w in open_ if w["used"] >= 98 and w.get("resets")]
            out.append({"tool": a["tool"], "profile": a.get("profile") or "", "left": max(0, round(100 - max(w["used"] for w in open_))) if open_ else 100 if a.get("windows") else None, "resets": max(full) if full else 0})
    return out


def can(link, which):
    s = link.state
    return bool(s.get("codex") if which == "codex" else s.get("claude") and s.get("tmux"))


def window(s):
    """How much a session can hold. Claude does not say it, so the page and we guess it in the same way (desk.side in app.js)."""
    return s.get("window_size") or (1000000 if s["context"] > 200000 or re.search(r"fable|opus-5|sonnet-5", s.get("model") or "") else 200000)


class Patrol(Part):
    EVERY = 60

    def __init__(self, hub, path, missions=None, team=None, scouts=lambda: (), clock=time.time):
        self.hub, self.path, self.missions, self.team, self.scouts, self.clock = hub, path, missions, team, scouts, clock
        d = load(path, {})
        self.on = d.get("nudge") is True
        self.hushed = {k: v for k, v in (d.get("hushed") or {}).items() if isinstance(v, dict) and all(isinstance(v.get(n), t) for n, t in (("what", str), ("last", int), ("at", int)))} if isinstance(d.get("hushed"), dict) else {}      # key -> {what, last: until when it was seen, at: when that was looked at}
        self.nudged = {k: at for k, at in d["nudged"].items() if type(at) in (int, float)} if isinstance(d.get("nudged"), dict) else {}        # "machine/session" -> when patrol nudged it by itself
        self.all, self.saved, self.count, self.fulls = [], clock(), len(self.hushed), {}       # fulls: "machine/session" -> since when its context is full

    def save(self):
        self.saved, self.count = self.clock(), len(self.hushed)
        keep(self.path, {"nudge": self.on, "hushed": self.hushed, "nudged": self.nudged})
        self.hub.changed()

    # ---- what is stuck ----

    def others(self):
        """Sessions that somebody else watches: those of missions, and pathfinders."""
        return {(machine, sid) for m in (self.missions.all.values() if self.missions else ()) for machine, sid in self.missions.sessions(m)} | set(self.scouts())

    def look(self):
        """Every finding there is now, also the hushed ones."""
        now, theirs, out, fulls = self.clock(), self.others(), [], {}
        for x in self.hub.links.values():
            if not x.up:
                continue                                        # what is known about it may be old
            mine = [s for s in x.state.get("sessions") or [] if (x.id, s["id"]) not in theirs]
            for s in mine:
                out += [self.finding(x, s, kind, since, words, proof, **more) for kind, since, words, proof, more in self.about(x, s, now, fulls)]
            out += self.crowds(x, mine, now)
        self.fulls = fulls
        return sorted(out, key=lambda f: (KINDS.index(f["kind"]), f["since"]))

    def finding(self, x, s, kind, since, words, proof="", **more):
        return dict({"key": "%s/%s|%s" % (x.id, s["id"], kind), "kind": kind, "machine": x.id, "session": s["id"], "title": s["title"], "project": project(self.hub.config["projects"], s["repo"], s["folder"]), "since": int(since),
                     "words": words, "proof": mask(proof)[:300], "what": "", "last": int(since), "state": s["state"], "turn": s["since"], "button": "open"}, **more)

    def about(self, x, s, now, fulls):
        """What is wrong with one session: (kind, since when, a sentence, the evidence, more). `what` and `last` tell one case from another."""
        trail, state, idle, key = s.get("trail") or {}, s["state"], now - s["since"], "%s/%s" % (x.id, s["id"])
        if state == "asks" and idle >= ASKED:
            q = s.get("ask") or {}
            yield "waits", s["since"], "A question is open.", " ".join(t for t in (q.get("title"), q.get("question")) if t), {"button": "answer", "what": str(q.get("id"))}
        if state == "working" and SILENT <= now - s["last"] < OLD and not any(now - h["at"] < SILENT for h in s.get("helpers") or []) and "wait for agents" not in (s.get("doing") or ""):
            yield "silent", s["last"], "It works, but nothing new comes from it.", "It runs: %s" % s["doing"] if s.get("doing") else "", {}
        loop = trail.get("loop")
        if loop and state in ("working", "command", "asks"):
            words = "The same error came %d times, from different commands." if loop["what"] == "error" else "The same command failed %d times."
            yield "circles", loop["since"], words % loop["count"], "%s: %s" % (mask(loop["title"])[:120], mask(loop["say"])[:170]), {"button": "path", "what": loop["mark"], "last": int(loop["last"])}
        wrong = trail.get("wrong")
        if state in ("turn", "failed") and (wrong or state == "failed") and STOPPED <= idle < OLD:
            yield self.stopped_at(x, s, wrong or {"what": "error", "say": s["say"], "at": 0}, now)
        left = trail.get("left")
        if left and state == "turn" and not any(now - h["at"] < IDLE for h in s.get("helpers") or []) and not s.get("asks_you") and s.get("mode") != "plan" and IDLE <= idle < OLD:
            words = "It ended its turn, although it had said that it goes on." if left["why"] == "said" else "Its last tests failed, and it did not say so."
            yield "left", s["since"], words, s["say"], {"button": "nudge" if s["write"] else "open"}
        if s.get("context") and state != "failed" and 100 * s["context"] / window(s) >= FULL:
            since = fulls[key] = self.fulls.get(key, now)
            if now - since >= STAYS:
                yield "full", since, "Its context is nearly used up.", "", {"last": int(now), "button": "hand" if self.other(x, s, now) else "open"}

    def other(self, x, s, now):
        """The other tool, when it is there and its account has something left."""
        to = "codex" if s["tool"] == "claude" else "claude"
        return to if can(x, to) and any(a["tool"] == to and (a["left"] is None or a["left"] >= ENOUGH) for a in purse(x, now)) else ""

    def stopped_at(self, x, s, wrong, now):
        all_, more = purse(x, now), {"button": "nudge" if s["write"] and s["state"] == "turn" else "open"}
        words = "It stopped with an error."
        if wrong["what"] == "limit":
            me = next((a for a in all_ if (a["tool"], a["profile"]) == (s["tool"], s.get("profile") or "")), None)
            words, other = "Its account has reached a limit.", self.other(x, s, now)
            if me and (me["left"] or 0) >= ENOUGH:
                words = "Its account had reached a limit, and has budget again."
            else:
                better = max((a for a in all_ if a["tool"] == s["tool"] == "claude" and a is not me and (a["left"] or 0) >= ENOUGH), key=lambda a: a["left"], default=None)
                more = {"button": "account", "to": better["profile"]} if better else {"button": "hand", "to": other} if other else {"button": "open"}
                more["resets"] = me["resets"] if me else 0
        return "stopped", wrong["at"] or s["since"], words, wrong["say"], more

    def crowds(self, x, mine, now):
        """Two that change files in the same folder now. One in a copy of its own is in another folder."""
        busy = [(s, s["folder"].rstrip("/"), [f for f, at in s.get("touched") or [] if now - at < NEAR]) for s in mine if s["state"] in ("working", "asks")]
        clash, out = {frozenset((c["a"], c["b"])) for c in self.hub.clashes() if c["machine"] == x.id}, []
        for i, (a, one, mine_) in enumerate(busy):
            for b, two, theirs in busy[i + 1:]:
                inner = max(one, two, key=len) + "/"
                if inner == "~/" or not (inner.startswith(one + "/") and inner.startswith(two + "/")) or self.kin(x.id, a["id"], b["id"]):
                    continue
                if any(f.startswith(inner) for f in mine_) and any(f.startswith(inner) for f in theirs):
                    out.append(self.finding(x, a, "crowd", max(a["since"], b["since"]), "It and another session change files in the same folder.", "%s, in %s" % (b["title"], inner[:-1]), other=b["id"], what=" ".join(sorted((a["id"], b["id"]))), last=int(now), same=frozenset((a["id"], b["id"])) in clash))
        return out

    def kin(self, machine, a, b):
        """Whether one of them directs the other, or a third one directs both: it knows."""
        for key, r in (self.team.all.items() if self.team else ()):
            some = {key} | {"%s/%s" % (g["machine"], g["session"]) for g in r["agents"].values()}
            if {"%s/%s" % (machine, a), "%s/%s" % (machine, b)} <= some:
                return True
        return False

    # ---- what is shown ----

    def still(self, f):
        """A finding is a minute old at most, but a session that went on meanwhile is not stuck."""
        s = self.hub.session(f["machine"], f["session"])
        return bool(s) and s["state"] == f["state"] and s["since"] == f["turn"]

    def quiet(self, f):
        """Whether you said that this is not a problem, and it is still the same case."""
        h = self.hushed.get(f["key"])
        return bool(h) and h["what"] == f["what"] and f["since"] <= h["last"] + (GONE if f["kind"] == "crowd" else SLACK)

    def found(self, hushed=False):
        return [f for f in self.all if self.quiet(f) == hushed and self.still(f)]

    def state(self):
        found = [{k: f[k] for k in SHOWN if k in f} for f in self.found()]
        return {"patrol": dict({"nudge": self.on}, **({"found": found} if found else {}))}

    def get(self):
        return {"nudge": self.on, "found": [{k: f[k] for k in SHOWN if k in f} for f in self.found()], "hushed": [{k: f[k] for k in SHOWN if k in f} for f in self.found(True)]}

    def say(self):
        """At most one sentence, which is read aloud: where, but nothing that an agent or a command said, not even a title."""
        some = [f for f in self.found() if f["kind"] == "circles" or f["kind"] == "stopped" and f["state"] != "failed"]       # the hub says that one itself
        if not some:
            return []
        turns = sum(f["kind"] == "circles" for f in some)
        if len(some) == 1:
            f, clean = some[0], lambda t: " ".join(re.sub(r"[^\w .'-]", " ", str(t)).split())[:40]
            return ["An agent in %s, on %s, %s." % (clean(f["project"]) or "a folder", clean(self.hub.links[f["machine"]].name), "goes in circles" if turns else "has stopped")]
        parts = ["%d %s in circles" % (turns, "goes" if turns == 1 else "go")] * bool(turns) + ["%d %s stopped" % (len(some) - turns, "has" if len(some) - turns == 1 else "have")] * bool(len(some) - turns)
        return ["%d agents are stuck: %s." % (len(some), " and ".join(parts))]

    # ---- the walk ----

    async def step(self):
        now, before = self.clock(), [(f["key"], f["since"], f["words"]) for f in self.all]
        self.all = self.look()
        here = {f["key"]: f for f in self.all}
        for key, h in list(self.hushed.items()):
            x = self.hub.links.get(key.split("/")[0])
            if x and not x.up:
                continue
            if key in here and self.quiet(here[key]):
                h.update(at=int(now), last=max(h["last"], here[key]["last"]))
            elif key in here or now - h["at"] > GONE:
                del self.hushed[key]
        for key in [k for k, at in self.nudged.items() if now - at > 30 * 86400]:
            del self.nudged[key]
        if self.on:
            some = [f for f in self.found() if f["kind"] == "left"]
            for f in some:
                if sum(at == int(now) for at in self.nudged.values()) >= WALK or sum(now - at < 86400 for at in self.nudged.values()) >= DAY:
                    break                                       # many at once say that patrol is wrong, not they
                if self.still(f):                               # sending takes a while, and meanwhile it may have gone on
                    await self.by_itself(f, now)
        if self.hushed and now - self.saved > GONE / 4 or len(self.hushed) != self.count:
            self.save()
        if before != [(f["key"], f["since"], f["words"]) for f in self.all]:
            self.hub.changed()

    async def by_itself(self, f, now):
        """Only what was left off, only once, and only when nothing waits for you."""
        s, x, me = self.hub.session(f["machine"], f["session"]), self.hub.links[f["machine"]], "%s/%s" % (f["machine"], f["session"])
        if f["kind"] != "left" or me in self.nudged or not s or s["state"] != "turn" or s.get("ask") or s.get("asks_you") or s.get("note") or not s["write"] or "?" in s["say"][-200:]:
            return
        mine = next((a for a in purse(x, now) if (a["tool"], a["profile"]) == (s["tool"], s.get("profile") or "")), None)
        if mine and mine["left"] is not None and mine["left"] < ENOUGH:
            return
        self.nudged[me] = int(now)                                  # written down before it is sent: twice is worse than not at all
        self.save()
        about = {"by": "patrol", "who": "Patrol", "do": "patrol_nudge", "machine": f["machine"], "session": f["session"], "title": f["title"]}
        try:
            await x.ask("send", 45, session=f["session"], text=passed("Patrol", GO_ON, BY_ITSELF))
            self.hub.log.put(**about)
        except Trouble as e:
            self.hub.log.put(error=str(e)[:300], **about)

    # ---- what you ask for ----

    def one(self, d):
        f = next((f for f in self.all if (f["machine"], f["session"], f["kind"]) == (d.get("machine"), d.get("session"), d.get("kind"))), None)
        if not f or not self.still(f):
            raise Trouble("That has changed meanwhile. Look again.")
        return f

    def hush(self, d):
        """Not a problem, until something about it changes. With `on` false it is shown again."""
        f = self.one(d)
        if d.get("on") is False:
            self.hushed.pop(f["key"], None)
        else:
            self.hushed[f["key"]] = {"what": f["what"], "last": f["last"], "at": int(self.clock())}
        self.save()
        return {}

    async def nudge(self, d):
        """Your click. The words are ours, so nobody can put others in."""
        f = self.one(d)
        if f["button"] != "nudge":
            raise Trouble("A nudge does not help here.")
        await self.hub.link(f["machine"]).ask("send", 45, session=f["session"], text=passed("Patrol", GO_ON, BY_CLICK))
        return {}

    def change(self, d):
        if not isinstance(d.get("nudge"), bool):
            raise Trouble("Say whether patrol may nudge by itself.")
        self.on = d["nudge"]
        self.save()
        return {}

    def stopped(self, link, sid):
        self.all = [f for f in self.all if (f["machine"], f["session"]) != (link.id, sid)]
