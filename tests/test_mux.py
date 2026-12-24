import asyncio
import os
import shutil
import sys
import time
import uuid
from pathlib import Path

import pytest

from pandemonium.agent.mux import SIZE, Mux, Refused

pytestmark = pytest.mark.skipif(not shutil.which("tmux") and not os.path.exists("/opt/homebrew/bin/tmux"), reason="tmux is not installed")
STANDIN = str(Path(__file__).with_name("standin.py"))


def session(tmp_path, mode, work):
    """Runs `work(mux, pane, log)` with the stand-in open in a tmux server that exists only for this test."""
    async def main():
        mux, log = Mux("pandtest-" + uuid.uuid4().hex[:8]), tmp_path / "log"
        mux.env["CLAUDECODE"] = ""
        del mux.env["CLAUDECODE"]
        log.write_text("")
        try:
            await mux.start("one", str(tmp_path), [sys.executable, STANDIN, str(log), mode])
            await wait(lambda: "started" in log.read_text())
            await asyncio.sleep(.2)
            pane = [p for p in await mux.panes() if p["own"]][0]
            return await work(mux, pane, log)
        finally:
            try:
                await mux.run("kill-server")
            except Refused:
                pass
    return asyncio.run(main())


async def wait(check, seconds=8):
    end = time.monotonic() + seconds
    while not check():
        assert time.monotonic() < end, "it did not happen in time"
        await asyncio.sleep(.05)


def test_a_message_with_several_lines(tmp_path):
    async def work(mux, pane, log):
        await mux.send(pane, "first line\nsecond; $HOME `line` 'é'\n")
        await wait(lambda: "message" in log.read_text())
        return log.read_text()
    got = session(tmp_path, "chat", work)
    assert "message|first line\\nsecond; $HOME `line` 'é'\n" in got and "|clean\n" in got


def test_text_left_in_the_composer_is_not_sent(tmp_path):
    async def work(mux, pane, log):
        with pytest.raises(Refused, match="unsent text"):
            await mux.send(pane, "hello")
        return log.read_text()
    assert "message" not in session(tmp_path, "draft", work)


def test_an_answer(tmp_path):
    async def work(mux, pane, log):
        q = await mux.question(pane)
        assert [o["label"] for o in q["options"]] == ["Yes", "Yes, always", "No"]
        with pytest.raises(Refused, match="asking you"):
            await mux.send(pane, "hello")
        await mux.answer(pane, q["id"], 2)
        await wait(lambda: "answer" in log.read_text())
        return log.read_text()
    assert "answer|make test|No\n" in session(tmp_path, "ask", work)


def test_a_question_that_changes_is_not_answered(tmp_path):
    async def work(mux, pane, log):
        q = await mux.question(pane)
        with pytest.raises(Refused, match="has changed"):
            await mux.answer(pane, q["id"], 1)
        with pytest.raises(Refused, match="has changed"):
            await mux.answer(pane, q["id"], 0)
        return log.read_text()
    assert "answer" not in session(tmp_path, "changing", work)


def test_a_command_that_fails_leaves_its_message(tmp_path):
    async def main():
        mux = Mux("pandtest-" + uuid.uuid4().hex[:8])
        try:
            await mux.start("one", str(tmp_path), [sys.executable, "-c", "print('cannot start'); raise SystemExit(3)"])
            for _ in range(80):
                panes = [p for p in await mux.panes() if p["own"]]
                if panes and panes[0]["dead"]:
                    break
                await asyncio.sleep(.1)
            assert panes[0]["dead"] and "cannot start" in await mux.capture(panes[0])
            with pytest.raises(Refused, match="does not exist"):
                await mux.start("two", str(tmp_path / "nowhere"), ["true"])
        finally:
            await mux.run("kill-server")
    asyncio.run(main())


def test_which_server_runs(tmp_path):
    """The server outlives its last session, so that its end means a crash or a restart."""
    async def main():
        mux = Mux("pandtest-" + uuid.uuid4().hex[:8])
        try:
            await mux.panes()
            assert mux.running == ""
            await mux.run("start-server", ";", "new-session", "-d", "-s", "x", "sleep 60")        # started without our options, as from a shell
            await mux.panes()
            first = mux.running
            assert first.count("|") == 1 and first.replace("|", "").isdigit()
            await mux.run("kill-session", "-t", "=x")
            assert [p for p in await mux.panes() if p["own"]] == [] and mux.running == first
            again = Mux(mux.server)                                     # another agent program finds the same one
            await again.panes()
            assert again.running == first
            again.tmux = "/usr/bin/false"
            await again.panes()
            await mux.run("kill-server")
            await asyncio.sleep(.2)
            await mux.panes()
            assert mux.running == ""
        finally:
            try:
                await mux.run("kill-server")
            except Refused:
                pass
    asyncio.run(main())


def test_two_messages_at_once_do_not_swap_places(tmp_path):
    async def work(mux, pane, log):
        others = []
        for i in range(4):
            other = tmp_path / ("log%d" % i)
            other.write_text("")
            await mux.start("other%d" % i, str(tmp_path), [sys.executable, STANDIN, str(other), "chat"])
            others.append(other)
        await wait(lambda: all("started" in x.read_text() for x in others))
        await asyncio.sleep(.3)
        panes = {p["name"]: p for p in await mux.panes()}
        await asyncio.gather(*[mux.send(panes["other%d" % i], "for number %d" % i) for i in range(4)])
        await wait(lambda: all("message" in x.read_text() for x in others))
        for i, x in enumerate(others):
            assert "for number %d" % i in x.read_text() and x.read_text().count("for number") == 1
        assert not (await mux.run("list-buffers")).strip()
    session(tmp_path, "chat", work)


def test_a_window_that_nobody_shows_gets_its_size_back(tmp_path):
    async def work(mux, pane, log):
        await mux.run("resize-window", "-t", "=one:", "-x", "80", "-y", "24")
        small = [p for p in await mux.panes() if p["own"]][0]
        assert small["size"] == (80, 24)
        await mux.roomy(dict(small, attached=True))
        assert [p for p in await mux.panes() if p["own"]][0]["size"] == (80, 24), "somebody is looking at it"
        await mux.roomy(dict(small, own=False))
        assert [p for p in await mux.panes() if p["own"]][0]["size"] == (80, 24), "it is not ours"
        await mux.roomy(small)
        return [p for p in await mux.panes() if p["own"]][0]["size"]
    assert session(tmp_path, "chat", work) == SIZE
