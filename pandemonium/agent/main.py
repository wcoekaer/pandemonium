"""The loop on each machine: JSON lines in, JSON lines out.

in:   {"id": 7, "do": "send", "session": "...", "text": "..."}
out:  {"re": 7, "ok": ...}  or  {"re": 7, "error": "why not"}
      {"state": {...}}      when something changed
      {"news": "session id", "entries": [...]}
      {"tick": 1760000000}  now and then, so that the hub notices a dead connection
"""

import asyncio
import json
import os
import sys
import time

from . import text as T
from .machine import Machine
from .mux import Refused
from .service import look as look_at

FAST, SLOW = .4, 1.5
# What missions do with the code. Only the hub itself asks for these, never a browser.
CODE = {"code_look": "look", "code_copy": "copy", "code_commit": "commit", "code_changes": "changes", "code_check": "check", "code_probe": "probe", "code_merge": "merge", "code_update": "update", "code_deliver": "deliver",
        "code_drop": "drop", "code_shown": "shown"}


class Agent:
    def __init__(self, machine, write):
        self.m, self.write = machine, write
        self.told, self.ticked, self.busy = None, 0, set()

    def out(self, message):
        self.write(T.sound(json.dumps(message, ensure_ascii=False, separators=(",", ":"))) + "\n")

    async def do(self, d):
        m, what, sid = self.m, d.get("do"), str(d.get("session") or "")
        if what == "watch":
            return await m.watch(sid)
        if what == "leave":
            return m.watched.discard(sid)
        if what == "older":
            return await m.older(sid, str(d["before"]), d.get("start"))
        if what == "send":
            return await m.send(sid, str(d.get("text") or ""), d.get("pictures") or [])
        if what == "answer":
            return await m.answer(sid, str(d["ask"]), int(d.get("option", -1)), str(d.get("text") or ""))
        if what == "key":
            return await m.key(sid, str(d["key"]))
        if what == "judge":
            return await m.judge(str(d["system"]), str(d["words"]), d["schema"])
        if what == "start":
            return {"session": await m.start(d.get("tool"), str(d.get("cwd") or ""), str(d.get("text") or ""), str(d.get("model") or ""), str(d.get("mode") or ""), str(d.get("title") or ""), profile=str(d.get("profile") or ""),
                                             tools=d.get("tools"), how=d.get("how"))}
        if what == "reopen":
            return {"session": await m.reopen(sid, str(d.get("model") or ""), str(d.get("mode") or ""), str(d.get("text") or ""), str(d.get("profile") or ""), d.get("tools"), str(d.get("tool") or ""))}
        if what == "takeover":
            return {"session": await m.takeover(sid, bool(d.get("sure")), None if d.get("profile") is None else str(d["profile"]))}
        if what == "fork":
            return await m.fork(sid, d["entry"], bool(d.get("copy")), str(d.get("mode") or ""), str(d.get("profile") or ""))
        if what == "paste":
            return {"name": os.path.basename(m.paste(d["data"]))}
        if what == "search":
            return await m.search([str(w) for w in d["words"]][:8], int(d.get("limit") or 15), before=float(d.get("before") or 0), wide=d.get("wide") is True)
        if what == "reply":
            return m.desk.reply(d.get("call"), d.get("ok"), d.get("error"))
        if what in CODE:
            return await getattr(m.code, CODE[what])(*d.get("with") or [])
        if what == "add_profile":
            return await m.add_profile(d.get("tool"), d.get("name"))
        if what == "stop":
            return await m.stop(sid)
        if what == "rename":
            return await m.rename(sid, str(d["title"]))
        if what == "terminal":
            return {"command": await m.terminal(sid)}
        if what == "closed":
            return {"sessions": await m.closed()}
        if what == "shell":
            return m.shell.state() if d.get("on") is None else m.shell.set(d["on"] is True)
        if what == "services":
            return {"services": await look_at([x for x in d.get("list") or [] if isinstance(x, dict)])}
        if what == "ends":
            return await m.loose()
        if what == "ends_one":
            return {"repo": await m.ends.one(str(d["folder"]))}
        if what == "codex_may":
            return m.codex_may()
        if what == "folders":
            return {"folders": m.folders(str(d.get("path") or ""))}
        if what == "sign_in":
            return await m.sign_in(d.get("tool"), str(d.get("profile") or ""))
        if what == "sign_in_code":
            return await m.sign_in_code(str(d["code"]), str(d.get("profile") or ""))
        if what == "sign_in_state":
            return {"login": m.codexes[m.named("codex", d.get("profile"))].login}
        if what == "sign_in_cancel":
            return await m.cancel_sign_in(d.get("tool"))
        if what == "sign_out":
            return await m.sign_out(d.get("tool"), str(d.get("profile") or ""))
        raise Refused("This version does not know how to do that.")

    async def handle(self, line):
        try:
            d = json.loads(line)
            ident = d["id"]
        except (ValueError, KeyError, TypeError):
            return
        try:
            self.out({"re": ident, "ok": await self.do(d)})
        except Refused as e:
            self.out({"re": ident, "error": str(e)})
        except Exception as e:                          # one odd request must not end the agent
            self.out({"re": ident, "error": "Something went wrong here (%s: %s)." % (type(e).__name__, str(e)[:200])})

    def tell(self, state):
        # The load changes all the time; it is not worth a message of its own.
        core = json.dumps(dict(state, load=0), sort_keys=True)
        if core != self.told or time.time() - self.ticked > 15:
            self.out({"state": state} if core != self.told else {"tick": int(time.time()), "load": state["load"]})
            self.told, self.ticked = core, time.time()

    async def stream(self):
        """Changes in open conversations, quickly."""
        while True:
            for sid, entries in self.m.news():
                self.out({"news": sid, "entries": entries})
            await asyncio.sleep(.15 if self.m.watched else .5)

    async def look(self):
        while True:
            self.m.wake.clear()
            started = time.monotonic()
            try:
                await self.m.look()
                self.tell(self.m.state())
            except Exception as e:
                self.out({"trouble": "%s: %s" % (type(e).__name__, str(e)[:300])})
            quick = self.m.watched or self.m.first or self.m.started
            try:
                await asyncio.wait_for(self.m.wake.wait(), max(FAST if quick else SLOW, 4 * (time.monotonic() - started)))
                await asyncio.sleep(.1)                 # several changes at once make one message
            except asyncio.TimeoutError:
                pass


async def run():
    loop = asyncio.get_running_loop()
    lines = asyncio.StreamReader(limit=64 << 20)
    await loop.connect_read_pipe(lambda: asyncio.StreamReaderProtocol(lines), sys.stdin)
    out = os.fdopen(os.dup(1), "w", encoding="utf-8")

    def write(text):
        out.write(text)
        out.flush()
    agent = Agent(None, write)
    agent.m = Machine(hub=getattr(sys.modules.get("pandagent"), "hub", "0"), send=agent.out)
    agent.m.desk.tidy()
    try:
        agent.m.shell.refresh()
    except OSError:
        pass
    await agent.m.desk.run()
    agent.out({"hello": os.uname().nodename, "python": sys.version.split()[0], "system": sys.platform})
    jobs = [asyncio.ensure_future(j) for j in (agent.m.codex.run(), agent.look(), agent.stream())]
    try:
        while True:
            line = await lines.readline()
            if not line:                                # the hub is gone; sessions go on without us
                break
            task = asyncio.ensure_future(agent.handle(line))
            agent.busy.add(task)
            task.add_done_callback(agent.busy.discard)
    finally:
        for j in jobs:
            j.cancel()
        agent.m.desk.close()


def main():
    try:
        asyncio.run(run())
    except (KeyboardInterrupt, BrokenPipeError):
        pass
