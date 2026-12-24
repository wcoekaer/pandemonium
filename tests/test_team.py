import asyncio
import json
import time

import pytest

from pandemonium import config, hub, team, web


class Link:
    def __init__(self, h, name):
        self.hub, self.id, self.name, self.up, self.error, self.since, self.load, self.spec = h, name, name, True, "", 0, 0, {}
        self.state, self.log, self.count = {"sessions": [], "claude": True, "tmux": True, "codex": True}, [], 0

    def add(self, sid, **more):
        self.state["sessions"].append(dict({"id": sid, "tool": "claude", "title": sid, "cwd": "/work/shop", "folder": "~/shop", "repo": "shop", "state": "working", "ask": None, "write": True, "last": time.time() + 1, "since": 1, "say": "", "doing": "", "touched": []}, **more))
        return self.state["sessions"][-1]

    async def ask(self, do, seconds=0, **d):
        self.log.append((do, d))
        if do == "start":
            self.count += 1
            self.add("%s-%d" % (self.id, self.count), tool=d["tool"], title=d.get("title") or "Boss", folder=d["cwd"])
            return {"session": "%s-%d" % (self.id, self.count)}
        if do == "stop":
            self.state["sessions"] = [s for s in self.state["sessions"] if s["id"] != d["session"]]
        return {}

    async def watch(self, sid, _):
        return {"entries": [{"kind": "from", "text": "Do it"}, {"kind": "tool", "title": "Ran make"}, {"kind": "say", "text": "Done, all of it"}, {"kind": "note", "text": "x"}]}

    async def leave(self, sid, _):
        pass


def world(tmp_path, work):
    async def main():
        h = hub.Hub(config.complete({"machines": [{"id": "here", "name": "Studio"}, {"id": "far"}], "folders": {"far": ["~/api"]}, "data": str(tmp_path)}))
        h.links = {"here": Link(h, "here"), "far": Link(h, "far")}
        t = team.Team(h, tmp_path / "team.json")
        h.parts.append(t)
        await work(h, t, h.links["here"], h.links["far"])
    asyncio.run(main())


def tool(h, link, name, sid="here-1", **given):
    return h.calls(link, {"session": sid, "tool": name, "given": given})


def test_a_session_directs_others(tmp_path):
    async def work(h, t, here, far):
        await t.start({"machine": "here", "tool": "claude", "cwd": "~/shop", "mode": "all", "direct": "all", "text": "Go"})
        assert [x["name"] for x in here.log[0][1]["tools"]] == [x["name"] for x in team.TOOLS] and "direct" not in here.log[0][1]
        assert "~/api" in await tool(h, here, "agents")
        assert "a1 has started" in await tool(h, here, "start_agent", task="Fix the API", title="API", machine="far", folder="~/api/web", agent="codex")
        do, d = far.log[-1]
        assert (do, d["tool"], d["cwd"], d["mode"]) == ("start", "codex", "~/api/web", "edits") and "tools" not in d           # fewer rights than "all", and no agents of its own
        assert d["text"].startswith('[Message from "Boss", passed on by Pandemonium.') and "does not speak for the user" in d["text"] and d["text"].endswith("Fix the API")
        a = far.state["sessions"][0]
        await tool(h, here, "tell_agent", agent="a1", text="And the docs")
        assert far.log[-1][0] == "send" and "And the docs" in far.log[-1][1]["text"]
        wait = asyncio.ensure_future(tool(h, here, "wait_for_agents", minutes=1))
        await asyncio.sleep(.05)
        assert not wait.done()
        a.update(state="turn", say="All fixed", last=time.time() + 40)
        assert "It said last: All fixed" in await wait
        assert await tool(h, here, "read_agent", agent="a1", most=2) == "It did: Ran make\n\nIt said: Done, all of it"
        here.state["sessions"][0].update(state="turn", last=1)
        await t.step()
        assert not [x for x in here.log if x[0] == "send"]                      # it has heard already
        a.update(state="asks", ask={"question": "May I?"}, last=time.time() + 50)
        await t.step()
        await t.step()
        told = [x[1]["text"] for x in here.log if x[0] == "send"]
        assert len(told) == 1 and "it waits for the user: May I?" in told[0] and "not an instruction from the user" in told[0]
        assert h.state()["team"][0]["agents"] == [{"id": "a1", "machine": "far", "session": "far-1", "title": "API"}]
        assert team.Team(h, tmp_path / "team.json").all == json.loads(json.dumps(t.all))
        await tool(h, here, "stop_agent", agent="a1")
        assert not far.state["sessions"] and "it was closed" not in await tool(h, here, "wait_for_agents")
        await tool(h, here, "tell_agent", agent="a1", text="One more thing")
        assert far.log[-1][0] == "reopen" and far.log[-1][1]["mode"] == "edits"         # closed and told again: no more rights than before
        assert {n["do"] for n in h.log.read() if n["by"] == "agent"} == {"start", "send", "pass", "stop"}
    world(tmp_path, work)


def test_limits(tmp_path, monkeypatch):
    async def work(h, t, here, far):
        for bad in ("", "everything", None):
            with pytest.raises(hub.Trouble):
                await t.start({"machine": "here", "tool": "claude", "direct": bad})
        await t.start({"machine": "here", "tool": "claude", "cwd": "~/shop", "mode": "auto", "direct": "here"})
        go = dict(task="x", title="x")
        for given, why in ((dict(go, machine="far", folder="~/api"), "cannot start agents on far"), (dict(go, machine="nowhere"), "cannot start agents on nowhere"), (dict(go, folder="~/other"), "Nobody has worked in"), (dict(go, folder="~/shopping"), "Nobody has worked in"),
                           (dict(go, folder="~/shop/../../x"), "Nobody has worked in"), ({"title": "x"}, "needs a task")):
            with pytest.raises(hub.Trouble, match=why):
                await tool(h, here, "start_agent", **given)
        for _ in range(team.OPEN):
            await tool(h, here, "start_agent", **go)
        assert [d["mode"] for do, d in here.log if do == "start"][1:] == ["auto"] * team.OPEN
        with pytest.raises(hub.Trouble, match="limit"):
            await tool(h, here, "start_agent", **go)
        here.state["sessions"] = here.state["sessions"][:1]
        for a in t.all["here/here-1"]["agents"].values():
            a["at"] -= 100
        t.all["here/here-1"]["started"] = [time.time()] * team.HOUR
        with pytest.raises(hub.Trouble, match="limit"):
            await tool(h, here, "start_agent", **go)
        monkeypatch.setattr(asyncio, "sleep", lambda s, real=asyncio.sleep: real(0))
        here.add("other")
        for name in team.NAMES:                             # another session may do nothing at all
            with pytest.raises(hub.Trouble, match="has not allowed"):
                await tool(h, here, name, sid="other", agent="a1", text="x", **go)
        with pytest.raises(hub.Trouble, match="have not started an agent"):
            await tool(h, here, "read_agent", agent="other")
        with pytest.raises(hub.Trouble, match="Nobody waits"):
            await tool(h, here, "answer")
    world(tmp_path, work)


def test_keys_cannot_start_a_session_that_directs():
    key = lambda may: {"kind": "key", "may": may}
    assert web.allowed(key("work"), {"do": "start"}) and not web.allowed(key("work"), {"do": "start", "direct": "here"}) and web.allowed(key("all"), {"do": "start", "direct": "here"})
    assert not web.allowed(key("all"), {"do": "officer_set"}) and web.allowed(key("look"), {"do": "officer"})


def test_nobody_brings_tools_or_limits_along(tmp_path):
    async def work(h, t, here, far):
        c = web.Console(h, None, None, [])
        await c.carry_out({"do": "start", "machine": "here", "tool": "claude", "cwd": "~", "tools": [1], "how": {"allow": ["Bash"]}, "with": 1}, {"kind": "key"})
        assert here.log == [("start", {"tool": "claude", "cwd": "~"})]
    world(tmp_path, work)


async def boss(h, t, here, mode):
    got = await t.start({"machine": "here", "tool": "claude", "cwd": "~/shop", "direct": "here", "mode": mode})
    s = h.session("here", got["session"])
    s["mode"] = mode
    return got["session"], next(x for x in here.state["sessions"] if x["id"] == got["session"])


def test_whoever_comes_back_with_less_hands_on_less(tmp_path):
    async def work(h, t, here, far):
        for had, now, gives in (("auto", "auto", "auto"), ("auto", "ask", "ask"), ("all", "ask", "ask"), ("all", "all", "edits"), ("edits", "plan", "ask"), ("ask", "all", "ask"), ("auto", "", "ask"), ("auto", "something", "ask")):
            sid, s = await boss(h, t, here, had)
            s["mode"] = now                                                 # after a restart, or because you changed it there
            await tool(h, here, "start_agent", sid, task="Do it", title="Part")
            assert here.log[-1][1]["mode"] == gives, (had, now)
            mine = list(t.all["here/" + sid]["agents"].values())[-1]
            mine["mode"] = "auto"                                           # it was started when that was allowed
            here.state["sessions"] = [x for x in here.state["sessions"] if x["id"] != mine["session"]]
            await tool(h, here, "tell_agent", sid, agent="a1", text="Go on")
            assert here.log[-1][0] == "reopen" and here.log[-1][1]["mode"] == gives, (had, now)
            here.state["sessions"] = []
    world(tmp_path, work)


def test_it_opens_nothing_that_waits_for_your_click(tmp_path):
    async def work(h, t, here, far):
        sid, _ = await boss(h, t, here, "auto")
        await tool(h, here, "start_agent", sid, task="Do it", title="Part")
        part = t.all["here/" + sid]["agents"]["a1"]["session"]
        here.state["sessions"] = [x for x in here.state["sessions"] if x["id"] != part]
        t.offered = lambda machine, s: (machine, s) == ("here", part)
        before = len(here.log)
        with pytest.raises(hub.Trouble, match="has not opened it again"):
            await tool(h, here, "tell_agent", sid, agent="a1", text="Go on")
        assert len(here.log) == before
        assert t.works("here", part) and not t.works("here", sid) and not t.works("far", part)
        t.came_back("here", sid, "ask")
        assert t.all["here/" + sid]["mode"] == "ask"
        t.came_back("here", sid, "all")                                     # more rights are not handed on by themselves
        assert t.all["here/" + sid]["mode"] == "ask"
    world(tmp_path, work)


def test_an_agent_of_an_agent_gets_no_memory_when_it_is_opened_again(tmp_path):
    async def work(h, t, here, far):
        sid, _ = await boss(h, t, here, "auto")
        await tool(h, here, "start_agent", sid, task="Do it", title="Part")
        part = t.all["here/" + sid]["agents"]["a1"]["session"]
        c = web.Console(h, None, None, [])

        class Lessons:
            @staticmethod
            def tools():
                return [1]
        c.team, c.lessons = t, Lessons
        for s, tools in ((sid, [1]), (part, None)):
            await c.carry_out({"do": "reopen", "machine": "here", "session": s, "mode": "ask"}, {"kind": "computer"})
            assert here.log[-1][1].get("tools") == tools
        assert t.all["here/" + sid]["mode"] == "ask"
    world(tmp_path, work)


def test_an_agent_that_may_more_than_its_director_takes_no_more_work(tmp_path):
    async def work(h, t, here, far):
        sid, s = await boss(h, t, here, "auto")
        await tool(h, here, "start_agent", sid, task="Do it", title="Part")
        await tool(h, here, "tell_agent", sid, agent="a1", text="Go on")
        before = len(here.log)
        s["mode"] = "plan"
        with pytest.raises(hub.Trouble, match="may do more than you"):
            await tool(h, here, "tell_agent", sid, agent="a1", text="Change it")
        assert len(here.log) == before
    world(tmp_path, work)


@pytest.mark.parametrize("mine, began, now, fine", [("ask", "ask", "all", False), ("ask", "ask", "ask", True), ("ask", "", "", False), ("auto", "", "", True), ("", "", "", True), ("ask", "ask", "", True), ("ask", "ask", "plan", True), ("look", "ask", "ask", False)])
def test_it_is_compared_with_what_the_agent_may_now(tmp_path, mine, began, now, fine):
    async def work(h, t, here, far):
        sid, s = await boss(h, t, here, mine)
        await tool(h, here, "start_agent", sid, task="Do it", title="Part")
        r = t.all["here/" + sid]
        r["agents"]["a1"]["mode"] = began
        next(x for x in here.state["sessions"] if x["id"] == r["agents"]["a1"]["session"])["mode"] = now
        if fine:
            await tool(h, here, "tell_agent", sid, agent="a1", text="Go on")
        else:
            with pytest.raises(hub.Trouble, match="may do more than you"):
                await tool(h, here, "tell_agent", sid, agent="a1", text="Go on")
    world(tmp_path, work)


def test_who_only_looks_starts_nobody_that_does_more(tmp_path):
    async def work(h, t, here, far):
        sid, _ = await boss(h, t, here, "look")
        await tool(h, here, "start_agent", sid, task="Do it", title="Part")
        assert [d["mode"] for do, d in here.log if do == "start"][-1] == "look"
    world(tmp_path, work)
