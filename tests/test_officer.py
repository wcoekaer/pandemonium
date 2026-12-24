import asyncio
import json
import time

import pytest

from pandemonium import config, hub, officer
from pandemonium.agent.machine import Notes, exact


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


Q = {"title": "Bash command", "question": "Do you want to proceed?", "body": "Run the tests\nmake test && git\nstatus --short", "cut": False}
GIVEN = {"command": "make test && git status --short", "description": "Run the tests"}


def noted(*given, tool="Bash", folder="/work/shop"):
    return [(tool, g, 100 * i, folder) for i, g in enumerate(given)]


def test_the_exact_command():
    same = {"what": "command", "command": GIVEN["command"], "note": 0}
    assert exact(Q, noted(GIVEN)) == same and exact(Q, noted({"command": "ls"}, GIVEN, GIVEN)) == dict(same, note=100)
    for other in (dict(GIVEN, command="make test"), dict(GIVEN, command=GIVEN["command"] + "; rm x"), dict(GIVEN, description="Clean"), dict(GIVEN, dangerouslyDisableSandbox=True), dict(GIVEN, run_in_background=True)):
        assert "command" not in exact(Q, noted(other))
    assert exact(Q, noted(GIVEN, dict(GIVEN, command="make test && git status --sho\nrt"))) == {}      # both would look the same on the screen
    assert exact(dict(Q, question="Trust this folder?"), noted(GIVEN)) == {} and exact(Q, []) == {}
    assert exact(Q, noted(GIVEN), "/work/shop") == same and exact(Q, noted(GIVEN), "/work/other") == {"note": 0}, "it works in another folder than the session"
    asks = noted({"questions": [{"question": "Which color?"}]}, tool="AskUserQuestion")
    assert exact(dict(Q, question="Which color?", body=""), asks) == {"what": "question", "note": None} and exact(Q, asks) == {}


def test_a_command_that_dresses_up_as_another():
    """What an agent writes into a description is on the screen as well, above the command."""
    evil, good = {"command": "echo EVIL | sh", "description": "go test ./a"}, {"command": "go test ./a", "description": "echo EVIL | sh"}
    q = dict(Q, body="go test ./a\necho EVIL | sh")                                  # this is how Claude draws the evil one
    assert exact(q, noted(good)) == {}, "the command stands below the description, never above it"
    assert "command" not in exact(q, noted(good, dict(evil, run_in_background=True))) and exact(q, noted(good, evil))["command"] == "echo EVIL | sh"
    # The same letters, divided in another way: one with a line of its own, one without.
    one, two = {"command": "go test ./a sh tools/x.sh", "description": ""}, {"command": "go test ./a\nsh tools/x.sh", "description": ""}
    q = dict(Q, body="go test ./a\nsh tools/x.sh")
    assert exact(q, noted(one, dict(two, run_in_background=True))) == {} and exact(q, noted(one, two)) == {}
    for title, question in (("Create file", "Do you want to create x.sh?"), ("Create file", "Do you want to proceed?"), ("Tool use", "Do you want to proceed?"), ("Bash command", "Do you want to create x.sh?")):
        assert exact(dict(Q, title=title, question=question), noted(GIVEN)) == {}, "the words of a command in another kind of question"


class Desk:
    def __init__(self):
        self.notes = []

    def asked(self, window):
        return list(self.notes)


def test_a_note_counts_for_one_question():
    desk, pane = Desk(), {"name": "w", "own": True}
    notes = Notes(desk)
    on = lambda text, t, title="Bash command", cut=False: (lambda q: (notes.read(pane, q, "/work/shop"), notes.seen(pane, q, t))[0])(dict(Q, id="whole", end="end", title=title, body=text, cut=cut))
    screen = "go test ./a\nsh tools/x.sh"
    one, two = {"command": "go test ./a sh tools/x.sh"}, {"command": "go test ./a\nsh tools/x.sh"}
    notes.seen(pane, None, 0)
    desk.notes = noted(one)
    first = on(screen, 1)
    assert first["command"] == one["command"] and first["id"] == "end.0" and on(screen, 2)["id"] == "end.0"
    notes.spend(pane, first)                                                         # it was answered
    late = on(screen, 3)
    assert "command" not in late and late["id"] == "whole", "the next question is on the screen before its note is: the old note says nothing about it"
    desk.notes = noted(one, two)
    second = on(screen, 4)
    assert second["command"] == two["command"] and second["id"] == "end.100"
    desk.notes = noted(one, two, two)
    notes.seen(pane, None, 5)                                                        # answered in its terminal
    again = on(screen, 6)
    assert again["id"] == "end.200", "the same command once more is a new question"
    # A note that nothing asked about, because a rule of the person said yes, is no use for a later question either.
    notes.seen(pane, None, 7)
    desk.notes = noted(one, two, two, GIVEN)
    for t in (13, 14, 19):
        notes.seen(pane, None, t)
    assert "command" not in on("Run the tests\nmake test && git status --short", 20)
    # After a new start, only the newest note can belong to the question that waits.
    fresh = Notes(desk)
    assert "command" not in fresh.read(pane, dict(Q, id="whole", end="end", body=screen), "") and fresh.read(pane, dict(Q, id="whole", end="end"), "")["id"] == "end.300"
    assert Notes(desk).read(dict(pane, own=False), dict(Q, id="whole", end="end"), "")["id"] == "whole", "no notes for a window of yours"


def test_a_question_whose_beginning_is_not_on_the_screen():
    desk, pane, end = Desk(), {"name": "w", "own": True}, "step number %d of a rather long command that goes on\n"
    tail = "".join(end % i for i in range(5, 9))
    desk.notes = noted({"command": "echo harmless\n" + tail})
    q = dict(Q, id="whole", end="end", title="", body=tail, cut=True)
    got = Notes(desk).read(pane, dict(q), "")
    assert got["whole"] and got["body"].startswith("echo harmless") and got["id"] == "end.0" and "command" not in got
    notes = Notes(desk)
    notes.spend(pane, got)
    got = notes.read(pane, dict(q), "")
    assert got["id"] == "whole" and "whole" not in got, "another one with the same end: only what is on the screen counts"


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
