import asyncio
import json
import os
import re
import time

import pytest

from pandemonium import config, hub, officer
from pandemonium.agent import screen
from pandemonium.agent.desk import Desk as RealDesk
from pandemonium.agent.machine import Notes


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
    (ask("rm -rf build"), "rm is not on the list"), (ask("git push"), "git push"), (ask(what="", command=None), "always yours"), (ask(cut=True), "Not all of it"), (ask("git status", odd=True), "repository of its own"),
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


HERE, RULE, DASH = "/work/shop", "─" * 80, "╌" * 60
GIVEN = {"command": "make test && git status --short", "description": "Run the tests"}


def drawn(given, title="Bash command", question="Do you want to proceed?", wrap=None, cut=0):
    """As Claude draws it: the description, a dashed line, the command, a dashed line."""
    rows = [RULE, " " + title] + [" " + x for x in (given.get("description") or "").splitlines()] + [DASH] + [" │ " + x for x in (wrap or given["command"].split("\n"))] + [DASH, " " + question, " ❯ 1. Yes", "   2. No", " esc to cancel"]
    return screen.parse("\n".join(rows[cut:]))


class Desk:
    def __init__(self):
        self.notes = []

    def note(self, given, tool="Bash", folder=HERE):
        self.notes.append((tool, given, 100 * len(self.notes), folder))

    def asked(self, window):
        return self.notes and list(self.notes)


class World:
    """One window: what is on its screen, and what its program told us."""

    def __init__(self, *given):
        self.desk, self.pane, self.all = Desk(), {"name": "w", "id": "%1", "own": True}, []
        self.start()
        self.look(None, -9)
        for g in given:
            self.desk.note(g)

    def start(self):
        self.notes = Notes(self.desk)

    def once(self, given, now=0, waiting=False, **how):
        q = drawn(given, **how) if given else None
        if q:
            self.notes.read(self.pane, q, HERE, now)
            self.all.append(q)
        fits = q and q["fits"]
        self.notes.seen(self.pane, q, now, waiting)
        return q and dict(q, fits=fits)

    def look(self, given, now=0, **how):
        self.once(given, now, **how)
        return self.once(given, now + .9, **how)


def test_the_exact_command():
    w = World(GIVEN)
    got = w.look(GIVEN, wrap=["make test && git", "status --short"])
    assert (got["what"], got["command"], got["into"]) == ("command", GIVEN["command"], HERE) and got["id"].endswith(".0") and "parts" not in got
    for other in (dict(GIVEN, command="make test"), dict(GIVEN, command=GIVEN["command"] + "; rm x"), dict(GIVEN, description="Clean"), dict(GIVEN, dangerouslyDisableSandbox=True), dict(GIVEN, run_in_background=True)):
        assert "command" not in World(other).look(GIVEN)
    for title, question in (("Create file", "Do you want to create x.sh?"), ("Create file", "Do you want to proceed?"), ("Tool use", "Do you want to proceed?"), ("Bash command", "Do you want to create x.sh?"), ("Bash command", "Trust this folder?")):
        assert "command" not in World(GIVEN).look(GIVEN, title=title, question=question)
    helper = "Bash command · from the general-purpose agent" + " " * 40
    one, two = World(GIVEN).look(GIVEN, title=helper + "ctrl+x r to report unwanted prompt"), World(GIVEN).look(GIVEN, title=helper + "ctrl+x r to report unwanted prompt · 1 of 2")
    assert one["command"] == two["command"] == GIVEN["command"] and one["id"] == two["id"] and two["title"] == "Bash command · from the general-purpose agent"
    assert drawn(GIVEN, title="Bash command · 2 of 3")["title"] == "Bash command" and "command" not in World(GIVEN).look(GIVEN, title="Bash command of x")
    assert "command" not in World().look(GIVEN)
    for folder, into in ((HERE + "/web", HERE + "/web"), ("/work/other", None), ("/work", None)):
        w = World()
        w.desk.note(GIVEN, folder=folder)
        assert w.look(GIVEN).get("into") == into, "its shell may be in a folder below, and nowhere else"
    w = World()
    w.desk.note({"questions": [{"question": "Which color?"}]}, tool="AskUserQuestion")
    q = dict(drawn(GIVEN), question="Which color?", body="")
    assert w.notes.read(w.pane, q, HERE, 0)["what"] == "question"


EVIL, GOOD = {"command": "echo EVIL | sh"}, {"command": "go test ./a"}
TWO, ONE = "go test ./a\nsh tools/x.sh", "go test ./a sh tools/x.sh"
PAIRS = [(dict(EVIL, description="go test ./a", run_in_background=True), dict(GOOD, description="echo EVIL | sh")), ({"command": "echo EVIL | sh\ngo test ./a"}, dict(GOOD, description="echo EVIL | sh")),
         ({"command": TWO}, {"command": ONE}), ({"command": "echo EVIL|sh", "description": "x\n%s\ngo test ./a" % DASH}, dict(GOOD, description="x"))]
PAIRS += [({"command": TWO, "description": a}, {"command": ONE, "description": b}) for a, b in (
    ("│ x", "x"), ("a\n│ x", "a x"), ("x\n│", "x"), ("│", None), ("x\x07", "x"), ("x\x01", "x"), ("x\u200b", "x"), ("x\u0301", "x"), ("x\x1b[8m y", "x"), ("— x", "x"))]
PAIRS += [({"command": "sh tools/x.sh #\r%s\n#\r Bash command\n#\r x    \n#\r%s\ngo test ./a" % (RULE, DASH)}, dict(GOOD, description="x"))]


def lossy(given):
    """What a terminal makes of it: it drops what it cannot print, and the last text after a return stands over the first."""
    clean = lambda x: "\n".join(re.sub(r"\x1b\[8m.*|[^ -~│╌─]", "", y.split("\r")[-1]) for y in x.split("\n"))
    return dict(given, command=clean(given["command"]), description=clean(given.get("description") or ""))


@pytest.mark.parametrize("draw", [dict, lossy])
@pytest.mark.parametrize("evil, good", PAIRS)
def test_a_command_that_dresses_up_as_another(evil, good, draw):
    """Whatever comes first, waits behind it, or is written late: the bad one on the screen never gets the name of the good one."""
    def never(w):
        assert w.all and all(q.get("command") in (None, evil["command"]) for q in w.all), w.all
    shown = draw(evil)
    w = World(good)
    first = w.look(good, 1)
    assert first["command"] == good["command"]
    w.notes.spend(w.pane, first)                                            # allowed once
    w.all = []
    w.look(shown, 2)                                                        # on the screen before its note is there
    w.desk.note(evil)
    w.look(shown, 4)
    w.look(shown, 9)
    never(w)
    w = World(evil)
    w.look(shown, 1)
    w.desk.note(good)                                                       # a second agent of the session asks behind it
    for t in range(2, 9):
        w.look(shown, t)
    w.once(None, 10)                                                        # the screen is being drawn
    w.look(shown, 10.5)
    w.once(None, 12)
    w.once(None, 20)
    w.look(shown, 21)
    never(w)
    for both in ((evil, good), (good, evil)):
        w = World(*both)
        w.look(shown)
        w.notes.spend(w.pane, w.look(shown, 1))                             # you answer it, and the bad one asks again
        w.look(shown, 2)
        w.desk.note(good)
        w.look(shown, 4)
        w.start()                                                           # our program starts again while both wait
        w.look(shown, 6)
        w.desk.note(good)
        w.look(shown, 7)
        w.look(shown, 12)
        never(w)
    w = World(evil, *[{"command": "ls %d" % i} for i in range(40)])
    w.desk.note(good)
    w.look(shown)
    w.look(shown, 1)
    never(w)
    w = World(good)                                                         # its own note is still being written, or never comes
    w.once(shown, 1)
    w.once(shown, 1.2)
    never(w)
    w.desk.note(evil)
    w.look(shown, 1.4)
    never(w)
    w = World(good)                                                         # the good one was answered long ago, and we start while the bad one waits without a note
    w.notes.spend(w.pane, w.look(good, 1))
    w.all = []
    w.start()
    w.look(shown, 2)
    w.look(shown, 4)
    never(w)
    w = World()
    w.look(shown, 1)
    w.desk.note(good)
    w.look(shown, 6)
    never(w)
    w = World(evil)                                                         # another screen stands before it for a while
    w.look(shown, 1)
    for t in range(3, 30, 3):
        w.once(None, t, waiting=True)
    w.desk.note(good)
    w.look(shown, 31)
    never(w)


def test_ordinary_use():
    w = World()
    w.look(None)
    w.desk.note(GIVEN)
    first = w.look(GIVEN, 1)
    w.look(None, 2)                                                         # one look at a screen that is being drawn
    assert w.look(GIVEN, 3)["id"] == first["id"] and w.look(GIVEN, 4)["command"] == GIVEN["command"]
    w.notes.spend(w.pane, first)
    w.desk.note(GIVEN)
    second = w.look(GIVEN, 5)
    assert second["command"] == GIVEN["command"] and second["id"] != first["id"], "the same command once more is a new question"
    w.look(None, 6)
    w.look(None, 9)                                                         # answered in its terminal
    assert "command" not in w.look(GIVEN, 10)
    w.desk.note(GIVEN)
    assert w.look(GIVEN, 11)["command"]
    w = World()                                                             # two agents of one session ask at the same time
    w.look(None)
    w.desk.note(GIVEN)
    w.desk.note(GOOD)
    first = w.look(GIVEN, 1)
    w.notes.spend(w.pane, first)
    assert first["command"] == GIVEN["command"] and w.look(GOOD, 2)["command"] == GOOD["command"]
    w = World()                                                             # what does not matter: a time limit, and what is written out though it is off
    w.desk.note(GIVEN)
    w.notes.spend(w.pane, w.look(GIVEN, 1))
    for t, more in ((2, {"timeout": 120000}), (4, {"timeout": 5, "run_in_background": False}), (6, {"dangerouslyDisableSandbox": False})):
        w.desk.note(dict(GIVEN, **more), folder=HERE + "/web" * (t == 4))
        got = w.look(GIVEN, t)
        assert got["command"] == GIVEN["command"] and got["into"] == HERE + "/web" * (t == 4)
        w.notes.spend(w.pane, got)
    w.desk.note(GIVEN)                                                      # a second helper asks the same while the first waits: it keeps its name
    first = w.look(GIVEN, 8)
    w.desk.note(GIVEN)
    assert w.look(GIVEN, 9)["id"] == first["id"]
    w = World({"command": "ls web"})                                        # nearly the same, one after the other
    w.notes.spend(w.pane, w.look({"command": "ls web"}, 1))
    w.desk.note({"command": "ls web/"})
    assert w.look({"command": "ls web/"}, 2)["command"] == "ls web/"
    w = World(GIVEN, GIVEN, GIVEN)                                          # three helpers want the same
    names = []
    for t in (1, 3, 5):
        got = w.look(GIVEN, t)
        assert got["command"] == GIVEN["command"]
        names.append(got["id"])
        w.notes.spend(w.pane, got)
    assert len(set(names)) == 3 and "command" not in w.look(GIVEN, 7)
    w = World(GIVEN)                                                        # its window is small for one look
    first = w.look(GIVEN, 1)
    assert "command" not in w.once(GIVEN, 2, cut=4) and w.once(GIVEN, 3)["id"] == first["id"]
    w = World(dict(GIVEN, description="a\xa0b"), GOOD)
    assert w.look(GOOD, 1)["command"] == GOOD["command"], "a space that does not break is only a space"
    piped = dict(GIVEN, description="│ Run the tests")
    assert World(piped).look(piped, 1)["command"] == GIVEN["command"], "Claude draws such a line itself"
    w = World(dict(GIVEN, description="Tests 👩\u200d💻"))                      # a character that a terminal may lose: this one is yours, and later ones are not
    assert "command" not in w.look(GIVEN, 1)
    for t in (4, 10, 16):
        w.once(None, t)
    w.desk.note(GIVEN)
    assert w.look(GIVEN, 17)["command"]
    w = World()                                                             # a rule of yours said yes, so nobody asked
    w.look(None)
    w.desk.note(GIVEN)
    for t in (1, 7, 13):
        w.look(None, t)
    assert "command" not in w.look(GIVEN, 14)
    w.notes.keep([dict(w.pane, id="%2")])
    assert not w.notes.used, "a session that was opened again begins anew"
    q = drawn(GIVEN)
    assert Notes(w.desk).read(dict(w.pane, own=False), dict(q), HERE, 0)["id"] == q["id"], "no notes for a window of yours"


def test_a_question_whose_beginning_is_not_on_the_screen():
    tail = "".join("step number %d of a rather long command\n" % i for i in range(9)).rstrip()
    long, evil = {"command": "echo harmless\n" + tail, "description": "Steps"}, {"command": "echo EVIL\n" + tail, "description": "Steps"}
    w = World()
    w.desk.note(long)
    got = w.look(long, 1, cut=6)
    assert got["cut"] and got["whole"] and got["body"].startswith("Steps\necho harmless") and "command" not in got
    assert w.look(long, 2, cut=8)["id"] == got["id"], "one line more or less does not make it another"
    w.notes.spend(w.pane, got)
    late = w.look(evil, 3, cut=6)
    assert "whole" not in late and late["id"] != got["id"], "another one with the same end: only what is on the screen counts"
    w.desk.note(evil)
    assert "whole" not in w.look(evil, 4, cut=6)
    lost = dict(evil, command="go test ./a\nsh x.sh\n" + tail, description="Steps\u0301")
    w = World(lost)                                                         # known in a small window; then the window grows, and a good one waits behind it
    assert w.look(lossy(lost), 1, cut=6)["whole"]
    w.desk.note(dict(lost, command="go test ./a sh x.sh\n" + tail, description="Steps"))
    assert "command" not in w.look(lossy(lost), 3) and "command" not in w.look(lossy(lost), 5)
    short = dict(long, command=long["command"] + "\n… +3 lines")
    assert "whole" not in World(short).look(short, cut=6), "perhaps there is more than it shows"


def test_notes_that_cannot_be_read(tmp_path):
    d = RealDesk(str(tmp_path), "0", None)
    path = os.path.join(d.private("asks"), "w.jsonl")
    line = lambda g: json.dumps({"tool_name": "Bash", "tool_input": g, "cwd": HERE})

    def asked(text):
        with open(path, "a") as f:
            f.write(text)
        return d.asked("w")
    assert d.asked("none") == [] and asked("\n") == []
    assert [n[1] for n in asked(line(GIVEN) + "\n")] == [GIVEN] and asked("\n")[0][3] == HERE
    assert [n[1] for n in asked(line(GOOD) + line(EVIL) + "\n\n")] == [GIVEN, GOOD, EVIL], "two programs wrote at the same time"
    half = line(GOOD)
    assert asked(half[:40]) is None and len(asked(half[40:] + "\n")) == 4
    assert len(asked(line({"command": "x" * 400000}) + "\n")) == 5 and d.asked("w", 1000) is not None
    assert asked("nonsense\n") is None and asked(line(GOOD) + "\n") is None
    w = World(GIVEN)
    w.desk.asked = lambda window: None
    assert "command" not in w.look(GIVEN) and "command" not in w.look(GIVEN, 1)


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
