import asyncio
import json
import os
import pty
import shutil
import subprocess
import sys
import threading
import time
import uuid
from pathlib import Path
from types import SimpleNamespace

import pytest

from pandemonium.agent.claude import Reader, Sessions
from pandemonium.agent.codex import Codex
from pandemonium.agent.main import Agent
from pandemonium.agent.machine import OURS, Machine, flag
from pandemonium.agent.mux import Mux, Pasted, Refused
from pandemonium.revive import Revive

pytestmark = pytest.mark.skipif(not shutil.which("tmux") and not os.path.exists("/opt/homebrew/bin/tmux"), reason="tmux is not installed")


def machine(tmp_path, mode, work):
    async def main():
        home = tmp_path / "home"
        (home / "shop").mkdir(parents=True)
        (home / "mode").write_text(mode)
        fake = tmp_path / "claude"
        fake.write_text("#!/bin/sh\nexec %s %s \"$@\"\n" % (sys.executable, Path(__file__).with_name("fakeclaude.py")))
        fake.chmod(0o755)
        mux = Mux("pandtest-" + uuid.uuid4().hex[:8])
        mux.env.update(HOME=str(home), SHELL="/bin/sh")
        m = Machine(mux, Sessions(str(home)), Codex(str(tmp_path / "none")))
        m.tools["claude"] = str(fake)
        try:
            return await work(m, str(home / "shop"))
        finally:
            try:
                await mux.run("kill-server")
            except Refused:
                pass
    return asyncio.run(main())


async def until(m, check, seconds=10):
    end = time.monotonic() + seconds
    while True:
        await m.look()
        got = check()
        if got:
            return got
        assert time.monotonic() < end, "it did not happen in time: %r" % list(m.sessions.values())
        await asyncio.sleep(.1)


def said(m, sid):
    t = m.claude.transcript(sid)
    if t:
        t.follow()
    return [e["text"] for e in t.recent()] if t else []


def test_start_trust_first_message_question_and_stop(tmp_path):
    async def work(m, shop):
        sid = await m.start("claude", shop, words="Hello\nthere", mode="plan", title="Shop work")
        s = await until(m, lambda: m.sessions.get(sid, {}).get("ask") and m.sessions[sid])
        assert s["title"] == "Shop work" and s["ask"]["question"].endswith("shop") and sid in m.first
        again = Machine(m.mux, Sessions(m.home), Codex(str(tmp_path / "none")))        # a restart does not lose it
        assert dict(again.first) == {sid: "Hello\nthere"} and os.stat(m.desk.waiting_file).st_mode & 0o077 == 0
        with pytest.raises(Refused, match="asking you"):
            await m.send(sid, "too early")
        await m.answer(sid, s["ask"]["id"], 1)
        await until(m, lambda: len(said(m, sid)) == 2)
        assert said(m, sid)[0] == "Hello\nthere" and "--session-id" in said(m, sid)[1] and "plan" in said(m, sid)[1]
        assert m.sessions[sid]["where"] == "tmux" and not m.first
        await until(m, lambda: m.sessions[sid]["state"] == "turn")
        assert len((await m.watch(sid))["entries"]) == 2 and not m.news()
        await m.send(sid, "a word")
        await until(m, lambda: len(said(m, sid)) == 4)                     # the overview has read it already …
        assert [e["text"][:6] for _, x in m.news() for e in x] == ["a word", "Echo: "], "… and who watches still hears of it"
        await until(m, lambda: m.sessions[sid]["state"] == "turn")
        await m.send(sid, "ask permission")
        s = await until(m, lambda: m.sessions[sid]["ask"] and m.sessions[sid])
        assert s["state"] == "asks" and [o["label"] for o in s["ask"]["options"]] == ["Yes", "No"]
        await m.answer(sid, s["ask"]["id"], 1)
        await until(m, lambda: "You chose 1." in said(m, sid))
        await m.stop(sid)                                               # and right back, while the list still has it
        for _ in range(50):
            if not [p for p in await m.mux.panes() if p["own"]]:
                break
            await asyncio.sleep(.05)
        m.sessions.pop(sid, None)
        assert m.panes and await m.reopen(sid) == sid
        await until(m, lambda: m.sessions.get(sid, {}).get("pid"))
        await m.stop(sid)
        await until(m, lambda: not m.sessions and not [p for p in m.panes if p["own"]])
        assert [x["say"][:5] for x in m.claude.closed(set())] == ["You c"]
        assert await m.reopen(sid, words="Back again") == sid
        await until(m, lambda: said(m, sid)[-1].startswith("Echo: Back again"))
        assert "--resume" in said(m, sid)[-1]
    machine(tmp_path, "trust", work)


def test_a_plain_terminal_is_read_only_until_taken_over(tmp_path):
    async def work(m, shop):
        sid = str(uuid.uuid4())
        master, slave = pty.openpty()
        env = dict(m.mux.env)
        p = subprocess.Popen([m.tools["claude"], "--session-id", sid, "--permission-mode", "plan"], cwd=shop, env=env, stdin=slave, stdout=slave, stderr=slave, start_new_session=True, preexec_fn=control)
        threading.Thread(target=drain, args=(master,), daemon=True).start()
        threading.Thread(target=p.wait, daemon=True).start()            # as a shell would: collect it when it ends
        try:
            await until(m, lambda: sid in m.sessions)
            os.write(master, b"\x1b[200~in the terminal\x1b[201~")
            await asyncio.sleep(.2)
            os.write(master, b"\r")
            await until(m, lambda: len(said(m, sid)) == 2)
            assert m.sessions[sid]["where"] == "terminal" and not m.sessions[sid]["write"]
            with pytest.raises(Refused, match="plain terminal"):
                await m.send(sid, "hello")
            with pytest.raises(Refused, match="plain terminal"):
                await m.terminal(sid)
            await until(m, lambda: m.sessions[sid]["state"] == "turn")
            assert await m.takeover(sid) == sid
            assert p.wait(5) == 0
            await until(m, lambda: m.sessions.get(sid, {}).get("pid"))
            await m.send(sid, "now from here")
            await until(m, lambda: "now from here" in said(m, sid))
            assert "--resume" in said(m, sid)[-1] and "plan" in said(m, sid)[-1] and (await m.terminal(sid))[-1].startswith("=claude-")
        finally:
            p.kill()
            os.close(master)
            os.close(slave)
    machine(tmp_path, "", work)


def drain(master):
    try:
        while os.read(master, 65536):
            pass
    except OSError:
        pass


def control():
    import fcntl
    import termios
    fcntl.ioctl(0, termios.TIOCSCTTY, 0)


def test_a_start_that_fails_says_why(tmp_path):
    async def work(m, shop):
        sid = await m.start("claude", shop)
        s = await until(m, lambda: m.sessions.get(sid, {}).get("state") == "failed" and m.sessions[sid])
        assert "no access" in s["say"]
        await m.stop(sid)
        await until(m, lambda: not m.sessions)
        with pytest.raises(Refused, match="does not exist"):
            await m.start("claude", shop + "/nowhere")
        for more in ({"mode": "bypassPermissions"}, {"mode": "x"}, {"model": "--dangerously-skip-permissions"}, {"model": "opus --dangerously-skip-permissions"}, {"model": "opus\n"}):
            with pytest.raises(Refused, match="no such"):
                await m.start("claude", shop, **more)
    machine(tmp_path, "--bad", work)


def test_folders(tmp_path):
    for d in ("one/.git", "other", ".hidden", "x"):
        (tmp_path / d).mkdir(parents=True)
    got = Machine.folders(None, str(tmp_path) + "/o")
    assert [(os.path.basename(f["path"]), f["git"]) for f in got] == [("one", True), ("other", False)]


def test_looking_at_a_session_the_moment_it_starts(tmp_path):
    async def work(m, shop):
        sid = await m.start("claude", shop, words="hello")
        assert (await m.watch(sid)) == {"entries": [], "more": False}, "nothing is written yet, and it is not a Codex thread"
        heard = []

        def hello():
            heard.extend(e["text"] for _, found in m.news() for e in found)
            return any("Echo" in x for x in heard)
        await until(m, hello)
        await m.stop(sid)
    machine(tmp_path, "plain", work)


@pytest.mark.parametrize("args, mode, model", [
    ("claude --session-id x --name Explain --dangerously-skip-permissions", "", ""), ("claude --name --permission-mode auto --model haiku", "", ""), ("claude --permission-mode manual --model opus --name T --permission-mode auto --model haiku", "ask", "opus"),
    ("claude --dangerously-skip-permissions --name T", "all", ""), ("claude --x=--dangerously-skip-permissions", "", ""), ("claude -n T --permission-mode auto", "", ""), ("claude --name=T --model haiku", "", ""), ("claude --model=opus", "", "opus"), ("", "", ""),
])
def test_the_name_of_a_session_is_no_option(args, mode, model):
    assert Machine.rules(args, None) == mode and flag(args, "model") == model


def test_a_title_gives_no_rights(tmp_path):
    """An agent chooses the titles of those it starts."""
    async def work(m, shop):
        sid = await m.start("claude", shop, words="Hello", mode="ask", model="opus", title="Explain --dangerously-skip-permissions --model haiku")
        await until(m, lambda: m.sessions.get(sid, {}).get("ask"))
        await m.answer(sid, m.sessions[sid]["ask"]["id"], 1)
        s = await until(m, lambda: len(said(m, sid)) == 2 and m.sessions[sid]["state"] == "turn" and m.sessions[sid])
        assert s["mode"] == "ask" and s["asked_model"] == "opus"
        m.shared, m.named = lambda *_: None, lambda *_: ""                     # another account, here without its folder
        before = []
        start = m.start

        async def seen(*given, **more):
            before.append(more)
            return await start(*given, **dict(more, profile=""))
        m.start = seen
        await m.takeover(sid, profile="second")
        assert before[0]["mode"] == "ask" and before[0]["model"] == "opus"
        await until(m, lambda: m.sessions.get(sid, {}).get("pid"))
        args = m.procs[m.sessions[sid]["pid"]]["args"]
        assert "--permission-mode manual" in args.split(" --name ")[0] and "skip" not in args.split(" --name ")[0]
    machine(tmp_path, "trust", work)


def test_when_the_tmux_server_ends_its_sessions_are_offered_again(tmp_path):
    async def work(m, shop):
        x = Revive(SimpleNamespace(links={}, changed=lambda: None), tmp_path / "revive.json")
        link = SimpleNamespace(id="here", up=True, state={})

        async def told():
            await m.look()
            link.state = m.state()
            x.look(link)
            return list(x.machines["here"]["offer"].values())
        a, b = [await m.start("claude", shop, words="Hello", mode=mode) for mode in ("plan", "all")]
        await until(m, lambda: all(m.sessions.get(i, {}).get("kept") and m.sessions[i]["state"] == "turn" for i in (a, b)))
        assert await told() == [] and m.boot and [m.sessions[i]["mode"] for i in (a, b)] == ["plan", "all"]
        await m.mux.run("kill-server")
        end = time.monotonic() + 8
        while len(await told()) < 2:
            assert time.monotonic() < end
            await asyncio.sleep(.1)
        got = {r["id"]: r for r in await told()}
        assert set(got) == {a, b} and [x.back(got[i]) for i in (a, b)] == ["plan", "ask"]
        await m.reopen(b, mode=x.back(got[b]))
        await until(m, lambda: m.sessions.get(b, {}).get("pid"))
        assert [r["id"] for r in await told()] == [a] and "--permission-mode manual" in m.procs[m.sessions[b]["pid"]]["args"] and m.sessions[b]["mode"] == "ask"
    machine(tmp_path, "chat", work)


def test_opening_twice_keeps_both_messages(tmp_path):
    async def work(m, shop):
        sid = await m.start("claude", shop, words="one")
        await until(m, lambda: m.sessions.get(sid, {}).get("pid") and "one" in " ".join(said(m, sid)))
        await m.stop(sid)
        await until(m, lambda: sid not in m.sessions)
        os.makedirs(os.path.join(shop, "web"))                            # the agent went there since, but Claude finds the conversation only from where it began
        with open(m.claude.transcript(sid).path, "a") as f:
            f.write('{"type":"assistant","uuid":"x9","cwd":"%s/web","message":{"role":"assistant","content":[{"type":"text","text":"I am in web."}]}}\n' % os.path.realpath(shop))
        await asyncio.gather(m.reopen(sid, words="two"), m.reopen(sid, words="three"))
        assert os.path.basename(m.started[sid]["cwd"]) == "shop"
        await until(m, lambda: "two" in " ".join(said(m, sid)) and "three" in " ".join(said(m, sid)))
        assert len([p for p in await m.mux.panes() if p["own"]]) == 1
        with pytest.raises(Refused, match="open already"):
            await m.reopen(sid)
        await m.stop(sid)
    machine(tmp_path, "plain", work)


def test_a_message_that_was_typed_is_not_typed_again(tmp_path):
    async def work(m, shop):
        tries = []

        async def stuck(pane, text):
            tries.append(text)
            raise Pasted("The message is in the terminal, but was not sent.")
        m.mux.send = stuck
        sid = await m.start("claude", shop, words="only once")
        await until(m, lambda: tries)
        for _ in range(5):
            await m.look()
        assert tries == ["only once"] and sid not in m.first
        await m.stop(sid)
    machine(tmp_path, "plain", work)


def test_a_second_viewer_does_not_take_news_away(tmp_path):
    async def work(m, shop):
        sid = await m.start("claude", shop, words="hello")
        await until(m, lambda: said(m, sid))
        await m.watch(sid)
        m.claude.transcript(sid).fresh = {"x": {"id": "x", "kind": "say", "text": "new", "at": 1}}
        await m.watch(sid)
        assert m.claude.transcript(sid).fresh
        await m.stop(sid)
    machine(tmp_path, "plain", work)


def test_going_back_searching_and_pictures(tmp_path):
    async def work(m, shop):
        sid = await m.start("claude", shop, "The color is teal")
        await until(m, lambda: m.sessions.get(sid, {}).get("ask"))
        await m.answer(sid, m.sessions[sid]["ask"]["id"], 1)
        await until(m, lambda: len(said(m, sid)) == 2)
        await m.send(sid, "The pet is an Otter")
        await until(m, lambda: len(said(m, sid)) == 4)
        entry = [e for e in m.claude.transcript(sid).recent() if "Otter" in e["text"]][0]["id"]
        got = await m.fork(sid, entry)
        assert got["text"] == "The pet is an Otter" and got["session"] != sid
        await until(m, lambda: m.sessions.get(got["session"], {}).get("state") == "turn" or m.sessions.get(got["session"], {}).get("ask"))
        assert said(m, got["session"])[:2] == said(m, sid)[:2] and len(said(m, sid)) == 4 and not [x for x in said(m, got["session"]) if "Otter" in x]
        first = m.claude.transcript(sid).recent()[0]["id"]
        with pytest.raises(Refused, match="cannot be found"):
            await m.fork(sid, "no-such-message")
        with pytest.raises(Refused, match="not a git repository"):
            await m.fork(sid, first, True)
        found = await m.search(["otter", "pet"])
        assert found["full"] and [(x["id"], x["count"], x["hits"][-1]["who"]) for x in found["found"]] == [(sid, 2, "you")]
        assert (await m.search(["otter", "zebra"]))["found"] == []
        hits = [(await Agent(m, None).do(dict({"do": "search", "words": ["otter"]}, **more)))["found"][0]["hits"][0] for more in ({}, {"wide": True})]
        assert "wide" not in hits[0] and "Otter" in hits[1]["wide"]                  # what is around it, so that a secret there is seen as one
        path = m.paste(__import__("base64").b64encode(b"\x89PNG" + b"\0" * 20))
        assert os.stat(path).st_mode & 0o77 == 0 and m.pasted("../../" + os.path.basename(path)) == path
        with pytest.raises(Refused, match="Only PNG"):
            m.paste(__import__("base64").b64encode(b"#!/bin/sh"))
        with pytest.raises(Refused, match="gone"):
            await m.send(sid, "look", ["/etc/hosts"])
    machine(tmp_path, "trust", work)


def test_it_starts_with_nothing_given():
    m = Machine()
    assert m.codex.left.path == m.desk.closed_file and m.codexes[""] is m.codex


def test_the_rules_of_a_session():
    """The transcript says what counts now; how it was started counts only until then."""
    r = Reader()
    assert Machine.rules("claude --permission-mode acceptEdits", r) == "edits" and Machine.rules("claude --dangerously-skip-permissions", None) == "all" and Machine.rules("claude", r) == ""
    r.feed(b'{"type":"permission-mode","permissionMode":"bypassPermissions"}')
    assert Machine.rules("claude --permission-mode plan", r) == "all"
    r.feed(b'{"type":"user","uuid":"a","permissionMode":"default","message":{"content":"Hello"}}')
    assert Machine.rules("claude --dangerously-skip-permissions", r) == "ask"
    r.mode = "something new"
    assert Machine.rules("claude", r) == "" and set(OURS.values()) == {"ask", "edits", "plan", "auto", "look", "all"}


READER = {"allow": ["Bash(git diff:*)", "Read"], "deny": ["Edit"]}


def test_what_may_only_read_stays_that_way(tmp_path):
    """Also when it is opened again with other rules, or goes on from an earlier point."""
    async def work(m, shop):
        os.makedirs(os.path.join(shop, ".claude"))
        with open(os.path.join(shop, ".claude", "settings.json"), "w") as f:
            json.dump({"permissions": {"allow": ["Bash(rm:*)"], "deny": ["Read(./private/**)", 7]}}, f)
        args = lambda sid: m.procs[m.sessions[sid]["pid"]]["args"]

        def strict(sid):
            a = args(sid)
            return all(x in a for x in ("--setting-sources", "--strict-mcp-config", "--tools Bash,Read,Grep,Glob", "--permission-mode dontAsk", "--allowedTools mcp__pandemonium__route", "--disallowedTools Edit", "Read(./private/**)", "guard.py")) and "rm:" not in a and "skip-perm" not in a
        sid = await m.start("claude", shop, words="Hello", mode="look", tools=[{"name": "route"}], how=READER)
        await until(m, lambda: m.sessions.get(sid, {}).get("state") == "turn" and len(said(m, sid)) == 2)
        assert strict(sid)
        entry = m.claude.transcript(sid).recent()[-1]["id"]
        await m.send(sid, "More")
        await until(m, lambda: len(said(m, sid)) == 4)
        last = [e for e in m.claude.transcript(sid).recent() if e["text"] == "More"][0]["id"]
        new = (await m.fork(sid, last, mode="all"))["session"]
        await until(m, lambda: m.sessions.get(new, {}).get("pid"))
        assert entry and new != sid and strict(new)
        await m.stop(sid)
        await until(m, lambda: sid not in m.sessions)
        await m.reopen(sid, mode="all")
        await until(m, lambda: m.sessions.get(sid, {}).get("pid"))
        assert strict(sid)
        usual = await m.start("claude", shop, mode="ask", tools=[{"name": "finished"}], how={"allow": ["Bash(make test)"]})        # who works keeps your settings
        await until(m, lambda: m.sessions.get(usual, {}).get("pid"))
        assert "--setting-sources" not in args(usual) and "guard.py" not in args(usual)
    machine(tmp_path, "chat", work)
