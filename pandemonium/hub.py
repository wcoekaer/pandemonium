"""Keeps one agent running on every machine and puts together what they say."""

import asyncio
import json
import logging
import os
import shlex
import sys
import time
from pathlib import Path

from . import aloud
from .agent import MODULES
from .config import project
from .diary import Diary

log = logging.getLogger("pandemonium")
HERE = Path(__file__).resolve().parent
SILENCE = 50                # seconds without a word before a connection counts as dead
START = "import sys;exec(compile(sys.stdin.buffer.read(%d),'agent','exec'))"
SSH = ["ssh", "-T", "-o", "BatchMode=yes", "-o", "ConnectTimeout=10", "-o", "ServerAliveInterval=10", "-o", "ServerAliveCountMax=3", "-o", "ClearAllForwardings=yes", "-o", "LogLevel=ERROR"]


class Trouble(Exception):
    """A request that could not be carried out, with the reason in words."""


class Away(Trouble):
    """The machine cannot be reached now. The same request may work later."""


def bundle(hub="0"):
    """The agent as one program: each module's source, made importable before main runs."""
    sources = {m: (HERE / "agent" / (m + ".py")).read_text() for m in MODULES}
    return ("import sys,types\nS=%r\np=types.ModuleType('pandagent');p.__path__=[];p.hub=%r;sys.modules['pandagent']=p\n"
            "for n in %r:\n m=types.ModuleType('pandagent.'+n);m.__package__='pandagent';sys.modules['pandagent.'+n]=m;setattr(p,n,m)\n"
            " exec(compile(S[n],n+'.py','exec'),m.__dict__)\nsys.modules['pandagent.main'].main()\n" % (sources, str(hub), MODULES)).encode()


class Link:
    """The connection to one machine."""

    def __init__(self, hub, spec):
        self.hub, self.spec, self.id, self.name = hub, spec, spec["id"], spec["name"]
        self.process = None
        self.state, self.waiting, self.count = {}, {}, 0
        self.up, self.since, self.error, self.heard, self.load = False, time.time(), "", 0.0, 0
        self.watchers = {}                      # session -> set of listeners

    def ssh(self, terminal=False):
        """The command that reaches the machine, without what to run there. Empty for this Mac."""
        if not self.spec.get("ssh"):
            return []
        base = [x for x in SSH if x != "-T"] + ["-tt"] if terminal else list(SSH)
        return base + self.spec["options"] + ["--", self.spec["ssh"]]

    def command(self, size):
        if not self.spec.get("ssh"):
            return [sys.executable, "-u", "-c", START % size]
        return self.ssh() + ["exec %s -u -c " % self.spec["python"] + shlex.quote(START % size)]

    async def run(self):
        wait = 2
        while True:
            began = time.monotonic()
            try:
                await self.session()
            except (OSError, asyncio.TimeoutError, ValueError) as e:
                self.error = self.error or str(e) or "No answer."
            finally:
                await self.drop()
            wait = 2 if time.monotonic() - began > 60 else min(wait * 2, 30)
            await asyncio.sleep(wait)

    async def session(self):
        program = bundle(self.hub.config.get("port", 0))
        self.process = await asyncio.create_subprocess_exec(*self.command(len(program)), stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
                                                            stderr=asyncio.subprocess.PIPE, limit=256 << 20)
        errors = asyncio.ensure_future(self.complaints(self.process.stderr))
        try:
            self.process.stdin.write(program)
            await self.process.stdin.drain()
            while True:
                line = await asyncio.wait_for(self.process.stdout.readline(), SILENCE)
                if not line:
                    break
                try:
                    d = json.loads(line)
                except ValueError:
                    continue                    # a greeting that a login script prints
                if isinstance(d, dict):
                    self.take(d)
        except asyncio.TimeoutError:
            self.error = "It stopped answering."
        finally:
            await asyncio.wait([errors], timeout=.3)
            errors.cancel()

    async def complaints(self, stream):
        while True:
            line = (await stream.readline()).decode("utf-8", "replace").strip()
            if not line:
                return
            if not line.startswith("**"):       # OpenSSH's advice about its ciphers
                self.error = line[:300]

    async def drop(self):
        p, self.process = self.process, None
        if p and p.returncode is None:
            try:
                p.kill()
            except ProcessLookupError:
                pass
            await p.wait()
        if self.up:
            self.up, self.since = False, time.time()
        for f in self.waiting.values():
            if not f.done():
                f.set_exception(Away("The connection to %s was lost." % self.name))
        self.waiting = {}
        self.hub.changed()

    def take(self, d):
        self.heard = time.time()
        if "hello" in d:
            self.up, self.since, self.error = True, time.time(), ""
            for sid in self.watchers:               # conversations that are open somewhere go on
                asyncio.ensure_future(self.rewatch(sid))
            self.hub.changed()
        elif "re" in d:
            f = self.waiting.pop(d["re"], None)
            if f and not f.done():
                if "error" in d:
                    f.set_exception(Trouble(d["error"]))
                else:
                    f.set_result(d.get("ok") or {})
        elif "state" in d:
            self.state, self.load = d["state"], d["state"].get("load") or 0
            self.hub.changed()
        elif "call" in d:
            asyncio.ensure_future(self.called(d))
        elif "news" in d:
            for listener in list(self.watchers.get(d["news"], ())):
                listener(self.id, d["news"], d["entries"])
        elif "tick" in d:
            self.load = d.get("load") or 0
        elif "trouble" in d:
            self.error = d["trouble"]

    async def ask(self, do, seconds=45, **more):
        if not self.up or not self.process:
            raise Away("%s is not connected right now." % self.name)
        self.count += 1
        ident = self.count
        f = self.waiting[ident] = asyncio.get_running_loop().create_future()
        try:
            self.process.stdin.write((json.dumps(dict(more, id=ident, do=do)) + "\n").encode())
            await self.process.stdin.drain()
            got = await asyncio.wait_for(f, seconds)
            if do == "stop":
                for part in self.hub.parts:
                    part.stopped(self, more.get("session"))
            return got
        except asyncio.TimeoutError:
            raise Trouble("%s did not answer in time." % self.name)
        except OSError:
            raise Away("The connection to %s was lost." % self.name)
        finally:
            self.waiting.pop(ident, None)

    async def called(self, d):
        """A session uses a tool from us. The answer goes back the same way."""
        try:
            more = {"ok": await self.hub.calls(self, d)}
        except Trouble as e:
            more = {"error": str(e)}
        except (KeyError, TypeError, ValueError, AttributeError) as e:
            more = {"error": "The call was not complete (%s)." % str(e)[:200]}
        try:
            await self.ask("reply", call=d["call"], **more)
        except Trouble:
            pass                                    # the session will ask again

    async def rewatch(self, sid):
        try:
            got = await self.ask("watch", session=sid)
        except Trouble:
            return
        for listener in list(self.watchers.get(sid, ())):
            listener(self.id, sid, got["entries"], again=got)

    async def watch(self, sid, listener):
        self.watchers.setdefault(sid, set()).add(listener)
        try:
            return await self.ask("watch", session=sid)
        except Trouble:
            if self.up:                             # it does not exist; while the link is down, keep waiting for it
                await self.leave(sid, listener)
            raise

    async def leave(self, sid, listener):
        listeners = self.watchers.get(sid)
        if not listeners:
            return
        listeners.discard(listener)
        if not listeners:
            del self.watchers[sid]
            try:
                await self.ask("leave", session=sid)
            except Trouble:
                pass


class Hub:
    def __init__(self, config):
        self.config = config
        self.links = {m["id"]: Link(self, m) for m in config["machines"]}
        self.listeners, self.jobs = set(), []
        self.log, self.history = Diary(config["data"] / "log", 90), Diary(config["data"] / "history", 14)
        self.known, self.told = {k: (s["st"], s["t"], s["p"]) for k, s in self.then(time.time()).items()}, {}      # what the history has written down last
        self.parts = []                                     # what builds on the hub: each may add to the state and hear about changes
        self.broken = []
        self.dirty = asyncio.Event()
        self.book = config["data"] / "accounts.json"        # every account seen, with its last figures
        try:
            self.accounts = json.loads(self.book.read_text())
        except (OSError, ValueError):
            self.accounts = {}

    def changed(self):
        self.dirty.set()

    def link(self, ident):
        try:
            return self.links[ident]
        except (KeyError, TypeError):
            raise Trouble("There is no such machine.")

    def start(self):
        self.jobs = [asyncio.ensure_future(x.run()) for x in self.links.values()] + [asyncio.ensure_future(self.spread())] + [asyncio.ensure_future(p.run()) for p in self.parts]

    async def calls(self, link, d):
        """A session used one of its tools: whoever knows the session answers."""
        for part in self.parts:
            answer = await part.called(link, d)
            if answer is not None:
                return answer
        raise Trouble("Nobody waits for this anymore.")

    async def stop(self):
        for j in self.jobs:
            j.cancel()
        await asyncio.gather(*self.jobs, return_exceptions=True)
        for x in self.links.values():
            await x.drop()

    async def spread(self):
        """Tells everyone about changes, at most a few times a second."""
        while True:
            await self.dirty.wait()
            self.dirty.clear()
            state = self.state()
            try:
                self.note(state)
            except Exception:                               # the console must go on showing what happens
                log.exception("Something went wrong while looking at the sessions")
            for listener in list(self.listeners):
                listener(state)
            await asyncio.sleep(.2)

    def state(self):
        machines, sessions, links = [], [], []
        for x in self.links.values():
            s = x.state
            machines.append({"id": x.id, "name": x.name, "up": x.up, "since": x.since, "error": "" if x.up and not x.error else x.error, "load": x.load, "local": not x.spec.get("ssh"),
                             "accounts": s.get("accounts") or [], "tmux": s.get("tmux", False), "codex": s.get("codex", False), "claude": s.get("claude", False),
                             "models": s.get("models") or [], "folders": (self.config["folders"] or {}).get(x.id) or [], "known": bool(s)})
            for a in s.get("accounts") or []:
                if a.get("id"):
                    self.seen(a)
            for one in s.get("sessions") or []:
                sessions.append(dict(one, machine=x.id, project=project(self.config["projects"], one["repo"], one["folder"])))
                sessions[-1].pop("touched", None)
                sessions[-1].pop("trail", None)                 # patrol reads it here; the pages get what patrol makes of it
            links += [dict(one, machine=x.id) for one in s.get("links") or []]
        out = {"machines": machines, "sessions": sessions, "links": links, "projects": [p["name"] for p in self.config["projects"]], "accounts": list(self.accounts.values()), "clashes": self.clashes()}
        for part in self.parts:
            try:
                out.update(part.state())
            except Exception:                   # one broken part must not take the whole page with it
                if part not in self.broken:
                    self.broken.append(part)
                    log.exception("%s cannot say how it is", type(part).__name__)
        return out

    def session(self, machine, sid):
        """What is known about an open session, or None."""
        x = self.links.get(machine) if isinstance(machine, str) else None
        return next((dict(s, machine=machine) for s in (x.state.get("sessions") or [] if x else []) if s["id"] == sid), None)

    def clashes(self):
        """Pairs of open sessions that changed the same file lately. They may not know about each other."""
        pairs = {}
        for x in self.links.values():
            by = {}
            for s in x.state.get("sessions") or []:
                for f, at in s.get("touched") or []:
                    if not f.startswith(("~/.claude/", "~/.codex/", "/tmp/", "/private/tmp/")):
                        by.setdefault(f, []).append((s["id"], at))
            for f, who in by.items():
                for i, (a, one) in enumerate(who):
                    for b, two in who[i + 1:]:
                        p = pairs.setdefault((x.id,) + tuple(sorted((a, b))), {"files": [], "at": 0})
                        p["files"].append(f)
                        p["at"] = max(p["at"], one, two)
        return [dict(p, machine=m, a=a, b=b) for (m, a, b), p in pairs.items()]

    def note(self, state):
        """Writes down what changed, for looking back at it later."""
        up = {m["id"] for m in state["machines"] if m["known"]}
        now = {s["machine"] + "/" + s["id"]: s for s in state["sessions"]}
        for key, s in now.items():
            mark = (s["state"], s["title"], s["project"])
            if self.known.get(key) != mark:
                self.history.put(k="s", s=key, st=s["state"], t=s["title"], p=s["project"], o=s["tool"], first=key not in self.known or None,
                                 say=(s.get("ask") or {}).get("question") if s["state"] == "asks" else s["say"][:160] if s["state"] in ("turn", "failed") else None)
                self.known[key] = mark
        for key in [k for k in self.known if k not in now and k.split("/")[0] in up]:
            self.history.put(k="x", s=key)
            del self.known[key]
        for one in state["links"]:
            mark = (one["machine"], one["from"], one["to"], one["text"][:40])
            if mark not in self.told:
                self.told[mark] = True
                if time.time() - one["at"] < 600:
                    self.history.put(k="m", a=one["machine"] + "/" + one["from"], b=one["machine"] + "/" + one["to"], say=one["text"])

    def then(self, at, notes=None):
        """The sessions that were open at a time, as the history tells it: key -> its last note."""
        out = {}
        for n in self.history.read(at - 3 * 86400, at, 200000) if notes is None else notes:
            if n.get("k") == "s":
                out[n["s"]] = {"st": n.get("st", "turn"), "t": n.get("t", ""), "p": n.get("p", ""), "o": n.get("o", "claude"), "say": n.get("say", ""), "at": n["at"]}
            elif n.get("k") == "x":
                out.pop(n.get("s"), None)
        return out

    def replay(self, since, until=None):
        """What is needed to play a time span again: how it began, and what changed."""
        since, until = max(float(since), time.time() - 14 * 86400), min(float(until or time.time()), time.time())
        notes = self.history.read(since, until, 6000)
        if len(notes) == 6000:                              # too much for one go: the newest part of it
            since = notes[0]["at"]
        start = self.then(since)
        if notes and not start:                             # nothing is known from before that
            since = notes[0]["at"]
        return {"since": since, "until": until, "start": start, "notes": notes}

    async def search(self, text, machine=None, before=0, wide=False):
        """Conversations in which all the words were said, on every machine. With `wide`, more of what stands around them."""
        words = [w for w in str(text).lower().split() if w][:8]
        if not words or len("".join(words)) < 3:
            raise Trouble("Type at least three letters.")
        links = [self.link(machine)] if machine else [x for x in self.links.values() if x.up]
        got = await asyncio.gather(*[x.ask("search", 40, words=words, before=before, **({"wide": True} if wide else {})) for x in links], return_exceptions=True)
        out, partly = [], []
        for x, g in zip(links, got):
            if not isinstance(g, dict):
                partly.append({"name": x.name, "back": 0, "error": str(g)})
                continue
            out += [dict(s, machine=x.id, project=project(self.config["projects"], s["repo"], s["folder"])) for s in g["found"]]
            if not g["full"]:
                partly.append({"name": x.name, "back": g["back"]})
        return {"found": sorted(out, key=lambda s: -s["last"]), "partly": partly}

    def brief(self, each=True):
        """What needs you, in sentences that can be read aloud. Without `each`, the questions are only counted."""
        s = self.state()
        name = {m["id"]: m["name"] for m in s["machines"]}
        asks, busy = [x for x in s["sessions"] if x["state"] == "asks"], [x for x in s["sessions"] if x["state"] in ("working", "command")]
        said = []
        for part in self.parts:
            said += part.say()
        for x in sorted(asks, key=lambda x: x["since"])[:4] if each else ():
            said.append("%s, on %s, asks: %s" % (aloud.name(x["title"]), name[x["machine"]], ((x.get("ask") or {}).get("question") or "something")[:160].rstrip(".") + ("" if (x.get("ask") or {}).get("question", "").endswith("?") else ".")))
        if len(asks) > 4 and each:
            said.append("%d more are waiting." % (len(asks) - 4))
        failed = [x for x in s["sessions"] if x["state"] == "failed"]
        if failed:
            said.append("%s stopped with an error." % " and ".join(aloud.name(x["title"]) for x in failed[:2]) if len(failed) < 3 else "%d agents stopped with an error." % len(failed))
        down = [m["name"] for m in s["machines"] if not m["up"]]
        if down:
            said.append("%s %s not connected." % (" and ".join(down), "is" if len(down) == 1 else "are"))
        head = "Nothing needs you." if not said and not asks else "%s you." % ("One agent needs" if len(asks) == 1 else "%d agents need" % len(asks)) if asks else ""
        tail = "%s working." % ("One agent is" if len(busy) == 1 else "%d agents are" % len(busy) if busy else "No agent is")
        text = " ".join(x for x in [head] + said + [tail] if x)
        return {"text": " ".join(x for x in (head, "I do not read the rest aloud.", tail) if x) if aloud.wakes(text) else text, "asks": len(asks), "working": len(busy)}

    def seen(self, a):
        """Remembers an account, so that its budget is still shown after you switch to another one."""
        key, old = a["tool"] + ":" + a["id"], self.accounts.get(a["tool"] + ":" + a["id"]) or {}
        if a.get("windows") and (a.get("at") or 0) > (old.get("at") or 0) or not old:
            self.accounts[key] = {k: a.get(k) for k in ("tool", "id", "name", "plan", "windows", "at")}
            self.book.parent.mkdir(parents=True, exist_ok=True)
            with open(os.open(self.book, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
                json.dump(self.accounts, f)

    async def closed(self):
        """Closed sessions of all machines, the newest first."""
        links = [x for x in self.links.values() if x.up]
        found = await asyncio.gather(*[x.ask("closed") for x in links], return_exceptions=True)
        out = []
        for x, got in zip(links, found):
            if isinstance(got, dict):
                out += [dict(one, machine=x.id, project=project(self.config["projects"], one["repo"], one["folder"])) for one in got["sessions"]]
        return sorted(out, key=lambda x: -x["last"])

    def terminal(self, ident, command):
        """The command to run on this Mac so that `command` runs in a terminal on the machine."""
        x = self.link(ident)
        if not x.spec.get("ssh"):
            return command
        return x.ssh(True) + ["TERM=xterm-256color exec " + " ".join(shlex.quote(c) for c in command)]
