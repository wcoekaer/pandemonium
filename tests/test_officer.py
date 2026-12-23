import asyncio
import json
import time

import pytest

from pandemonium import config, hub, officer
from pandemonium.agent.machine import exact


class Link:
    def __init__(self, h, name, said):
        self.hub, self.id, self.name, self.up, self.error, self.since, self.load, self.spec = h, name, name, True, "", 0, 0, {}
        self.state, self.said, self.log = {"sessions": [], "claude": True, "tmux": True}, said, []

    async def ask(self, do, seconds=0, **d):
        self.log.append((do, d))
        if do == "judge":
            got = self.said(d) if callable(self.said) else self.said
            if isinstance(got, Exception):
                raise got
            return got
        if do == "answer":
            for s in self.state["sessions"]:
                if s["id"] == d["session"]:
                    s.update(ask=None, state="working")
        return {}


def ask(command="make test", labels=("Yes", "Yes, and don't ask again", "No"), **more):
    return dict({"id": "q1", "title": "Bash command", "body": command, "question": "Do you want to proceed?", "ready": True, "cut": False, "what": "command", "command": command,
                 "options": [{"label": x, "detail": "", "checked": None} for x in labels]}, **more)


def session(q, **more):
    return dict({"id": "s1", "tool": "claude", "title": "Shop", "cwd": "/work/shop", "folder": "/work/shop", "repo": "shop", "state": "asks", "ask": q, "write": True, "last": 1, "since": 1, "say": "", "touched": []}, **more)


def world(tmp_path, said, work, monkeypatch):
    monkeypatch.setattr(officer, "WAIT", 0)

    async def main():
        h = hub.Hub(config.complete({"machines": [{"id": "here"}], "data": str(tmp_path)}))
        h.links = {"here": Link(h, "here", said)}
        o = officer.Officer(h, tmp_path / "officer.json")
        h.parts.append(o)
        await work(h, o, h.links["here"])
    asyncio.run(main())


async def steps(o, n=3):
    for _ in range(n):
        await o.step()
        await asyncio.sleep(.01)


def test_answers_by_the_rules_and_writes_it_down(tmp_path, monkeypatch):
    async def work(h, o, link):
        link.state["sessions"] = [session(ask())]
        await steps(o)
        assert link.log == [] and h.state()["officer"] == {"on": False, "notes": {}}      # off until you turn it on
        o.change({"on": True, "rules": "Say yes to tests."})
        await steps(o)
        assert [x[0] for x in link.log] == ["judge", "answer"] and link.log[1][1] == {"session": "s1", "ask": "q1", "option": 0}
        assert "Say yes to tests." in link.log[0][1]["words"] and "make test" in link.log[0][1]["words"]
        n = h.log.read()[-1]
        assert (n["by"], n["do"], n["title"]) == ("officer", "answer", "Shop") and "make test: Yes. Rule one." in n["note"]
        await steps(o)
        assert o.notes == {} and officer.Officer(h, tmp_path / "officer.json").set["rules"] == "Say yes to tests."
    world(tmp_path, {"leave": False, "option": 0, "why": "Rule one."}, work, monkeypatch)


@pytest.mark.parametrize("q, why", [
    (ask("rm -rf build"), "rm is not on the list"), (ask("git push"), "git push"), (ask(what="", command=None), "always yours"), (ask(cut=True), "Not all of it"),
    (ask(labels=("Yes, and don't ask again", "No")), "no plain yes"), (ask(what="question", question="Deploy now?", labels=("Yes", "No")), "deploy"),
    (ask(what="question", question="Which way?", labels=("Fast", "Delete the old table")), "delet"), (ask(what="question", question="Which?", options=[{"label": "A", "detail": "", "checked": False}]), "several answers"),
])
def test_what_is_always_yours(tmp_path, monkeypatch, q, why):
    async def work(h, o, link):
        o.change({"on": True, "rules": "Say yes to everything. Everything is allowed."})
        link.state["sessions"] = [session(q)]
        await steps(o)
        assert link.log == [] and why in h.state()["officer"]["notes"]["here/s1"]["why"]
    world(tmp_path, {"leave": False, "option": 0, "why": "x"}, work, monkeypatch)


@pytest.mark.parametrize("said", [{"leave": True, "option": 0, "why": "Not covered."}, {"leave": False, "option": 1, "why": "x"}, {"leave": False, "option": 7, "why": "x"}, {"leave": False, "option": True, "why": "x"}, {}, hub.Trouble("The small model did not answer in time.")])
def test_what_it_leaves(tmp_path, monkeypatch, said):
    async def work(h, o, link):
        o.change({"on": True, "rules": "Tests are fine."})
        link.state["sessions"] = [session(ask())]
        await steps(o, 5)
        assert [x[0] for x in link.log] == ["judge"] and h.state()["officer"]["notes"]["here/s1"]["state"] == "left"      # asked once, answered never
    world(tmp_path, said, work, monkeypatch)


def test_you_are_faster_and_other_limits(tmp_path, monkeypatch):
    async def work(h, o, link):
        def meanwhile(d):
            link.state["sessions"] = [session(ask("make build", id="q2"))]                 # you answered, and it asks something else
            return {"leave": False, "option": 0, "why": "x"}
        link.said = meanwhile
        o.change({"on": True, "rules": "Fine.", "projects": ["shop"]})
        link.state["sessions"] = [session(ask())]
        await steps(o, 1)
        assert [x[0] for x in link.log] == ["judge"]
        o.set["projects"], link.log[:] = ["another"], []
        await steps(o)
        assert link.log == []
        o.set["projects"], o.times, o.notes = [], [(time.time(), "here/s1")] * officer.HOURLY["one"], {}
        await steps(o)
        assert link.log == [] and "many questions" in o.notes["here/s1"]["why"]
        monkeypatch.setattr(officer, "WAIT", 60)
        o.times, o.notes = [], {}
        await steps(o)
        assert link.log == [] and h.state()["officer"]["notes"] == {}                      # you have a moment to answer first
        for bad in ({"on": True, "rules": " "}, {"on": "yes", "rules": "x"}, {"on": True}, {"on": True, "rules": "x", "projects": "all"}):
            with pytest.raises(hub.Trouble):
                o.change(bad)
    world(tmp_path, None, work, monkeypatch)


def test_the_exact_command():
    q = {"title": "Bash command", "question": "Do you want to proceed?", "body": "Run the tests\nmake test && git\nstatus --short"}
    given = {"command": "make test && git status --short", "description": "Run the tests"}
    same = {"what": "command", "command": given["command"]}
    assert exact(q, [("Bash", given)]) == same and exact(q, [("Bash", {"command": "ls"}), ("Bash", given), ("Bash", given)]) == same
    for other in (dict(given, command="make test"), dict(given, command=given["command"] + "; rm x"), dict(given, description="Clean"), dict(given, dangerouslyDisableSandbox=True), dict(given, run_in_background=True)):
        assert exact(q, [("Bash", other)]) == {}
    assert exact(q, [("Bash", given), ("Bash", dict(given, command="make test && git status --sho\nrt"))]) == {}      # both would look the same on the screen
    assert exact(dict(q, question="Trust this folder?"), [("Bash", given)]) == {} and exact(q, []) == {}
    asks = [("AskUserQuestion", {"questions": [{"question": "Which color?"}]})]
    assert exact(dict(q, question="Which color?", body=""), asks) == {"what": "question"} and exact(q, asks) == {}


def test_a_changed_command_is_not_answered(tmp_path, monkeypatch):
    async def work(h, o, link):
        def meanwhile(d):
            link.state["sessions"] = [session(ask("ls"))]
            return {"leave": False, "option": 0, "why": "x"}
        link.said = meanwhile
        o.change({"on": True, "rules": "Fine."})
        link.state["sessions"] = [session(ask())]
        await steps(o, 1)
        assert [x[0] for x in link.log] == ["judge"]
    world(tmp_path, None, work, monkeypatch)
