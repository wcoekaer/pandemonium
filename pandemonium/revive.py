"""After a machine restarted, or its tmux server ended: the sessions that were open there, offered to be opened again.

Nothing opens by itself. What you closed is not offered, and rules that skip questions do not come back unless you choose them again.
"""

import asyncio
import time

from .hub import Trouble
from .parts import Part, keep, load

GRACE = 90                      # seconds after a session vanished in which a restart may still explain it
DAYS = 14                       # how long an offer stands
SAFE = ("ask", "edits", "plan", "look")                     # what comes back as it was; everything else comes back asking
RULES = SAFE + ("", "auto", "all")
KEPT = ("id", "tool", "title", "cwd", "folder", "repo", "profile", "mode", "asked_model", "window", "last")


class Revive(Part):
    def __init__(self, hub, path, missions=None, clock=time.time, tools=list, team=None, scouts=tuple):
        self.hub, self.path, self.missions, self.clock, self.tools = hub, path, missions, clock, tools
        self.team, self.scouts = team, scouts               # `scouts`: other sessions that are not offered
        self.machines = {m: d for m, d in load(path, {}).items() if isinstance(d, dict) and isinstance(d.get("open"), dict) and isinstance(d.get("offer"), dict)}
        self.busy, self.wrong, self.saved = {}, {}, 0.0      # machine -> which one opens now; (machine, session) -> why it did not open
        self.dirty = False

    def of(self, machine):
        return self.machines.setdefault(machine, {"boot": "", "server": "", "open": {}, "offer": {}, "why": "", "at": 0})

    def state(self):
        out = []
        for x in self.hub.links.values():
            m = self.machines.get(x.id) or {}
            if m.get("offer"):
                out.append({"machine": x.id, "at": m["at"], "why": m["why"], "opens": self.busy.get(x.id, ""),
                            "sessions": [dict({k: r[k] for k in ("id", "tool", "title", "folder", "mode", "last")}, back=self.back(r), wrong=self.wrong.get((x.id, r["id"]), "")) for r in sorted(m["offer"].values(), key=lambda r: -r["last"])]})
        return {"revive": out} if out else {}

    @staticmethod
    def back(r):
        """The rules a session comes back with when you do not choose any."""
        return r["mode"] if r["mode"] in SAFE else "ask"

    def waits(self, machine, sid):
        """Whether a session is on offer and you have not opened it yet."""
        return sid in (self.machines.get(machine) or {}).get("offer", {})

    def stopped(self, link, sid):
        """Somebody closed it through the console: it is not offered."""
        m = self.of(link.id)
        for d in (m["open"], m["offer"]):
            if d.pop(sid, None):
                self.dirty = True

    async def step(self):
        for x in list(self.hub.links.values()):
            if x.up and x.state.get("boot"):
                self.look(x)
        if self.dirty and self.clock() - self.saved > 5:
            self.save()

    def save(self):
        self.dirty, self.saved = False, self.clock()
        keep(self.path, self.machines)

    def look(self, x):
        m, now, boot, server = self.of(x.id), self.clock(), x.state["boot"], x.state.get("server") or ""
        here = {s["id"]: s for s in x.state.get("sessions") or []}
        pids, theirs = {s["pid"] for s in here.values() if s.get("pid")}, {sid for q in (self.missions.all.values() if self.missions else ()) for machine, sid in self.missions.sessions(q) if machine == x.id} | {sid for machine, sid in self.scouts() if machine == x.id}
        before = len(m["offer"])
        for sid, r in list(m["open"].items()):
            if sid in here:
                continue
            restarted = r["boot"] != boot
            if restarted or r["window"] and r["server"] and r["server"] != server:
                if not m["offer"] or now - m["at"] > 600:
                    m.update(at=int(now), why="restarted" if restarted else "tmux")
                m["offer"][sid] = {k: r[k] for k in KEPT}
                self.wrong.pop((x.id, sid), None)
                del m["open"][sid]
            elif r["pid"] and r["pid"] in pids:             # after /clear the same Claude goes on under a new id
                del m["open"][sid]
            elif not r.get("gone"):
                r["gone"] = now
            elif now - r["gone"] > GRACE:                   # it ended by itself, or somebody left it in its terminal
                del m["open"][sid]
            else:
                continue
            self.dirty = True
        for sid, s in here.items():
            if m["offer"].pop(sid, None):
                self.dirty = True
            if not s.get("kept") or s["state"] == "failed" and not s.get("pid") and s["tool"] == "claude" or sid in theirs:
                if m["open"].pop(sid, None):
                    self.dirty = True
                continue
            r = {k: s.get(k) or "" for k in KEPT}
            r.update(boot=boot, pid=s.get("pid") or 0, server=server or (m["open"].get(sid) or {}).get("server", ""))
            old = m["open"].get(sid)
            if not old or {k: v for k, v in old.items() if k != "last"} != {k: v for k, v in r.items() if k != "last"}:
                self.dirty = True
            m["open"][sid] = r
        if m["offer"] and now - m["at"] > DAYS * 86400:
            m["offer"], self.dirty = {}, True
        if len(m["offer"]) != before:
            self.hub.changed()

    def take(self, d):
        m = self.machines.get(d.get("machine")) if isinstance(d.get("machine"), str) else None
        if not m or not m["offer"]:
            raise Trouble("There is nothing to open again.")
        return m

    def drop(self, d):
        """Not now: the sessions stay in the list of closed ones."""
        m = self.take(d)
        if d["machine"] in self.busy:
            raise Trouble("They are being opened right now.")
        m["offer"] = {}
        self.save()
        self.hub.changed()
        return {}

    def open(self, d, who):
        """Opens what you chose: a list of {id, mode}, or everything when there is no list. `mode` only when you chose one."""
        m = self.take(d)
        x, chosen = self.hub.link(d["machine"]), d.get("sessions")
        if chosen is None:
            chosen = [{"id": sid} for sid in m["offer"]]
        if not isinstance(chosen, list) or not chosen or not all(isinstance(c, dict) and isinstance(c.get("id"), str) and c["id"] in m["offer"] and c.get("mode", "") in RULES for c in chosen):
            raise Trouble("That is not offered anymore. Look again.")
        if d["machine"] in self.busy:
            raise Trouble("They are being opened right now.")
        if not x.up:
            raise Trouble("%s is not connected right now." % x.name)
        self.busy[x.id] = chosen[0]["id"]
        self.job = asyncio.ensure_future(self.all(x, m, [(m["offer"][c["id"]], c["mode"] if "mode" in c else self.back(m["offer"][c["id"]])) for c in chosen], who))
        self.hub.changed()
        return {}

    async def all(self, x, m, chosen, who):
        """One after another: a machine that just started has enough to do."""
        try:
            for r, mode in chosen:
                sid = self.busy[x.id] = r["id"]
                about = {"do": "reopen", "by": "you", "who": who, "machine": x.id, "session": sid, "title": r["title"], "note": "after a restart" + (", with rules that skip questions" if mode in ("auto", "all") else "")}
                self.hub.changed()
                try:
                    if not self.hub.session(x.id, sid):
                        await x.ask("reopen", 90, session=sid, tool=r["tool"], mode=mode, model=r["asked_model"], profile=r["profile"], **({"tools": self.tools()} if self.tools() and not (self.team and self.team.works(x.id, sid)) else {}))
                        if self.team:
                            self.team.came_back(x.id, sid, mode)
                    m["offer"].pop(sid, None)
                    self.wrong.pop((x.id, sid), None)
                    self.hub.log.put(**about)
                except Trouble as e:
                    self.wrong[x.id, sid] = str(e)[:300]
                    self.hub.log.put(error=str(e)[:300], **about)
                    if not x.up:
                        break
                    continue
                for _ in range(40):                         # until it is there, or 20 seconds
                    if self.hub.session(x.id, sid):
                        break
                    await asyncio.sleep(.5)
        finally:
            self.busy.pop(x.id, None)
            self.save()
            self.hub.changed()
