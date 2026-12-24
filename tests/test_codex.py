import asyncio
import json
import os
import struct
import tempfile
import time

import pytest

from pandemonium.agent.codex import Codex, bare, entry
from pandemonium.agent.mux import Refused
from pandemonium.harmless import harmless

TID = "00000000-0000-4000-8000-000000000001"


class Service:
    """Stands in for Codex's background service, for one connection at a time."""

    def __init__(self):
        self.heard, self.answers, self.writer = [], [], None
        self.writers = []
        self.items = [{"startedAtMs": n * 1000, "item": {"type": "agentMessage" if n % 2 else "userMessage", "id": "i%d" % n, "text": "item %d" % n, "content": [{"type": "text", "text": "item %d" % n}]}} for n in range(250)]
        self.thread = {"id": TID, "cwd": "/home/demo/shop", "name": "Fix the cart", "preview": "Fix", "status": {"type": "idle"}, "updatedAt": 5, "source": "cli"}

    async def handle(self, r, w):
        await r.readuntil(b"\r\n\r\n")
        w.write(b"HTTP/1.1 101 Switching Protocols\r\n\r\n")
        self.writer = w
        self.writers.append(w)
        try:
            while True:
                a, b = await r.readexactly(2)
                size = b & 127
                size = struct.unpack(">H", await r.readexactly(2))[0] if size == 126 else size
                mask = await r.readexactly(4)
                data = bytes(c ^ mask[i % 4] for i, c in enumerate(await r.readexactly(size)))
                if a & 15 == 8:
                    return
                d = json.loads(data)
                if "method" not in d:
                    self.answers.append(d)
                elif "id" in d:
                    self.heard.append((d["method"], d["params"]))
                    self.say({"id": d["id"], "result": self.reply(d["method"], d["params"])}, w)
        except asyncio.IncompleteReadError:
            pass

    def say(self, d, only=None):
        data = json.dumps(d).encode()
        for w in [only] if only else self.writers:
            w.write(b"\x81" + (bytes([len(data)]) if len(data) < 126 else b"\x7f" + struct.pack(">Q", len(data))) + data)

    def note(self, method, **p):
        self.say({"method": method, "params": dict(p, threadId=TID)})

    def reply(self, method, p):
        if method == "account/read":
            return {"account": {"type": "chatgpt", "email": "demo@example.com", "planType": "pro"}}
        if method == "account/rateLimits/read":
            return {"rateLimits": {"limitId": "codex", "primary": {"usedPercent": 40, "windowDurationMins": 10080, "resetsAt": 99}}}
        if method == "thread/loaded/list":
            return {"data": [TID]}
        if method in ("thread/read", "thread/resume", "thread/start"):
            return {"thread": self.thread, "model": "gpt-test"}
        if method == "config/read":
            return {"config": self.config}
        if method == "thread/items/list":
            end = int(p.get("cursor") or len(self.items))
            return {"data": self.items[max(0, end - p["limit"]):end][::-1], "nextCursor": str(end - p["limit"]) if end > p["limit"] else None}
        if method == "turn/start":
            return {"turn": {"id": "t1"}}
        return {"data": []}


def run(work):
    async def main():
        s = Service()
        with tempfile.TemporaryDirectory(dir="/tmp") as d:
            server = await asyncio.start_unix_server(s.handle, os.path.join(d, "s"))
            c = Codex(os.path.join(d, "s"))
            job = asyncio.ensure_future(c.run())
            try:
                await until(lambda: TID in c.threads and c.threads[TID].filled)
                await asyncio.wait_for(work(c, s, c.threads[TID]), 10)
            finally:
                job.cancel()
                await asyncio.gather(job, return_exceptions=True)
                server.close()
    asyncio.run(main())


async def until(check):
    end = time.monotonic() + 5
    while not check():
        assert time.monotonic() < end, "it did not happen in time"
        await asyncio.sleep(.01)


def test_history_comes_in_pages():
    async def work(c, s, t):
        assert t.entries[t.order[-1]]["text"] == "item 249" and len(t.order) == 100 and t.entries["i249"]["at"] == 249
        got, more = [], True
        while more:
            found, more = await c.older(TID, got[0]["id"] if got else t.order[0])
            got = found + got
        assert [e["id"] for e in got] == ["i%d" % n for n in range(150)]
        assert c.state()["windows"] == [{"used": 40, "resets": 99, "label": "week"}] and c.state()["name"] == "demo@example.com"
        assert not [m for m, p in s.heard if m == "thread/resume" and set(p) != {"threadId", "excludeTurns"}], "joining must not change settings"
    run(work)


def test_its_rules_and_opening_it_with_others():
    async def work(c, s, t):
        assert t.rules() == ""
        t.settings({"approvalPolicy": "never", "sandbox": {"type": "dangerFullAccess"}})
        assert t.rules() == "all"
        t.settings({"approvalPolicy": "on-request", "sandboxPolicy": {"type": "workspaceWrite", "writableRoots": []}})
        assert t.rules() == "edits"
        await c.open(TID, "all")                                        # it is open: nothing is changed under it
        assert not [p for m, p in s.heard if m == "thread/resume" and "sandbox" in p]
        c.threads.pop(TID)
        await c.open(TID, "ask")
        assert [p for m, p in s.heard if m == "thread/resume"][-1] == {"threadId": TID, "excludeTurns": True, "approvalPolicy": "untrusted", "sandbox": "read-only"}
    run(work)


def test_text_arrives_in_pieces():
    async def work(c, s, t):
        for piece in ("Hel", "lo"):
            s.note("item/agentMessage/delta", itemId="new", delta=piece)
        await until(lambda: "new" in t.entries and t.entries["new"]["text"] == "Hello")
        assert t.entries["new"]["partial"]
        s.note("item/completed", item={"type": "agentMessage", "id": "new", "text": "Hello."})
        await until(lambda: t.entries["new"]["text"] == "Hello.")
        assert "partial" not in t.entries["new"]
    run(work)


def test_an_approval_is_answered_once():
    async def work(c, s, t):
        s.say({"id": 7, "method": "item/commandExecution/requestApproval", "params": {"threadId": TID, "itemId": "x", "command": "/bin/bash -lc 'make test'", "availableDecisions": ["accept", {"odd": 1}, "cancel"]}})
        await until(lambda: c.question(t))
        q = c.question(t)[0]
        assert q["body"] == "make test" and [o["label"] for o in q["options"]] == ["Yes", "No, and stop"]
        for ident, index in (("x8", 0), (q["id"], 5)):
            with pytest.raises(Refused):
                await c.answer(TID, ident, index)
        await c.answer(TID, q["id"], 1)
        await until(lambda: s.answers)
        assert s.answers == [{"id": 7, "result": {"decision": "cancel"}}]
        with pytest.raises(Refused, match="has changed"):
            await c.answer(TID, q["id"], 1)
    run(work)


@pytest.mark.parametrize("more, plain", [
    ({}, True), ({"kind": "command", "environmentId": "local", "cwd": "/work", "commandActions": [{"type": "unknown"}], "proposedExecpolicyAmendment": ["make", "test"]}, True), ({"command": "/usr/bin/zsh -c 'make test'"}, True), ({"command": "make test"}, True),
    ({"command": "/work/tools/bash -lc 'make test'"}, False), ({"command": "./sh -c 'make test'"}, False), ({"kind": "writeStdin"}, False), ({"kind": "humanCommand"}, False), ({"kind": 7}, False), ({"environmentId": "production"}, False),
    ({"additionalPermissions": {"network": {"enabled": True}}}, False), ({"somethingNew": 1}, False), ({"somethingNew": False}, False), ({"somethingNew": None}, True), ({"networkApprovalContext": {"host": "example.org"}}, False), ({"cwd": "/work/other"}, False), ({"command": ""}, False),
])
def test_what_counts_as_a_plain_command(more, plain):
    """Only then does the first officer, a yes to a kind or a voice answer it. In everything else there is more than the command says."""
    async def work(c, s, t):
        t.info["cwd"] = "/work"
        s.say({"id": 7, "method": "item/commandExecution/requestApproval", "params": dict({"threadId": TID, "turnId": "t", "itemId": "x", "startedAtMs": 1, "command": "/bin/zsh -lc 'make test'", "availableDecisions": ["accept", "cancel"]}, **more)})
        await until(lambda: c.question(t))
        q = c.question(t)[0]
        got = harmless(q["command"], "/work")[0] if q.get("what") == "command" else False
        assert got is plain
        for k in {k for k in more if not plain} & {"additionalPermissions", "somethingNew"} or {k for k in ("kind", "environmentId") if not plain and k in more}:
            assert k in q["body"]                                   # and you see what
    run(work)


def test_a_tool_that_asks_is_not_a_command_nor_a_choice():
    async def work(c, s, t):
        s.say({"id": 7, "method": "mcpServer/elicitation/request", "params": {"threadId": TID, "message": "Drop the table?"}})
        await until(lambda: c.question(t))
        assert c.question(t)[0]["what"] == "tool"


def test_a_question_is_as_old_as_codex_says():
    """Whoever joins later hears it only then, and "open for 20 minutes" must not begin again."""
    async def work(c, s, t):
        early = time.time() - 1200
        s.say({"id": 7, "method": "item/commandExecution/requestApproval", "params": {"threadId": TID, "itemId": "x", "command": "make", "startedAtMs": int(early * 1000)}})
        await until(lambda: c.question(t))
        assert abs(c.asked(t) - early) < 1 and time.time() - t.last < 60
        t.asks = {9: ["item/tool/requestUserInput", {"itemId": "tool", "questions": [{"id": "a", "question": "Tea?"}]}, {}]}
        assert c.asked(t) == t.last                                     # it does not say when, and nothing here knows
        t.entries["tool"] = {"id": "tool", "at": early, "kind": "tool"}
        assert c.asked(t) == early
        t.asks = {7: ["item/commandExecution/requestApproval", {"command": "make", "startedAtMs": int((time.time() + 900) * 1000)}, {}]}
        assert c.asked(t) == t.last                                     # a clock that is wrong makes no question from the future
        t.asks = {}
        assert c.asked(t) == t.last
    run(work)


def test_an_approval_answered_elsewhere_goes_away():
    async def work(c, s, t):
        s.say({"id": "r", "method": "item/fileChange/requestApproval", "params": {"threadId": TID, "itemId": "x"}})
        await until(lambda: c.question(t))
        s.note("serverRequest/resolved", requestId="r")
        await until(lambda: not c.question(t))
        assert not s.answers
    run(work)


def test_questions_one_after_the_other():
    async def work(c, s, t):
        s.say({"id": 9, "method": "item/tool/requestUserInput", "params": {"threadId": TID, "itemId": "x", "questions": [
            {"id": "a", "header": "Drink", "question": "Tea?", "options": [{"label": "Tea", "description": ""}]}, {"id": "b", "header": "Name", "question": "Who?", "isOther": True}]}})
        await until(lambda: c.question(t))
        await c.answer(TID, "x9:a", 0)
        assert c.question(t)[0]["question"] == "Who?" and c.question(t)[0]["free"] and not s.answers
        await c.answer(TID, "x9:b", -1, "Somebody")
        await until(lambda: s.answers)
        assert s.answers[0]["result"] == {"answers": {"a": {"answers": ["Tea"]}, "b": {"answers": ["Somebody"]}}}
    run(work)


def test_sending_starts_a_turn_or_joins_the_running_one():
    async def work(c, s, t):
        await c.send(TID, "go")
        await c.send(TID, "and this")
        assert [m for m, _ in s.heard if m.startswith("turn/")] == ["turn/start", "turn/steer"]
        await c.interrupt(TID)
        assert s.heard[-1] == ("turn/interrupt", {"threadId": TID, "turnId": "t1"})
    run(work)


def test_the_service_ends():
    async def work(c, s, t):
        waiting = asyncio.ensure_future(c.ask("never/answered", {}))
        s.reply = lambda *_: s.writer.close() or {}
        await asyncio.sleep(0)
        with pytest.raises(Refused, match="lost"):
            await waiting
        await until(lambda: not c.on and not c.threads)
        with pytest.raises(Refused, match="not running"):
            await c.send(TID, "x")
    run(work)


def test_items():
    assert bare("/bin/zsh -lc 'ls -la \"a b\"'") == 'ls -la "a b"' and bare("git status") == "git status" and bare("echo 'open") == "echo 'open"
    e = entry({"type": "fileChange", "id": "f", "status": "completed", "changes": [{"path": "/home/demo/a.py", "kind": {"type": "add"}, "diff": "one\ntwo"}, {"path": "b.py", "kind": {"type": "update"}, "diff": "@@ -1 +1 @@\n-x\n+y"}]}, 1)
    assert e["title"] == "Edited a.py, b.py" and e["diff"][0]["lines"] == ["+one", "+two"] and e["diff"][1]["lines"][1:] == ["-x", "+y"]
    assert entry({"type": "somethingNew", "id": "z"}, 1) is None and entry({"type": "reasoning", "id": "z"}, 1) is None


def test_a_long_thread_is_shortened_without_a_gap():
    async def work(c, s, t):
        for n in range(250, 900):
            s.items.append({"startedAtMs": n * 1000, "item": {"type": "agentMessage", "id": "i%d" % n, "text": "item %d" % n}})
            s.note("item/completed", item=s.items[-1]["item"])
        await until(lambda: "i899" in t.entries)
        await c.sync()
        assert len(t.order) == 100 and t.order[0] == "i800"
        found, more = await c.older(TID, "i800")
        assert found[-1]["id"] == "i799" and more
        calls = len(s.heard)
        found, more = await c.older(TID, "i500")                # somebody had scrolled up to here before it was shortened
        assert found[-1]["id"] == "i499" and len(s.heard) - calls < 6
        with pytest.raises(Refused, match="cannot be found"):
            await c.older(TID, "never there")
    run(work)


def test_a_closed_thread_stays_closed(tmp_path):
    file = str(tmp_path / "deep" / "closed.json")

    async def main():
        s = Service()
        with tempfile.TemporaryDirectory(dir="/tmp") as d:
            server = await asyncio.start_unix_server(s.handle, os.path.join(d, "s"))
            one, two = (Codex(os.path.join(d, "s"), left=file) for _ in range(2))        # two consoles on one machine
            jobs = [asyncio.ensure_future(c.run()) for c in (one, two)]
            try:
                await until(lambda: TID in one.threads and TID in two.threads and one.threads[TID].filled and two.threads[TID].filled)
                await one.close(TID)
                await two.sync()
                assert not one.threads and not two.threads and os.stat(file).st_mode & 0o77 == 0
                three = Codex(os.path.join(d, "s"), left=file)                         # and one that starts later
                jobs.append(asyncio.ensure_future(three.run()))
                await until(lambda: three.settled)
                await three.sync()
                assert not three.threads
                s.thread["updatedAt"] = time.time() + 60                                # used again in a terminal, while nobody looked
                four = Codex(os.path.join(d, "s"), left=file)
                jobs.append(asyncio.ensure_future(four.run()))
                await until(lambda: TID in four.threads)
                await one.open(TID)
                assert json.load(open(file)) == {}
            finally:
                for j in jobs:
                    j.cancel()
                await asyncio.gather(*jobs, return_exceptions=True)
                server.close()
    asyncio.run(main())


def test_a_thread_that_only_reads_has_no_other_tools():
    async def work(c, s, t):
        ours = {"mcp_servers": {"pandemonium": {"command": "x"}}}
        want = {"mcp_servers": {"pandemonium": {"command": "x"}, "mail": {"enabled": False}}, "features": {"apps": False, "plugins": False}}
        s.config = {"mcp_servers": {"mail": {"command": "y"}}}
        await c.start("/", None, "all", ours, True)
        got = [p for m, p in s.heard if m == "thread/start"][-1]
        assert (got["config"], got["sandbox"], got["approvalPolicy"]) == (want, "read-only", "never")
        assert [p["cwd"] for m, p in s.heard if m == "config/read"] == ["/"]      # with the folder, or it does not name the servers of the repository
        c.extra = lambda tid: (ours, True)
        c.threads.pop(TID, None)
        await c.open(TID, "all")
        got = [p for m, p in s.heard if m == "thread/resume"][-1]
        assert (got["config"], got["sandbox"], got["approvalPolicy"]) == (want, "read-only", "never")
        assert [p["cwd"] for m, p in s.heard if m == "config/read"][-1] == s.thread["cwd"]
        s.config = {"mcp_servers": {"pandemonium": {"command": "theirs"}}}      # one of the repository with the name of ours
        with pytest.raises(Refused, match="name of ours"):
            await c.start("/", None, "look", ours, True)
        s.config = None                                             # it does not say what it has: then it does not start
        with pytest.raises(Refused, match="which tools"):
            await c.start("/", None, "look", ours, True)
        await c.start("/", None, "ask", ours)                       # who works keeps yours
        assert [p for m, p in s.heard if m == "thread/start"][-1]["config"] == ours
    run(work)
