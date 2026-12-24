"""Hands the work of a session over to the other tool: Claude's to Codex, or the other way round.

The agent writes the handover itself while its account still has budget. Otherwise it is put together from the conversation and from git,
without a model. You read it, change it if you like, and start the new session; the old one stays. Nothing here happens by itself.
"""

import asyncio
import logging
import time

from .hub import Trouble
from .hush import mask
from .parts import Part, entries, quoted

log = logging.getLogger("pandemonium")
NAME = {"claude": "Claude", "codex": "Codex"}
WAIT, KEEP, MOST = 240, 3600, 12000         # seconds for the agent; seconds a handover is kept here; letters in one
ENOUGH = 3                                  # percent of its budget that an account must have left to be asked
FIRST = "Please write a handover for another coding agent"
PLEASE = FIRST + (" (%s), which goes on with this work in the same folder and has seen nothing of this conversation. Say in at most 500 words: what I want, what is done, what is not, "
                  "what was decided and why, which files matter, how to run and test it, what went wrong and what to look out for, and the next step. "
                  "Answer with the handover only. Change no files, run nothing for it, and leave out passwords, keys and tokens.")


def left(link, s, now):
    """How much of its budget the account of a session has left, in percent, or None when that is not known."""
    a = next((a for a in link.state.get("accounts") or [] if a["tool"] == s["tool"] and (a.get("profile") or "") == (s.get("profile") or "")), None)
    used = [w["used"] for w in (a or {}).get("windows") or [] if not w.get("resets") or w["resets"] > now]
    return 100 - max(used) if used else None


def lines(text, most):
    text = "\n".join(x.rstrip() for x in str(text or "").strip().splitlines() if x.strip())
    return text if len(text) <= most else text[:most].rstrip() + " …"


class Handover(Part):
    EVERY = 60

    def __init__(self, hub, ends=None, clock=time.time, pause=1.0):
        self.hub, self.ends, self.clock, self.pause = hub, ends, clock, pause
        self.all, self.jobs = {}, {}            # "machine/session" -> {state, to, text, by, why, at}

    def state(self):
        return {"handover": [{"key": k, "state": o["state"], "to": o["to"]} for k, o in self.all.items()]} if self.all else {}

    async def step(self):
        for k in [k for k, o in self.all.items() if o["state"] == "ready" and self.clock() - o["at"] > KEEP]:
            del self.all[k]
            self.hub.changed()

    def session(self, d):
        s = self.hub.session(d.get("machine"), d.get("session")) if isinstance(d.get("session"), str) else None
        if not s:
            raise Trouble("This session is not open.")
        return s

    def get(self, d):
        o = self.all.get("%s/%s" % (d.get("machine"), d.get("session")))
        if not o:
            raise Trouble("There is no handover from this session.")
        return o

    def write(self, d):
        """Begins to write one. With `plain`, without asking the agent, also when it is already being asked."""
        s, key = self.session(d), "%s/%s" % (d.get("machine"), d.get("session"))
        to = d.get("to")
        if to not in NAME or to == s["tool"]:
            raise Trouble("Say which other tool goes on with it.")
        old = self.all.get(key)
        if old and old["state"] == "writing" and not d.get("plain"):
            return {}
        if key in self.jobs:
            self.jobs[key].cancel()
        o = self.all[key] = {"state": "writing", "to": to, "text": "", "by": "", "why": "", "at": self.clock()}
        self.jobs[key] = asyncio.ensure_future(self.job(key, o, s, bool(d.get("plain"))))
        self.hub.changed()
        return {}

    def cannot(self, x, s):
        """Why the agent is not asked, or ""."""
        if not s["write"]:
            return "it runs in a plain terminal"
        if s["state"] != "turn":
            return {"asks": "it waits for an answer", "failed": "it stopped with an error"}.get(s["state"], "it is working")
        n = left(x, s, self.clock())
        return "its account has only %d%% left" % max(0, round(n)) if n is not None and n < ENOUGH else ""

    async def job(self, key, o, s, plain):
        try:
            x = self.hub.link(s["machine"])
            why, text = "you did not want to wait" if plain else self.cannot(x, s), ""
            if not why:
                try:
                    text = await self.asked(x, s, o["to"])
                    why = "" if text else "it gave no answer in time"
                except Trouble as e:
                    why = str(e).rstrip(".")
            o["by"] = "agent" if text else "console"
            if not text:
                text = await self.collected(x, s)
            head = "You take over work from another agent, %s, in this folder. %s" % (NAME[s["tool"]], "It wrote this handover." if o["by"] == "agent" else "This was put together from its conversation, not written by it, so check the state of the work before you go on.")
            o.update(state="ready", text=mask(head + "\n\n" + lines(text, MOST)), why=why, at=self.clock())
        except Trouble as e:
            o.update(state="ready", why=str(e), at=self.clock())
        except Exception as e:
            log.exception("A handover failed")
            o.update(state="ready", why="Something went wrong here (%s). Try it again." % type(e).__name__, at=self.clock())
        finally:
            if self.jobs.get(key) is asyncio.current_task():
                del self.jobs[key]
            self.hub.changed()

    async def asked(self, x, s, to):
        """Asks the agent, and waits for what it writes."""
        await x.ask("send", 45, session=s["id"], text=PLEASE % NAME[to])
        end, last, same = self.clock() + WAIT, "", 0
        while self.clock() < end:
            await asyncio.sleep(self.pause)
            now = self.hub.session(s["machine"], s["id"])
            if not now or now["state"] == "failed":
                raise Trouble("it stopped")
            if now["state"] == "asks":
                raise Trouble("it asked something instead")
            if now["state"] != "turn":
                continue
            said = []
            for e in reversed(await entries(x, s["id"])):
                if e.get("kind") == "you":
                    if str(e.get("text") or "").lstrip().startswith(FIRST):
                        if said:                        # it may only have begun: the state of a session comes a little late
                            last, same = said[0], same + 1 if said[0] == last else 0
                            if same >= 2:
                                return last
                        break
                    said = []                           # you wrote something else since: that answer is not a handover
                elif e.get("kind") == "say" and str(e.get("text") or "").strip():
                    said.append(e["text"].strip())
        return ""

    async def collected(self, x, s):
        """What the conversation and git say, in the order in which somebody new needs it."""
        got = []
        try:
            got = await entries(x, s["id"])
            for _ in range(4):                          # further back, for what was asked first
                if not got or sum(e.get("kind") == "you" for e in got) >= 8:
                    break
                more = await x.ask("older", 20, session=s["id"], before=got[0]["id"])
                got = (more.get("entries") or []) + got
                if not more.get("more") or not more.get("entries"):
                    break
        except Trouble:
            pass
        mine = [lines(e["text"], 900) for e in got if e.get("kind") == "you" and str(e.get("text") or "").strip() and not e["text"].lstrip().startswith(FIRST)]
        said = [lines(e["text"], 2400) for e in got if e.get("kind") == "say" and str(e.get("text") or "").strip()]
        out = []
        if mine:
            out.append("What was asked, the newest last:\n" + "\n".join("- " + t.replace("\n", "\n  ") for t in mine[-8:]))
        if said:
            out.append("What the agent said last:\n" + "\n\n".join(said[-2:]))
        try:
            r = (await x.ask("ends_one", 20, folder=s["cwd"])).get("repo")
        except Trouble:
            r = None
        if r and not r.get("trouble"):
            names = [quoted(n) for n, _ in r["names"][:20]]
            out.append("The folder: branch %s, %s, %s." % (quoted(r["branch"]), "%d file%s not committed (%s)" % (r["files"], "" if r["files"] == 1 else "s", ", ".join(names) + (" and more" if r["files"] > len(names) else "")) if r["files"] else "everything is committed",
                                                         "%d commit%s not pushed" % (r["commits"], "" if r["commits"] == 1 else "s") if r["commits"] else "nothing to push" if r["remote"] else "no server to push to"))
            seen = next((o for m in self.ends.all()["machines"] if m["id"] == x.id for o in m["repos"] if o["cwd"] == r["repo"]), None) if self.ends else None
            t = (seen or {}).get("tests")
            if t:
                out.append("The last tests %s: %s%s" % ({"failed": "failed", "passed": "passed"}.get(t["state"], "ended, but it is not known how"), quoted(t["command"], 200), ", and their output says " + quoted(t["said"], 140) if t["said"] else ""))
        if not out:
            raise Trouble("There is nothing in this conversation yet.")
        return "\n\n".join(out) + "\n\nLook at the state of the work first, for example with git status and git diff. If the goal is not clear from this, ask before you change anything."
