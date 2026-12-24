import asyncio
import json

import pytest

from pandemonium import config, hub, missions
from pandemonium.parts import Part
from pandemonium.revive import Revive


def s(sid, **more):
    return dict({"id": sid, "tool": "claude", "title": "Title " + sid, "cwd": "/work/shop", "folder": "~/shop", "repo": "shop", "profile": "", "mode": "ask", "asked_model": "", "window": "claude-" + sid, "last": 5, "pid": 100 + sum(map(ord, sid)), "state": "turn", "kept": True}, **more)


class Link:
    def __init__(self, h, name="mac"):
        self.hub, self.id, self.name, self.up, self.log, self.wrong = h, name, name.title(), True, [], {}
        self.boot, self.server = "b1", "10|100"
        self.state = {}

    def set(self, *sessions, **more):
        self.boot, self.server = more.get("boot", self.boot), more.get("server", self.server)
        self.state = {"boot": self.boot, "server": self.server, "sessions": list(sessions)}

    async def ask(self, do, seconds=45, **more):
        self.log.append((do, more))
        if more["session"] in self.wrong:
            raise hub.Trouble(self.wrong[more["session"]])
        if do == "reopen":
            self.state["sessions"].append(s(more["session"], mode=more["mode"]))
            assert more.pop("tool") in ("claude", "codex")
        return {}


def world(tmp_path, work):
    async def main():
        h = hub.Hub(config.complete({"machines": [{"id": "mac", "name": "Mac"}], "data": str(tmp_path)}))
        link = Link(h)
        h.links, now = {"mac": link}, [1000.0]

        class Missions:
            all = {"m1": {}}

            @staticmethod
            def sessions(m):
                return [("mac", "mission"), ("far", "a")]

        def new():
            x = Revive(h, tmp_path / "revive.json", Missions, lambda: now[0])
            h.parts = [x]
            return x

        async def step(x, after=1):
            now[0] += after
            await x.step()
            return [o["id"] for m in x.state().get("revive", []) for o in m["sessions"]]
        await work(h, link, new, step, now)
    asyncio.run(main())


def test_a_restart_offers_what_was_open(tmp_path):
    async def work(h, link, new, step, now):
        x = new()
        link.set(s("a", mode="edits"), s("b", mode="all", profile="work", asked_model="opus", last=9), s("c", tool="codex", window="", pid=0, mode=""), s("mission"), s("empty", kept=False))
        assert await step(x) == [] and x.state() == {}
        await step(x, 10)                                           # written down by now
        x = new()                                                   # the console restarted with the machine
        link.up = False
        assert await step(x) == []
        link.up = True
        assert await step(x) == []                                  # what it knew from before the connection was lost
        link.set(boot="b2", server="")
        assert await step(x) == ["b", "a", "c"]
        offer = x.state()["revive"][0]
        assert offer["why"] == "restarted" and [(o["mode"], o["back"]) for o in offer["sessions"]] == [("all", "ask"), ("edits", "edits"), ("", "ask")]
        assert link.log == []                                       # nothing opens by itself
        assert await step(new(), 100000) == ["b", "a", "c"]
        x.open({"machine": "mac"}, "Laptop")
        assert x.state()["revive"][0]["opens"]
        with pytest.raises(hub.Trouble, match="right now"):
            x.open({"machine": "mac"}, "Laptop")
        await x.job
        assert sorted(link.log, key=str) == sorted([("reopen", {"session": "a", "mode": "edits", "model": "", "profile": ""}), ("reopen", {"session": "b", "mode": "ask", "model": "opus", "profile": "work"}), ("reopen", {"session": "c", "mode": "ask", "model": "", "profile": ""})], key=str)
        assert await step(x) == [] and x.state() == {} and json.loads((tmp_path / "revive.json").read_text())["mac"]["offer"] == {}
        assert [(n["do"], n["who"], n["note"]) for n in h.log.read()] == [("reopen", "Laptop", "after a restart")] * 3
    world(tmp_path, work)


def test_only_what_you_choose_with_the_rules_you_choose(tmp_path):
    async def work(h, link, new, step, now):
        x = new()
        link.set(s("a", mode="auto"), s("b", mode="all"), s("c"))
        await step(x)
        link.set(boot="b2")
        await step(x)
        for bad in ([], {}, "all", [{"id": "zz"}], [{"id": "a", "mode": "bypassPermissions"}], [{"id": "a", "mode": ["all"]}], [{"id": ["a"]}], [None]):
            with pytest.raises(hub.Trouble, match="not offered"):
                x.open({"machine": "mac", "sessions": bad}, "Laptop")
        for bad in (None, "far", ["mac"]):
            with pytest.raises(hub.Trouble, match="nothing to open"):
                x.open({"machine": bad}, "Laptop")
        link.wrong["c"] = "The folder does not exist."
        x.open({"machine": "mac", "sessions": [{"id": "a", "mode": "auto"}, {"id": "c"}]}, "Laptop")
        await x.job
        assert [(d["session"], d["mode"]) for _, d in link.log] == [("a", "auto"), ("c", "ask")] and "skip questions" in h.log.read()[0]["note"]
        assert await step(x) == ["b", "c"] and [o["wrong"] for o in x.state()["revive"][0]["sessions"]] == ["", "The folder does not exist."]
        x.drop({"machine": "mac"})
        assert x.state() == {} and await step(new()) == []
    world(tmp_path, work)


def test_what_you_closed_is_not_offered(tmp_path):
    async def work(h, link, new, step, now):
        x = new()
        link.set(s("a"), s("b", pid=7), s("c"), s("d"))
        await step(x)
        link.state["sessions"] = [s("b", pid=7), s("c"), s("d")]     # `a` was left in its terminal
        await step(x)
        await step(x, 100)
        link.state["sessions"] = [s("b2", pid=7), s("c"), s("d")]    # `b` went on under a new id, after /clear
        await step(x)
        x.stopped(link, "c")                                        # closed from a page, in the moment before the machine went down
        link.set(boot="b2")
        assert sorted(await step(x)) == ["b2", "d"]
        x.stopped(link, "d")
        assert await step(x) == ["b2"]
    world(tmp_path, work)


def test_a_machine_that_goes_down_ends_its_sessions_first(tmp_path):
    async def work(h, link, new, step, now):
        x = new()
        link.set(s("a"), s("old"))
        await step(x)
        link.state["sessions"] = [s("a")]
        await step(x)
        await step(x, 60)
        link.state["sessions"] = []                                 # the shutdown begins
        await step(x)
        link.up = False
        await step(x, 300)
        link.up = True
        link.set(boot="b2")
        assert sorted(await step(x)) == ["a", "old"]
    world(tmp_path, work)


def test_only_tmux_ended(tmp_path):
    async def work(h, link, new, step, now):
        x = new()
        link.set(s("a"), s("yours", window=""), s("codex", tool="codex", window="", pid=0))
        await step(x)
        link.set(s("a"), s("yours", window=""), s("codex", tool="codex", window="", pid=0), server="")       # its processes end a moment later
        assert await step(x) == []
        link.state["sessions"] = [s("codex", tool="codex", window="", pid=0)]
        assert await step(x) == ["a"] and x.state()["revive"][0]["why"] == "tmux"
        link.set(s("a"), server="11|200")                           # you opened it yourself
        assert await step(x) == []
        link.set(server="12|300")
        assert await step(x) == ["a"]
        assert await step(x, 15 * 86400) == []                      # too old to be of use
    world(tmp_path, work)


def test_what_closes_a_session_tells_the_parts(tmp_path):
    """Whoever closes one through the console: a page, a mission, the night shift."""
    async def work(h, link, new, step, now):
        assert issubclass(missions.Missions, Part)              # which came before the parts, and hears of it as well
        x, real = new(), hub.Link(h, {"id": "mac", "name": "Mac"})
        link.set(s("a"))
        await step(x)

        class Pipe:
            returncode = None

            class stdin:
                @staticmethod
                def write(raw):
                    d = json.loads(raw)
                    real.waiting[d["id"]].set_result({})

                @staticmethod
                async def drain():
                    pass
        real.up, real.process = True, Pipe
        await real.ask("stop", session="a")
        assert x.machines["mac"]["open"] == {}
    world(tmp_path, work)


def test_the_team_knows_who_came_back_with_what(tmp_path):
    async def work(h, link, new, step, now):
        back = []

        class Team:
            works = staticmethod(lambda machine, sid: sid == "b")
            came_back = staticmethod(lambda *given: back.append(given))
        x = new()
        x.team, x.tools = Team, lambda: [1]
        link.set(s("a", mode="auto"), s("b", mode="edits"))
        await step(x)
        link.set(boot="b2")
        assert sorted(await step(x)) == ["a", "b"] and x.waits("mac", "a") and not x.waits("mac", "c") and not x.waits("far", "a")
        x.open({"machine": "mac"}, "you")
        await x.job
        assert {m["session"]: m.get("tools") for _, m in link.log} == {"a": [1], "b": None} and sorted(back) == [("mac", "a", "ask"), ("mac", "b", "edits")] and not x.waits("mac", "a")
    world(tmp_path, work)
