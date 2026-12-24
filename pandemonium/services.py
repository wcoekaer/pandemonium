"""Your live services: does each one run, does it answer, which version is it, and what is on the main branch that it does not have yet.

Each machine looks for itself (agent/service.py). Nothing here starts, stops, updates or fetches anything.
"""

import asyncio
import time

from .hub import Trouble
from .parts import Part


class Services(Part):
    EVERY = 5.0

    def __init__(self, hub, every=120):
        self.hub, self.often = hub, every
        self.list = hub.config.get("services") or []
        self.seen, self.bad, self.times, self.last = {}, {}, {}, {}         # service -> what its machine said; -> how often in a row it was not well; -> its restarts in the last minutes; machine -> when

    @staticmethod
    def well(got):
        """True, False, or None when nobody looked."""
        if not got:
            return None
        run, health = got.get("run"), got.get("health")
        return not (run and not run["up"] or health and not health["ok"])

    def all(self):
        out = []
        for d in self.list:
            got, x = self.seen.get(d["id"]) or {}, self.hub.links[d["machine"]]
            out.append(dict({k: got.get(k) for k in ("at", "run", "health", "version", "behind", "trouble")}, id=d["id"], name=d["name"], machine=d["machine"], up=x.up, page=d.get("page") or "", project=d.get("project") or "",
                            well=self.well(got), sure=self.bad.get(d["id"], 0) != 1))
        return {"services": out}

    @staticmethod
    def why(got):
        run, health = got.get("run") or {}, got.get("health") or {}
        return run.get("why") or ("It answers with %d." % health["code"] if health.get("code") and not health.get("ok") else health.get("why") or "")

    def state(self):
        """Goes to every page with every change, so only what is not well. The rest is for whoever asks."""
        return {"services": {"count": len(self.list), "ill": [{"id": s["id"], "name": s["name"], "machine": s["machine"], "why": self.why(s)} for s in self.all()["services"] if s["well"] is False and s["sure"]]}} if self.list else {}

    async def step(self):
        now = time.time()
        await asyncio.gather(*[self.look(m) for m in {d["machine"] for d in self.list} if self.hub.links[m].up and now - self.last.get(m, 0) >= (20 if any(self.bad.get(d["id"]) == 1 for d in self.list if d["machine"] == m) else self.often)])

    async def look(self, machine):
        self.last[machine] = time.time()
        mine = [d for d in self.list if d["machine"] == machine]
        try:
            got = {r["id"]: r for r in (await self.hub.links[machine].ask("services", 100, list=mine))["services"]}
        except Trouble:
            return                                          # the machine is away: what was seen last stays, with its time
        before = self.state()
        for d in mine:
            r = got.get(d["id"])
            if not r:
                continue
            if r["run"]:
                now, times = time.time(), self.times.setdefault(d["id"], [])
                times[:] = [t for t in times if now - t[0] < 600] + [(now, r["run"]["restarts"])]
                if times[-1][1] - times[0][1] >= 3:
                    r["run"].update(up=False, why="It starts again and again.")     # it only looked well at that moment
            old, ok = self.bad.get(d["id"], 0), self.well(r)
            self.bad[d["id"]] = 0 if ok else old + 1
            self.seen[d["id"]] = r
            # One failed look can be a restart. Twice in a row is news.
            if not ok and old == 1 or ok and old > 1:
                why = "" if ok else self.why(r)
                self.hub.log.put(do="service_well" if ok else "service_ill", by="services", who="Live services", machine=machine, title=d["name"], note=why)
        if before != self.state():
            self.hub.changed()

    async def now(self):
        """Look again, now."""
        if not self.list:
            raise Trouble("Name your services under services: in config.yaml first.")
        await asyncio.gather(*[self.look(m) for m in {d["machine"] for d in self.list} if self.hub.links[m].up and time.time() - self.last.get(m, 0) > 5])
        return self.all()

    def say(self):
        return ["%s is not well. %s" % (s["name"], s["why"] or "It does not answer as it should.") for s in (self.state().get("services") or {}).get("ill") or []]
