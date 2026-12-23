"""Keeps one agent running on every machine and puts together what they say."""

import asyncio
import json
import os
import shlex
import sys
import time
from pathlib import Path

from .agent import MODULES
from .config import project

HERE = Path(__file__).resolve().parent
SILENCE = 50                # seconds without a word before a connection counts as dead
START = "import sys;exec(compile(sys.stdin.buffer.read(%d),'agent','exec'))"
SSH = ["ssh", "-T", "-o", "BatchMode=yes", "-o", "ConnectTimeout=10", "-o", "ServerAliveInterval=10", "-o", "ServerAliveCountMax=3", "-o", "ClearAllForwardings=yes", "-o", "LogLevel=ERROR"]


class Trouble(Exception):
    """A request that could not be carried out, with the reason in words."""


def bundle():
    """The agent as one program: each module's source, made importable before main runs."""
    sources = {m: (HERE / "agent" / (m + ".py")).read_text() for m in MODULES}
    return ("import sys,types\nS=%r\np=types.ModuleType('pandagent');p.__path__=[];sys.modules['pandagent']=p\n"
            "for n in %r:\n m=types.ModuleType('pandagent.'+n);m.__package__='pandagent';sys.modules['pandagent.'+n]=m;setattr(p,n,m)\n"
            " exec(compile(S[n],n+'.py','exec'),m.__dict__)\nsys.modules['pandagent.main'].main()\n" % (sources, MODULES)).encode()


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
        return self.ssh() + ["exec python3 -u -c " + shlex.quote(START % size)]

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
        program = bundle()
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
                f.set_exception(Trouble("The connection to %s was lost." % self.name))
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
        elif "news" in d:
            for listener in list(self.watchers.get(d["news"], ())):
                listener(self.id, d["news"], d["entries"])
        elif "tick" in d:
            self.load = d.get("load") or 0
        elif "trouble" in d:
            self.error = d["trouble"]

    async def ask(self, do, seconds=45, **more):
        if not self.up or not self.process:
            raise Trouble("%s is not connected right now." % self.name)
        self.count += 1
        ident = self.count
        f = self.waiting[ident] = asyncio.get_running_loop().create_future()
        try:
            self.process.stdin.write((json.dumps(dict(more, id=ident, do=do)) + "\n").encode())
            await self.process.stdin.drain()
            return await asyncio.wait_for(f, seconds)
        except asyncio.TimeoutError:
            raise Trouble("%s did not answer in time." % self.name)
        except OSError:
            raise Trouble("The connection to %s was lost." % self.name)
        finally:
            self.waiting.pop(ident, None)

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
        self.jobs = [asyncio.ensure_future(x.run()) for x in self.links.values()] + [asyncio.ensure_future(self.spread())]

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
            links += [dict(one, machine=x.id) for one in s.get("links") or []]
        return {"machines": machines, "sessions": sessions, "links": links, "projects": [p["name"] for p in self.config["projects"]], "accounts": list(self.accounts.values())}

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
