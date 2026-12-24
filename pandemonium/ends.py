"""Loose ends: what is not committed or not pushed in the folders where your agents worked, and how the last tests ended that they saw.

Each machine looks for itself (agent/ends.py), one machine after another. Nothing is fetched, written or run in a repository.
"""

import asyncio
import time

from .hub import Trouble, project
from .parts import Part

QUIET = 3 * 3600                # what somebody touched later than this ago is work, not a loose end


class Ends(Part):
    EVERY = 20.0

    def __init__(self, hub, every=1200):
        self.hub, self.often = hub, every
        self.seen, self.trouble, self.last, self.busy = {}, {}, {}, set()

    def loose(self, r):
        return bool(r.get("files") or r.get("commits") or r.get("branches"))

    def all(self):
        machines = []
        for x in self.hub.links.values():
            got = self.seen.get(x.id) or {}
            used = [s["cwd"] for s in x.state.get("sessions") or [] if s.get("state") in ("working", "command", "asks") and s.get("cwd")] if x.up else []
            repos = [dict({k: v for k, v in r.items() if k != "repo"}, machine=x.id, cwd=r["repo"], project=project(self.hub.config["projects"], r["name"], r["folder"]), loose=self.loose(r),
                          busy=any(c == r["repo"] or c.startswith(r["repo"] + "/") for c in used)) for r in got.get("repos") or []]
            machines.append({"id": x.id, "name": x.name, "up": x.up, "at": got.get("at", 0), "late": bool(got.get("late")), "trouble": self.trouble.get(x.id, ""), "busy": x.id in self.busy, "repos": repos})
        return {"machines": machines}

    def left(self):
        """What sessions left lying for some hours, where none of them works now."""
        now, out = time.time(), []
        for m in self.all()["machines"]:
            for r in m["repos"]:
                at = max(r.get("newest") or 0, int(r["last"][0][1]) if r.get("last") else 0)
                if r["loose"] and at and r["who"] and now - at > QUIET and not r["busy"]:
                    out.append((at, m["id"], r))
        return [r for _, _, r in sorted(out, key=lambda x: -x[0])]

    def state(self):
        """Small, because it goes to every page with every change."""
        left = self.left()
        return {"ends": {"count": len(left), "names": [r["name"] for r in left[:3]], "files": sum(r["files"] for r in left), "commits": sum(r["commits"] for r in left)}} if left else {}

    async def step(self):
        for x in list(self.hub.links.values()):             # one after another: they share a line, and this can wait
            if x.up and x.state.get("sessions") is not None and time.time() - self.last.get(x.id, 0) >= self.often:
                await self.look(x)

    async def look(self, x):
        if x.id in self.busy:
            return
        self.last[x.id] = time.time()
        self.busy.add(x.id)
        try:
            self.seen[x.id] = await x.ask("ends", 120)
            self.trouble.pop(x.id, None)
        except Trouble as e:
            self.trouble[x.id] = str(e)                     # what was seen last stays, with its time
        finally:
            self.busy.discard(x.id)
        self.hub.changed()

    async def now(self):
        """Look again, now."""
        await asyncio.gather(*[self.look(x) for x in self.hub.links.values() if x.up and time.time() - self.last.get(x.id, 0) > 15])
        return self.all()
